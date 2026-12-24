import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();
router.use(requireAuth, requireRole('inventory_manager', 'ceo'));

const movementSchema = z.object({
  itemId: z.string().uuid(),
  movementType: z.enum(['in', 'out']),
  quantity: z.number().int().positive('Quantity must be greater than 0.'),
  referenceBatch: z.string().max(100).default('MANUAL'),
  notes: z.string().max(300).default(''),
});

const reviewRequestSchema = z.object({
  decision: z.enum(['approved', 'declined']),
});

const addItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required.'),
  type: z.enum(['raw_material', 'finished_good']),
  current_qty: z.number().int().min(0, 'Quantity cannot be negative.'),
  reorder_level: z.number().int().min(0, 'Reorder level cannot be negative.'),
  unit: z.string().trim().min(1).default('pcs'),
});

router.post('/movements', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(movementSchema, req.body, res);
  if (!body) return;

  try {
    const movement = await withTransaction(async (client) => {
      const itemRes = await client.query<{ id: string; name: string; unit: string; current_qty: number }>(
        'SELECT id, name, unit, current_qty FROM inventory_items WHERE id = $1 FOR UPDATE',
        [body.itemId]
      );
      const item = itemRes.rows[0];
      if (!item) throw new Error('ITEM_NOT_FOUND');

      if (body.movementType === 'out' && item.current_qty - body.quantity < 0) {
        throw new Error(`INSUFFICIENT:${item.current_qty}:${item.unit}`);
      }

      const delta = body.movementType === 'in' ? body.quantity : -body.quantity;
      await client.query(
        'UPDATE inventory_items SET current_qty = current_qty + $1, updated_at = NOW() WHERE id = $2',
        [delta, item.id]
      );

      const movRes = await client.query(
        `INSERT INTO stock_movements (item_id, movement_type, quantity, reference_batch, notes, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          item.id,
          body.movementType,
          body.quantity,
          (body.referenceBatch ?? '').trim() || 'MANUAL',
          (body.notes ?? '').trim(),
          actor.id,
        ]
      );

      await writeAuditLog(
        actor,
        body.movementType === 'in' ? 'STOCK_IN' : 'STOCK_OUT',
        'stock_movements',
        movRes.rows[0].id,
        `${body.movementType.toUpperCase()} ${body.quantity} ${item.unit} of ${item.name}`,
        client
      );
      return movRes.rows[0];
    });

    res.status(201).json({ movement });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'ITEM_NOT_FOUND') return void res.status(404).json({ error: 'Inventory item not found.' });
      if (err.message.startsWith('INSUFFICIENT:')) {
        const [, qty, unit] = err.message.split(':');
        return void res.status(400).json({ error: `Insufficient stock: only ${qty} ${unit} available.` });
      }
    }
    console.error('[inventory/movements]', err);
    res.status(500).json({ error: 'Failed to record stock movement.' });
  }
});

router.post('/material-requests/:id/review', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(reviewRequestSchema, req.body, res);
  if (!body) return;

  try {
    const updated = await withTransaction(async (client) => {
      const reqRes = await client.query<{ id: string; item_id: string; quantity: number; line_name: string; status: string }>(
        'SELECT id, item_id, quantity, line_name, status FROM material_requests WHERE id = $1 FOR UPDATE',
        [req.params.id]
      );
      const matReq = reqRes.rows[0];
      if (!matReq) throw new Error('REQ_NOT_FOUND');
      if (matReq.status !== 'pending') throw new Error('ALREADY_PROCESSED');

      const itemRes = await client.query<{ id: string; name: string; unit: string; current_qty: number }>(
        'SELECT id, name, unit, current_qty FROM inventory_items WHERE id = $1 FOR UPDATE',
        [matReq.item_id]
      );
      const item = itemRes.rows[0];
      if (!item) throw new Error('ITEM_NOT_FOUND');

      if (body.decision === 'approved') {
        if (item.current_qty - matReq.quantity < 0) {
          throw new Error(`INSUFFICIENT:${item.current_qty}:${item.unit}`);
        }
        await client.query(
          'UPDATE inventory_items SET current_qty = current_qty - $1, updated_at = NOW() WHERE id = $2',
          [matReq.quantity, item.id]
        );
        await client.query(
          `INSERT INTO stock_movements (item_id, movement_type, quantity, reference_batch, notes, recorded_by)
           VALUES ($1, 'out', $2, $3, $4, $5)`,
          [item.id, matReq.quantity, matReq.line_name, `Issued for request ${matReq.id}`, actor.id]
        );
      }

      const updRes = await client.query(
        `UPDATE material_requests SET status = $1, reviewed_by = $2, updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [body.decision, actor.id, matReq.id]
      );

      await writeAuditLog(
        actor,
        body.decision === 'approved' ? 'APPROVE_MATERIAL_REQ' : 'DECLINE_MATERIAL_REQ',
        'material_requests',
        matReq.id,
        `${body.decision.toUpperCase()} ${matReq.quantity} ${item.unit} of ${item.name}`,
        client
      );
      return updRes.rows[0];
    });

    res.json({ request: updated });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'REQ_NOT_FOUND') return void res.status(404).json({ error: 'Material request not found.' });
      if (err.message === 'ALREADY_PROCESSED') return void res.status(400).json({ error: 'Request already processed.' });
      if (err.message.startsWith('INSUFFICIENT:')) {
        const [, qty, unit] = err.message.split(':');
        return void res.status(400).json({ error: `Cannot approve: only ${qty} ${unit} in stock.` });
      }
    }
    console.error('[inventory/review-request]', err);
    res.status(500).json({ error: 'Failed to process material request.' });
  }
});

router.post('/items', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(addItemSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      `INSERT INTO inventory_items (name, type, current_qty, reorder_level, unit)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [body.name, body.type, body.current_qty, body.reorder_level, body.unit]
    );
    await writeAuditLog(actor, 'CREATE_INVENTORY_ITEM', 'inventory_items', rows[0].id, `Added ${body.name}`);
    res.status(201).json({ item: rows[0] });
  } catch (err) {
    console.error('[inventory/items]', err);
    res.status(500).json({ error: 'Failed to create inventory item.' });
  }
});

export default router;
