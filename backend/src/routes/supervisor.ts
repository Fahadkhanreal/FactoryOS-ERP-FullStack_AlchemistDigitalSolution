import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();
router.use(requireAuth, requireRole('supervisor', 'dept_head', 'ceo'));

const assignSchema = z.object({
  orderId: z.string().uuid(),
  workerId: z.string().uuid(),
  targetQty: z.number().int('Target must be a whole number above 0.').positive('Target must be a whole number above 0.'),
});

const reviewLogSchema = z.object({
  logId: z.string().uuid(),
  decision: z.enum(['approved', 'rejected']),
  rejectionReason: z.string().optional(),
});

const materialRequestSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().int('Quantity must be more than 0.').positive('Quantity must be more than 0.'),
  notes: z.string().max(300).default(''),
});

const escalationSchema = z.object({
  type: z.enum(['machine_downtime', 'material_shortage', 'quality_alert']),
  severity: z.enum(['medium', 'high']).default('high'),
  description: z.string().trim().min(5, 'Describe the issue in a few words.').max(300),
});

router.post('/assign', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(assignSchema, req.body, res);
  if (!body) return;

  try {
    const orderRes = await query<{ id: string; line_name: string; status: string; batch_code: string }>(
      'SELECT id, line_name, status, batch_code FROM production_orders WHERE id = $1',
      [body.orderId]
    );
    const order = orderRes.rows[0];
    if (!order) {
      res.status(404).json({ error: 'Production order not found.' });
      return;
    }
    if (actor.role === 'supervisor' && order.line_name !== actor.line_name) {
      res.status(403).json({ error: '403 Forbidden: You can only manage orders on your own line.' });
      return;
    }
    if (order.status !== 'open' && order.status !== 'assigned') {
      res.status(400).json({ error: `Invalid status jump from "${order.status}".` });
      return;
    }

    const workerRes = await query<{ id: string; full_name: string; role: string; line_name: string | null; is_active: boolean }>(
      'SELECT id, full_name, role, line_name, is_active FROM users WHERE id = $1',
      [body.workerId]
    );
    const worker = workerRes.rows[0];
    if (!worker || !worker.is_active || worker.role !== 'worker') {
      res.status(400).json({ error: 'Selected worker is invalid or inactive.' });
      return;
    }
    if (actor.role === 'supervisor' && worker.line_name !== actor.line_name) {
      res.status(403).json({ error: 'You can only assign workers on your line.' });
      return;
    }

    const { rows } = await query(
      `UPDATE production_orders
       SET assigned_to = $1, assigned_by = $2, target_qty = $3, status = 'assigned', updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [worker.id, actor.id, body.targetQty, order.id]
    );

    await writeAuditLog(
      actor,
      'ASSIGN_ORDER',
      'production_orders',
      order.id,
      `Assigned batch ${order.batch_code} (${body.targetQty}) to ${worker.full_name}`
    );
    res.json({ order: rows[0] });
  } catch (err) {
    console.error('[supervisor/assign]', err);
    res.status(500).json({ error: 'Failed to assign order.' });
  }
});

router.post('/review-log', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(reviewLogSchema, req.body, res);
  if (!body) return;

  if (body.decision === 'rejected' && (body.rejectionReason ?? '').trim().length < 5) {
    res.status(400).json({ error: 'Give a rejection reason of at least 5 characters.' });
    return;
  }

  try {
    const updatedLog = await withTransaction(async (client) => {
      const logRes = await client.query<{ id: string; order_id: string; approval_status: string; units_submitted: number; hours_worked: number }>(
        'SELECT id, order_id, approval_status, units_submitted, hours_worked FROM work_and_output_logs WHERE id = $1',
        [body.logId]
      );
      const log = logRes.rows[0];
      if (!log) throw new Error('LOG_NOT_FOUND');
      if (log.approval_status !== 'pending') throw new Error('ALREADY_REVIEWED');

      const ordRes = await client.query<{ id: string; line_name: string; status: string; batch_code: string }>(
        'SELECT id, line_name, status, batch_code FROM production_orders WHERE id = $1',
        [log.order_id]
      );
      const order = ordRes.rows[0];
      if (!order) throw new Error('ORDER_NOT_FOUND');
      if (actor.role === 'supervisor' && order.line_name !== actor.line_name) {
        throw new Error('FORBIDDEN_LINE');
      }

      if (body.decision === 'rejected') {
        const reason = body.rejectionReason!.trim();
        const resLog = await client.query(
          `UPDATE work_and_output_logs
           SET approval_status = 'rejected', reviewed_by = $1, rejection_reason = $2
           WHERE id = $3
           RETURNING *`,
          [actor.id, reason, log.id]
        );
        await client.query(
          `UPDATE production_orders SET status = 'assigned', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
        await writeAuditLog(
          actor,
          'REJECT_LOG',
          'work_and_output_logs',
          log.id,
          `Rejected batch ${order.batch_code}: ${reason}`,
          client
        );
        return resLog.rows[0];
      }

      if (order.status !== 'submitted') {
        throw new Error('INVALID_ORDER_STATUS');
      }

      const resLog = await client.query(
        `UPDATE work_and_output_logs
         SET approval_status = 'approved', reviewed_by = $1, rejection_reason = NULL
         WHERE id = $2
         RETURNING *`,
        [actor.id, log.id]
      );
      await client.query(
        `UPDATE production_orders SET status = 'supervisor_approved', updated_at = NOW() WHERE id = $1`,
        [order.id]
      );
      await writeAuditLog(
        actor,
        'APPROVE_LOG',
        'work_and_output_logs',
        log.id,
        `Approved ${log.units_submitted} units (${log.hours_worked}h) for batch ${order.batch_code}`,
        client
      );
      return resLog.rows[0];
    });

    res.json({ log: updatedLog });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOG_NOT_FOUND') return void res.status(404).json({ error: 'Work log not found.' });
      if (err.message === 'ALREADY_REVIEWED') return void res.status(400).json({ error: 'This log has already been reviewed.' });
      if (err.message === 'FORBIDDEN_LINE') return void res.status(403).json({ error: '403 Forbidden: You can only review logs from your own line.' });
      if (err.message === 'INVALID_ORDER_STATUS') return void res.status(400).json({ error: 'Order must be submitted before approval.' });
    }
    console.error('[supervisor/review-log]', err);
    res.status(500).json({ error: 'Failed to review log.' });
  }
});

