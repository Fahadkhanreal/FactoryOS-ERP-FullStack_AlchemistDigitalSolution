import { Router } from 'express';
import { query } from '../config/db';
import { requireAuth } from '../middleware/auth';
import { AuthedRequest } from '../types';

const router = Router();

/**
 * Returns role-scoped operational data for the authenticated user.
 * Workers only see their own orders/logs; Supervisors only see their line;
 * Dept Heads only see their department; Plant Manager & CEO see all.
 */
router.get('/snapshot', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  try {
    const [deptsRes, linesRes, skusRes] = await Promise.all([
      query('SELECT id, name, description, head_user_id, created_at FROM departments ORDER BY name'),
      query('SELECT id, name, department_id, supervisor_id, is_active FROM production_lines ORDER BY name'),
      query('SELECT id, sku_code, name, unit_name, default_daily_target, department_id FROM products_skus ORDER BY sku_code'),
    ]);

    let usersQuery =
      'SELECT id, full_name, email, role, department_id, line_name, shift, supervisor_id, is_active, created_at FROM users';
    const usersParams: unknown[] = [];
    if (user.role === 'worker') {
      usersQuery += ' WHERE id = $1';
      usersParams.push(user.id);
    } else if (user.role === 'supervisor') {
      usersQuery += ' WHERE line_name = $1 OR id = $2';
      usersParams.push(user.line_name, user.id);
    } else if (user.role === 'dept_head') {
      usersQuery += ' WHERE department_id = $1 OR id = $2';
      usersParams.push(user.department_id, user.id);
    }
    usersQuery += ' ORDER BY full_name';

    let ordersQuery = 'SELECT * FROM production_orders';
    const ordersParams: unknown[] = [];
    if (user.role === 'worker') {
      ordersQuery += ' WHERE assigned_to = $1';
      ordersParams.push(user.id);
    } else if (user.role === 'supervisor') {
      ordersQuery += ' WHERE line_name = $1';
      ordersParams.push(user.line_name);
    } else if (user.role === 'dept_head') {
      ordersQuery += ' WHERE department_id = $1';
      ordersParams.push(user.department_id);
    }
    ordersQuery += ' ORDER BY due_date DESC, created_at DESC';

    let logsQuery = 'SELECT * FROM work_and_output_logs';
    const logsParams: unknown[] = [];
    if (user.role === 'worker') {
      logsQuery += ' WHERE worker_id = $1';
      logsParams.push(user.id);
    } else if (user.role === 'supervisor') {
      logsQuery += ' WHERE order_id IN (SELECT id FROM production_orders WHERE line_name = $1)';
      logsParams.push(user.line_name);
    } else if (user.role === 'dept_head') {
      logsQuery += ' WHERE order_id IN (SELECT id FROM production_orders WHERE department_id = $1)';
      logsParams.push(user.department_id);
    }
    logsQuery += ' ORDER BY created_at DESC';

    const [
      usersRes,
      ordersRes,
      logsRes,
      qcRes,
      invRes,
      movRes,
      reqRes,
      escRes,
      auditRes,
    ] = await Promise.all([
      query(usersQuery, usersParams),
      query(ordersQuery, ordersParams),
      query(logsQuery, logsParams),
      query('SELECT * FROM qc_inspections ORDER BY inspected_at DESC'),
      query('SELECT * FROM inventory_items ORDER BY type, name'),
      query('SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT 200'),
      query('SELECT * FROM material_requests ORDER BY created_at DESC'),
      query('SELECT * FROM line_escalations ORDER BY created_at DESC'),
      user.role === 'ceo'
        ? query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 300')
        : Promise.resolve({ rows: [] }),
    ]);

    res.json({
      departments: deptsRes.rows,
      lines: linesRes.rows,
      products: skusRes.rows,
      users: usersRes.rows,
      orders: ordersRes.rows,
      workLogs: logsRes.rows,
      qcInspections: qcRes.rows,
      inventory: invRes.rows,
      stockMovements: movRes.rows,
      materialRequests: reqRes.rows,
      escalations: escRes.rows,
      auditLogs: auditRes.rows,
    });
  } catch (err) {
    console.error('[dashboard/snapshot]', err);
    res.status(500).json({ error: 'Failed to load dashboard data.' });
  }
});

export default router;
