-- FactoryOS — Normalized PostgreSQL Schema for Supabase
-- Run this file in Supabase SQL Editor (or psql) before running seed.sql.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Departments
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  head_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (7 Core Factory Roles)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'worker',
      'supervisor',
      'qc_inspector',
      'inventory_manager',
      'dept_head',
      'plant_manager',
      'ceo'
    )
  ),
  department_id UUID NULL REFERENCES departments(id) ON DELETE SET NULL,
  line_name TEXT NULL,
  shift TEXT NOT NULL DEFAULT 'Morning (06:00-14:00)',
  supervisor_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add circular FK from departments.head_user_id -> users.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_departments_head_user'
  ) THEN
    ALTER TABLE departments
      ADD CONSTRAINT fk_departments_head_user
      FOREIGN KEY (head_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Production Lines
CREATE TABLE IF NOT EXISTS production_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  supervisor_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Products / SKUs
CREATE TABLE IF NOT EXISTS products_skus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  unit_name TEXT NOT NULL DEFAULT 'units',
  default_daily_target INTEGER NOT NULL CHECK (default_daily_target > 0),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Inventory Items (Raw Materials & Finished Goods)
CREATE TABLE IF NOT EXISTS inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sku_code TEXT NULL,
  type TEXT NOT NULL CHECK (type IN ('raw_material', 'finished_good')),
  current_qty INTEGER NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  unit TEXT NOT NULL DEFAULT 'pcs',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Production Orders
CREATE TABLE IF NOT EXISTS production_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products_skus(id) ON DELETE RESTRICT,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  line_name TEXT NOT NULL,
  assigned_to UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  assigned_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  batch_code TEXT NOT NULL UNIQUE,
  target_qty INTEGER NOT NULL CHECK (target_qty > 0),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    status IN (
      'open',
      'assigned',
      'submitted',
      'supervisor_approved',
      'qc_passed',
      'in_stock',
      'rework',
      'rejected'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Work & Output Logs
CREATE TABLE IF NOT EXISTS work_and_output_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
  work_date DATE NOT NULL DEFAULT CURRENT_DATE,
  clock_in TIMESTAMPTZ NOT NULL,
  clock_out TIMESTAMPTZ NULL,
  break_minutes INTEGER NOT NULL DEFAULT 30 CHECK (break_minutes >= 0 AND break_minutes <= 240),
  hours_worked NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (hours_worked >= 0),
  units_submitted INTEGER NOT NULL DEFAULT 0 CHECK (units_submitted >= 0),
  notes TEXT NOT NULL DEFAULT '',
  is_done BOOLEAN NOT NULL DEFAULT FALSE,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    approval_status IN ('pending', 'approved', 'rejected')
  ),
  reviewed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. QC Inspections
CREATE TABLE IF NOT EXISTS qc_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  log_id UUID NOT NULL REFERENCES work_and_output_logs(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
  batch_code TEXT NOT NULL,
  inspector_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submitted_qty INTEGER NOT NULL CHECK (submitted_qty >= 0),
  passed_qty INTEGER NOT NULL CHECK (passed_qty >= 0),
  defect_qty INTEGER NOT NULL CHECK (defect_qty >= 0),
  defect_reason TEXT NOT NULL DEFAULT 'None',
  qc_status TEXT NOT NULL CHECK (qc_status IN ('passed', 'rework', 'rejected')),
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_qc_qty_sum CHECK (passed_qty + defect_qty = submitted_qty)
);

-- 9. Stock Movements
CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reference_batch TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Material Requests (Supervisor -> Inventory Manager)
CREATE TABLE IF NOT EXISTS material_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  line_name TEXT NOT NULL,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  reviewed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Line Escalations (Supervisor -> Dept Head / Plant Manager)
CREATE TABLE IF NOT EXISTS line_escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  line_name TEXT NOT NULL,
  reported_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('machine_downtime', 'material_shortage', 'quality_alert')),
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('medium', 'high')),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolved_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ NULL
);

-- 12. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast filtering & foreign key lookups
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id);
CREATE INDEX IF NOT EXISTS idx_users_line ON users(line_name);
CREATE INDEX IF NOT EXISTS idx_orders_dept_status ON production_orders(department_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_assigned_to ON production_orders(assigned_to);
CREATE INDEX IF NOT EXISTS idx_orders_due_date ON production_orders(due_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_logs_worker_date ON work_and_output_logs(worker_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_logs_order ON work_and_output_logs(order_id);
CREATE INDEX IF NOT EXISTS idx_work_logs_approval ON work_and_output_logs(approval_status);
CREATE INDEX IF NOT EXISTS idx_qc_batch ON qc_inspections(batch_code);
CREATE INDEX IF NOT EXISTS idx_qc_inspected_at ON qc_inspections(inspected_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id);