router.post('/material-requests', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(materialRequestSchema, req.body, res);
  if (!body) return;

  try {
    const itemRes = await query<{ id: string; name: string; unit: string }>(
      `SELECT id, name, unit FROM inventory_items WHERE id = $1 AND type = 'raw_material'`,
      [body.itemId]
    );
    const item = itemRes.rows[0];
    if (!item) {
      res.status(404).json({ error: 'Raw material item not found.' });
      return;
    }

    const { rows } = await query(
      `INSERT INTO material_requests (item_id, department_id, line_name, requested_by, quantity, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        item.id,
        actor.department_id,
        actor.line_name ?? 'Line A',
        actor.id,
        body.quantity,
        (body.notes ?? '').trim(),
      ]
    );

    await writeAuditLog(
      actor,
      'REQUEST_MATERIAL',
      'material_requests',
      rows[0].id,
      `Requested ${body.quantity} ${item.unit} of ${item.name}`
    );
    res.status(201).json({ request: rows[0] });
  } catch (err) {
    console.error('[supervisor/material-requests]', err);
    res.status(500).json({ error: 'Failed to create material request.' });
  }
});

router.post('/escalations', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(escalationSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      `INSERT INTO line_escalations (department_id, line_name, reported_by, type, severity, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        actor.department_id,
        actor.line_name ?? 'Line A',
        actor.id,
        body.type,
        body.severity,
        body.description,
      ]
    );

    await writeAuditLog(
      actor,
      'FLAG_ESCALATION',
      'line_escalations',
      rows[0].id,
      `Flagged ${body.type}: ${body.description}`
    );
    res.status(201).json({ escalation: rows[0] });
  } catch (err) {
    console.error('[supervisor/escalations]', err);
    res.status(500).json({ error: 'Failed to flag line issue.' });
  }
});

export default router;
