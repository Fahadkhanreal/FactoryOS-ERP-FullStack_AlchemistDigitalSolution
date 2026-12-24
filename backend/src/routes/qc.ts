import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();
router.use(requireAuth, requireRole('qc_inspector', 'ceo'));

const inspectSchema = z.object({
  orderId: z.string().uuid(),
  passedQty: z.number().int().min(0, 'Passed units cannot be negative.'),
  defectQty: z.number().int().min(0, 'Defective units cannot be negative.'),
  defectReason: z.string().max(300).default('None'),
  decision: z.enum(['passed', 'rework', 'rejected']),
});

router.post('/inspect', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(inspectSchema, req.body, res);
  if (!body) return;

  try {
    const inspection = await withTransaction(async (client) => {
      const ordRes = await client.query<{ id: string; product_id: string; batch_code: string; status: string }>(
        'SELECT id, product_id, batch_code, status FROM production_orders WHERE id = $1',
        [body.orderId]
      );
      const order = ordRes.rows[0];
      if (!order) throw new Error('ORDER_NOT_FOUND');
      if (order.status !== 'supervisor_approved') {
        throw new Error('INVALID_STATUS');
      }

      const logRes = await client.query<{ id: string; units_submitted: number }>(
        `SELECT id, units_submitted FROM work_and_output_logs
         WHERE order_id = $1 AND approval_status = 'approved'
         ORDER BY created_at DESC LIMIT 1`,
        [order.id]
      );
      const log = logRes.rows[0];
      if (!log) throw new Error('LOG_NOT_FOUND');

      if (body.passedQty + body.defectQty !== log.units_submitted) {
        throw new Error(`QTY_MISMATCH:${log.units_submitted}`);
      }
      if (body.defectQty > 0 && !(body.defectReason ?? '').trim()) {
        throw new Error('REASON_REQUIRED');
      }

      const insRes = await client.query(
        `INSERT INTO qc_inspections
           (log_id, order_id, batch_code, inspector_id, submitted_qty, passed_qty, defect_qty, defect_reason, qc_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          log.id,
          order.id,
          order.batch_code,
          actor.id,
          log.units_submitted,
          body.passedQty,
          body.defectQty,
          (body.defectReason ?? '').trim() || 'None',
          body.decision,
        ]
      );

      let nextStatus = body.decision === 'rework' ? 'rework' : body.decision === 'rejected' ? 'rejected' : 'qc_passed';

      if (body.decision === 'passed' && body.passedQty > 0) {
        const skuRes = await client.query<{ sku_code: string; name: string; unit_name: string }>(
          'SELECT sku_code, name, unit_name FROM products_skus WHERE id = $1',
          [order.product_id]
        );
        const sku = skuRes.rows[0];
        if (sku) {
          let fgRes = await client.query<{ id: string; name: string }>(
            `SELECT id, name FROM inventory_items WHERE type = 'finished_good' AND sku_code = $1 LIMIT 1`,
            [sku.sku_code]
          );
          let fgItem = fgRes.rows[0];
          if (!fgItem) {
            const createdFg = await client.query<{ id: string; name: string }>(
              `INSERT INTO inventory_items (name, sku_code, type, current_qty, reorder_level, unit)
               VALUES ($1, $2, 'finished_good', 0, 100, $3)
               RETURNING id, name`,
              [sku.name, sku.sku_code, sku.unit_name]
            );
            fgItem = createdFg.rows[0];
          }

          await client.query(
            `UPDATE inventory_items SET current_qty = current_qty + $1, updated_at = NOW() WHERE id = $2`,
            [body.passedQty, fgItem.id]
          );

          const movRes = await client.query<{ id: string }>(
            `INSERT INTO stock_movements (item_id, movement_type, quantity, reference_batch, notes, recorded_by)
             VALUES ($1, 'in', $2, $3, 'Automatic QC-passed finished goods receipt', $4)
             RETURNING id`,
            [fgItem.id, body.passedQty, order.batch_code, actor.id]
          );

          nextStatus = 'in_stock';
          await writeAuditLog(
            actor,
            'AUTO_STOCK_IN',
            'stock_movements',
            movRes.rows[0].id,
            `Added ${body.passedQty} QC-passed units of ${fgItem.name} (${order.batch_code})`,
            client
          );
        }
      }

      await client.query(
        `UPDATE production_orders SET status = $1, updated_at = NOW() WHERE id = $2`,
        [nextStatus, order.id]
      );

      await writeAuditLog(
        actor,
        'QC_INSPECT',
        'qc_inspections',
        insRes.rows[0].id,
        `Batch ${order.batch_code} marked ${body.decision.toUpperCase()} (${body.passedQty} passed, ${body.defectQty} defective)`,
        client
      );
      return insRes.rows[0];
    });

    res.status(201).json({ inspection });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'ORDER_NOT_FOUND') return void res.status(404).json({ error: 'Order not found.' });
      if (err.message === 'INVALID_STATUS') return void res.status(400).json({ error: 'Order must be supervisor_approved before QC.' });
      if (err.message === 'LOG_NOT_FOUND') return void res.status(400).json({ error: 'No approved work log found for this batch.' });
      if (err.message.startsWith('QTY_MISMATCH:')) {
        const sub = err.message.split(':')[1];
        return void res.status(400).json({ error: `Passed + defective must equal submitted units (${sub}).` });
      }
      if (err.message === 'REASON_REQUIRED') return void res.status(400).json({ error: 'Defect reason is required when defective units > 0.' });
    }
    console.error('[qc/inspect]', err);
    res.status(500).json({ error: 'Failed to record QC inspection.' });
  }
});

export default router;
