import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();
router.use(requireAuth, requireRole('worker'));

const clockOutSchema = z.object({
  breakMinutes: z.number().min(0, 'Break must be between 0 and 240 minutes.').max(240, 'Break must be between 0 and 240 minutes.'),
});

const submitOutputSchema = z.object({
  orderId: z.string().uuid('Valid orderId is required.'),
  unitsSubmitted: z.number().int('Units must be a whole number, 0 or more.').min(0, 'Units must be a whole number, 0 or more.'),
  breakMinutes: z.number().min(0, 'Break must be between 0 and 240 minutes.').max(240, 'Break must be between 0 and 240 minutes.'),
  notes: z.string().max(500).default(''),
  markDone: z.boolean().default(true),
});

// Active clock-in is stored as an open work_and_output_logs row (clock_out IS NULL)
router.post('/clock-in', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  try {
    const openClock = await query(
      `SELECT id FROM work_and_output_logs WHERE worker_id = $1 AND clock_out IS NULL LIMIT 1`,
      [actor.id]
    );
    if (openClock.rows.length > 0) {
      res.status(400).json({ error: 'You are already clocked in.' });
      return;
    }

    const todayLogs = await query<{ id: string; approval_status: string; units_submitted: number }>(
      `SELECT id, approval_status, units_submitted FROM work_and_output_logs WHERE worker_id = $1 AND work_date = CURRENT_DATE`,
      [actor.id]
    );
    const reworkOrders = await query(
      `SELECT id FROM production_orders WHERE assigned_to = $1 AND status = 'rework' LIMIT 1`,
      [actor.id]
    );
    const hasSubmittedUnitsToday = todayLogs.rows.some((r) => r.units_submitted > 0);
    const hasRejectedOrRework =
      reworkOrders.rows.length > 0 ||
      todayLogs.rows.some((r) => r.approval_status === 'rejected');

    if (hasSubmittedUnitsToday && !hasRejectedOrRework) {
      res.status(400).json({ error: "Today's shift is already logged." });
      return;
    }

    const assignedOrder = await query<{ id: string }>(
      `SELECT id FROM production_orders
       WHERE assigned_to = $1 AND status IN ('assigned', 'rework')
       ORDER BY due_date ASC LIMIT 1`,
      [actor.id]
    );
    if (assignedOrder.rows.length === 0) {
      res.status(400).json({ error: 'No active assigned order found to clock into.' });
      return;
    }

    const { rows } = await query(
      `INSERT INTO work_and_output_logs (worker_id, order_id, work_date, clock_in)
       VALUES ($1, $2, CURRENT_DATE, NOW())
       RETURNING *`,
      [actor.id, assignedOrder.rows[0].id]
    );

    await writeAuditLog(actor, 'CLOCK_IN', 'work_and_output_logs', rows[0].id, 'Worker clocked in');
    res.status(201).json({ session: rows[0] });
  } catch (err) {
    console.error('[worker/clock-in]', err);
    res.status(500).json({ error: 'Failed to clock in.' });
  }
});

router.post('/clock-out', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(clockOutSchema, req.body, res);
  if (!body) return;

  try {
    const result = await withTransaction(async (client) => {
      const openRes = await client.query<{ id: string; clock_in: string }>(
        `SELECT id, clock_in FROM work_and_output_logs
         WHERE worker_id = $1 AND clock_out IS NULL
         ORDER BY clock_in DESC LIMIT 1`,
        [actor.id]
      );
      if (openRes.rows.length === 0) {
        throw new Error('NOT_CLOCKED_IN');
      }
      const openRow = openRes.rows[0];
      const elapsedMs = Math.max(0, Date.now() - new Date(openRow.clock_in).getTime());
      const netHours = Math.max(0, Number((elapsedMs / 3600000 - body.breakMinutes / 60).toFixed(2)));

      const updated = await client.query(
        `UPDATE work_and_output_logs
         SET clock_out = NOW(),
             break_minutes = $1,
             hours_worked = $2,
             notes = CASE WHEN notes = '' THEN 'Clocked out from shift clock' ELSE notes END
         WHERE id = $3
         RETURNING *`,
        [Math.round(body.breakMinutes), netHours, openRow.id]
      );

      await writeAuditLog(
        actor,
        'CLOCK_OUT',
        'work_and_output_logs',
        openRow.id,
        `Clocked out (${netHours} hrs, ${body.breakMinutes}m break)`,
        client
      );
      return updated.rows[0];
    });

    res.json({ log: result });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_CLOCKED_IN') {
      res.status(400).json({ error: 'You are not currently clocked in.' });
      return;
    }
    console.error('[worker/clock-out]', err);
    res.status(500).json({ error: 'Failed to clock out.' });
  }
});

