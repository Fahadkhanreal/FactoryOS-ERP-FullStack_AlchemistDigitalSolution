import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();

const createOrderSchema = z.object({
  productId: z.string().uuid(),
  departmentId: z.string().uuid(),
  lineName: z.string().min(1),
  targetQty: z.number().int('Target must be a whole number above 0.').positive('Target must be a whole number above 0.'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD.'),
  assignedTo: z.string().uuid().nullable().optional(),
});

const shiftSchema = z.object({
  shift: z.string().min(1),
});

const resolveSchema = z.object({
  resolutionNote: z.string().trim().min(1, 'Resolution note is required.').max(300),
});

router.post(
  '/orders',
  requireAuth,
  requireRole('dept_head', 'ceo'),
  async (req: AuthedRequest, res) => {
    const actor = req.user!;
    const body = parseBody(createOrderSchema, req.body, res);
    if (!body) return;

    const today = new Date().toISOString().slice(0, 10);
    if (body.dueDate < today) {
      res.status(400).json({ error: "Due date can't be in the past." });
      return;
    }

    if (actor.role === 'dept_head' && actor.department_id !== body.departmentId) {
      res.status(403).json({
        error: '403 Forbidden: Department Head can only create orders in their own department.',
      });
      return;
    }

    try {
      const skuRes = await query<{ id: string; sku_code: string; unit_name: string }>(
        'SELECT id, sku_code, unit_name FROM products_skus WHERE id = $1',
        [body.productId]
      );
      if (skuRes.rows.length === 0) {
        res.status(404).json({ error: 'Product SKU not found.' });
        return;
      }

      const countRes = await query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM production_orders');
      const seq = 107 + Number(countRes.rows[0].cnt);
      const batchCode = `B-2026-${seq}`;
      const status = body.assignedTo ? 'assigned' : 'open';

      const { rows } = await query(
        `INSERT INTO production_orders
           (product_id, department_id, line_name, assigned_to, assigned_by, batch_code, target_qty, due_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          body.productId,
          body.departmentId,
          body.lineName,
          body.assignedTo ?? null,
          actor.id,
          batchCode,
          body.targetQty,
          body.dueDate,
          status,
        ]
      );

      await writeAuditLog(
        actor,
        'CREATE_ORDER',
        'production_orders',
        rows[0].id,
        `Created batch ${batchCode} (${body.targetQty})`
      );
      res.status(201).json({ order: rows[0] });
    } catch (err) {
      console.error('[operations/create-order]', err);
      res.status(500).json({ error: 'Failed to create production order.' });
    }
  }
);

router.patch(
  '/workers/:id/shift',
  requireAuth,
  requireRole('dept_head', 'ceo'),
  async (req: AuthedRequest, res) => {
    const actor = req.user!;
    const body = parseBody(shiftSchema, req.body, res);
    if (!body) return;

    try {
      const workerRes = await query<{ id: string; full_name: string; department_id: string | null }>(
        'SELECT id, full_name, department_id FROM users WHERE id = $1',
        [req.params.id]
      );
      const worker = workerRes.rows[0];
      if (!worker) {
        res.status(404).json({ error: 'Worker not found.' });
        return;
      }
      if (actor.role === 'dept_head' && worker.department_id !== actor.department_id) {
        res.status(403).json({ error: '403 Forbidden: Worker is outside your department.' });
        return;
      }

      const { rows } = await query(
        'UPDATE users SET shift = $1 WHERE id = $2 RETURNING id, full_name, email, role, department_id, line_name, shift, is_active',
        [body.shift, worker.id]
      );

      await writeAuditLog(
        actor,
        'UPDATE_SHIFT',
        'users',
        worker.id,
        `Updated ${worker.full_name} shift to ${body.shift}`
      );
      res.json({ user: rows[0] });
    } catch (err) {
      console.error('[operations/update-shift]', err);
      res.status(500).json({ error: 'Failed to update shift.' });
    }
  }
);

router.post(
  '/escalations/:id/resolve',
  requireAuth,
  requireRole('dept_head', 'plant_manager', 'ceo'),
  async (req: AuthedRequest, res) => {
    const actor = req.user!;
    const body = parseBody(resolveSchema, req.body, res);
    if (!body) return;

    try {
      const escRes = await query<{ id: string; department_id: string; line_name: string }>(
        'SELECT id, department_id, line_name FROM line_escalations WHERE id = $1',
        [req.params.id]
      );
      const esc = escRes.rows[0];
      if (!esc) {
        res.status(404).json({ error: 'Escalation not found.' });
        return;
      }
      if (actor.role === 'dept_head' && esc.department_id !== actor.department_id) {
        res.status(403).json({ error: '403 Forbidden: Escalation belongs to another department.' });
        return;
      }

      const { rows } = await query(
        `UPDATE line_escalations
         SET status = 'resolved', resolved_by = $1, resolution_note = $2, resolved_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [actor.id, body.resolutionNote, esc.id]
      );

      await writeAuditLog(
        actor,
        'RESOLVE_ESCALATION',
        'line_escalations',
        esc.id,
        `Resolved on ${esc.line_name}: ${body.resolutionNote}`
      );
      res.json({ escalation: rows[0] });
    } catch (err) {
      console.error('[operations/resolve-escalation]', err);
      res.status(500).json({ error: 'Failed to resolve escalation.' });
    }
  }
);

export default router;
