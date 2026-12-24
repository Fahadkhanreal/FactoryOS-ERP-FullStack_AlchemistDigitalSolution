import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../config/db';
import { requireAuth, requireRole } from '../middleware/auth';
import { AuthedRequest } from '../types';
import { writeAuditLog } from '../utils/audit';
import { parseBody } from '../utils/validate';

const router = Router();
router.use(requireAuth, requireRole('ceo'));

const roleEnum = z.enum([
  'worker',
  'supervisor',
  'qc_inspector',
  'inventory_manager',
  'dept_head',
  'plant_manager',
  'ceo',
]);

const upsertUserSchema = z.object({
  full_name: z.string().trim().min(1, 'Full name is required.'),
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(6).optional(),
  role: roleEnum,
  department_id: z.string().uuid().nullable().optional(),
  line_name: z.string().nullable().optional(),
  shift: z.string().default('Morning (06:00-14:00)'),
  is_active: z.boolean().default(true),
});

const deptSchema = z.object({
  name: z.string().trim().min(1, 'Department name is required.'),
  description: z.string().trim().default(''),
});

const lineSchema = z.object({
  name: z.string().trim().min(1, 'Line name is required.'),
  department_id: z.string().uuid(),
});

const skuSchema = z.object({
  sku_code: z.string().trim().min(1, 'SKU code is required.'),
  name: z.string().trim().min(1, 'Product name is required.'),
  unit_name: z.string().trim().min(1).default('units'),
  default_daily_target: z.number().int().positive('Daily target must be > 0.'),
  department_id: z.string().uuid(),
});

router.post('/users', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(upsertUserSchema, req.body, res);
  if (!body) return;

  try {
    const hash = await bcrypt.hash(body.password || 'Factory@123', 10);
    const { rows } = await query(
      `INSERT INTO users (full_name, email, password_hash, role, department_id, line_name, shift, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, full_name, email, role, department_id, line_name, shift, is_active, created_at`,
      [
        body.full_name,
        body.email.toLowerCase(),
        hash,
        body.role,
        body.department_id ?? null,
        body.line_name ?? null,
        body.shift,
        body.is_active,
      ]
    );
    await writeAuditLog(actor, 'CREATE_USER', 'users', rows[0].id, `Created ${body.full_name} (${body.role})`);
    res.status(201).json({ user: rows[0] });
  } catch (err) {
    console.error('[admin/create-user]', err);
    res.status(400).json({ error: 'Unable to create user (email may already exist).' });
  }
});

router.put('/users/:id', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(upsertUserSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      `UPDATE users
       SET full_name = $1, email = $2, role = $3, department_id = $4, line_name = $5, shift = $6, is_active = $7
       WHERE id = $8
       RETURNING id, full_name, email, role, department_id, line_name, shift, is_active, created_at`,
      [
        body.full_name,
        body.email.toLowerCase(),
        body.role,
        body.department_id ?? null,
        body.line_name ?? null,
        body.shift,
        body.is_active,
        req.params.id,
      ]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await writeAuditLog(actor, 'UPDATE_USER', 'users', rows[0].id, `Updated ${body.full_name} (${body.role})`);
    res.json({ user: rows[0] });
  } catch (err) {
    console.error('[admin/update-user]', err);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

router.post('/departments', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(deptSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      'INSERT INTO departments (name, description) VALUES ($1, $2) RETURNING *',
      [body.name, body.description]
    );
    await writeAuditLog(actor, 'CREATE_DEPARTMENT', 'departments', rows[0].id, `Created ${body.name}`);
    res.status(201).json({ department: rows[0] });
  } catch (err) {
    console.error('[admin/create-dept]', err);
    res.status(400).json({ error: 'Failed to create department.' });
  }
});

router.post('/lines', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(lineSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      'INSERT INTO production_lines (name, department_id) VALUES ($1, $2) RETURNING *',
      [body.name, body.department_id]
    );
    await writeAuditLog(actor, 'CREATE_LINE', 'production_lines', rows[0].id, `Created ${body.name}`);
    res.status(201).json({ line: rows[0] });
  } catch (err) {
    console.error('[admin/create-line]', err);
    res.status(400).json({ error: 'Failed to create production line.' });
  }
});

router.post('/skus', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(skuSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      `INSERT INTO products_skus (sku_code, name, unit_name, default_daily_target, department_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [body.sku_code, body.name, body.unit_name, body.default_daily_target, body.department_id]
    );
    await writeAuditLog(actor, 'CREATE_SKU', 'products_skus', rows[0].id, `Created SKU ${body.sku_code}`);
    res.status(201).json({ sku: rows[0] });
  } catch (err) {
    console.error('[admin/create-sku]', err);
    res.status(400).json({ error: 'Failed to create SKU.' });
  }
});

router.put('/skus/:id', async (req: AuthedRequest, res) => {
  const actor = req.user!;
  const body = parseBody(skuSchema, req.body, res);
  if (!body) return;

  try {
    const { rows } = await query(
      `UPDATE products_skus
       SET sku_code = $1, name = $2, unit_name = $3, default_daily_target = $4, department_id = $5
       WHERE id = $6
       RETURNING *`,
      [body.sku_code, body.name, body.unit_name, body.default_daily_target, body.department_id, req.params.id]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'SKU not found.' });
      return;
    }
    await writeAuditLog(actor, 'UPDATE_SKU', 'products_skus', rows[0].id, `Updated SKU ${body.sku_code}`);
    res.json({ sku: rows[0] });
  } catch (err) {
    console.error('[admin/update-sku]', err);
    res.status(500).json({ error: 'Failed to update SKU.' });
  }
});

router.get('/audit-logs', async (_req, res) => {
  try {
    const { rows } = await query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500');
    res.json({ auditLogs: rows });
  } catch (err) {
    console.error('[admin/audit-logs]', err);
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});

export default router;