router.post('/submit', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(submitOutputSchema, req.body, res);
  if (!body) return;

  try {
    const log = await withTransaction(async (client) => {
      const openRes = await client.query<{ id: string; clock_in: string }>(
        `SELECT id, clock_in FROM work_and_output_logs
         WHERE worker_id = $1 AND clock_out IS NULL
         ORDER BY clock_in DESC LIMIT 1`,
        [actor.id]
      );
      if (openRes.rows.length === 0) {
        throw new Error('CLOCK_IN_REQUIRED');
      }

      const ordRes = await client.query<{ id: string; assigned_to: string | null; status: string; batch_code: string }>(
        `SELECT id, assigned_to, status, batch_code FROM production_orders WHERE id = $1`,
        [body.orderId]
      );
      const order = ordRes.rows[0];
      if (!order) throw new Error('ORDER_NOT_FOUND');
      if (order.assigned_to !== actor.id) throw new Error('FORBIDDEN_ORDER');
      if (order.status !== 'assigned' && order.status !== 'rework') {
        throw new Error('INVALID_STATUS');
      }

      const openRow = openRes.rows[0];
      const elapsedMs = Math.max(0, Date.now() - new Date(openRow.clock_in).getTime());
      const netHours = Math.max(0, Number((elapsedMs / 3600000 - body.breakMinutes / 60).toFixed(2)));

      const updatedLog = await client.query(
        `UPDATE work_and_output_logs
         SET order_id = $1,
             clock_out = NOW(),
             break_minutes = $2,
             hours_worked = $3,
             units_submitted = $4,
             notes = $5,
             is_done = $6,
             approval_status = 'pending'
         WHERE id = $7
         RETURNING *`,
        [
          order.id,
          Math.round(body.breakMinutes),
          netHours,
          body.unitsSubmitted,
          (body.notes ?? '').trim(),
          body.markDone,
          openRow.id,
        ]
      );

      if (body.markDone) {
        await client.query(
          `UPDATE production_orders SET status = 'submitted', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
      }

      await writeAuditLog(
        actor,
        'SUBMIT_OUTPUT',
        'work_and_output_logs',
        openRow.id,
        `Submitted ${body.unitsSubmitted} units (${netHours}h) for batch ${order.batch_code}`,
        client
      );
      return updatedLog.rows[0];
    });

    res.status(201).json({ log });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'CLOCK_IN_REQUIRED') {
        res.status(400).json({ error: 'Clock in before you submit output.' });
        return;
      }
      if (err.message === 'FORBIDDEN_ORDER') {
        res.status(403).json({ error: '403 Forbidden: This order is not assigned to you.' });
        return;
      }
      if (err.message === 'ORDER_NOT_FOUND') {
        res.status(404).json({ error: 'Production order not found.' });
        return;
      }
      if (err.message === 'INVALID_STATUS') {
        res.status(400).json({ error: 'Invalid status transition for this order.' });
        return;
      }
    }
    console.error('[worker/submit]', err);
    res.status(500).json({ error: 'Failed to submit output.' });
  }
});

export default router;
