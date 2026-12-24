-- FactoryOS — Demo Seed Script (14 Users across all 7 roles + 7 days of operational history)
-- Default password for all demo accounts: Factory@123
-- Run this after schema.sql in Supabase SQL Editor.

DO $$
DECLARE
  v_dept_asm UUID := '10000000-0000-4000-8000-000000000001';
  v_dept_pkg UUID := '10000000-0000-4000-8000-000000000002';

  v_ceo UUID := '20000000-0000-4000-8000-000000000001';
  v_pm  UUID := '20000000-0000-4000-8000-000000000002';
  v_dh1 UUID := '20000000-0000-4000-8000-000000000003';
  v_dh2 UUID := '20000000-0000-4000-8000-000000000004';
  v_sup1 UUID := '20000000-0000-4000-8000-000000000005';
  v_sup2 UUID := '20000000-0000-4000-8000-000000000006';
  v_qc  UUID := '20000000-0000-4000-8000-000000000007';
  v_inv UUID := '20000000-0000-4000-8000-000000000008';
  v_w1  UUID := '20000000-0000-4000-8000-000000000009';
  v_w2  UUID := '20000000-0000-4000-8000-000000000010';
  v_w3  UUID := '20000000-0000-4000-8000-000000000011';
  v_w4  UUID := '20000000-0000-4000-8000-000000000012';
  v_w5  UUID := '20000000-0000-4000-8000-000000000013';
  v_w6  UUID := '20000000-0000-4000-8000-000000000014';

  v_sku1 UUID := '30000000-0000-4000-8000-000000000001';
  v_sku2 UUID := '30000000-0000-4000-8000-000000000002';
  v_sku3 UUID := '30000000-0000-4000-8000-000000000003';
  v_sku4 UUID := '30000000-0000-4000-8000-000000000004';

  v_rm1 UUID := '40000000-0000-4000-8000-000000000001';
  v_rm2 UUID := '40000000-0000-4000-8000-000000000002';
  v_rm3 UUID := '40000000-0000-4000-8000-000000000003';
  v_rm4 UUID := '40000000-0000-4000-8000-000000000004';
  v_fg1 UUID := '40000000-0000-4000-8000-000000000005';
  v_fg2 UUID := '40000000-0000-4000-8000-000000000006';

  v_hash TEXT := crypt('Factory@123', gen_salt('bf', 10));
  v_mmdd TEXT := to_char(CURRENT_DATE, 'MMDD');

  v_ord_l1 UUID := '50000000-0000-4000-8000-000000000001';
  v_ord_l2 UUID := '50000000-0000-4000-8000-000000000002';
  v_ord_l3 UUID := '50000000-0000-4000-8000-000000000003';
  v_ord_p1 UUID := '50000000-0000-4000-8000-000000000004';
  v_ord_open UUID := '50000000-0000-4000-8000-000000000005';

  v_log_l2 UUID := '60000000-0000-4000-8000-000000000001';
  v_log_l3 UUID := '60000000-0000-4000-8000-000000000002';
  v_log_p1 UUID := '60000000-0000-4000-8000-000000000003';
BEGIN
  -- Clear existing demo rows idempotently
  TRUNCATE audit_logs, line_escalations, material_requests, stock_movements, qc_inspections,
           work_and_output_logs, production_orders, inventory_items, products_skus,
           production_lines, users, departments RESTART IDENTITY CASCADE;

  -- 1. Departments
  INSERT INTO departments (id, name, description) VALUES
    (v_dept_asm, 'Assembly', 'Core mechanical and sub-assembly lines'),
    (v_dept_pkg, 'Packaging', 'Protective boxing, sealing, labeling, and pallet prep');

  -- 2. Users (14 total: 1 CEO, 1 Plant Manager, 2 Dept Heads, 2 Supervisors, 1 QC, 1 Inventory, 6 Workers)
  INSERT INTO users (id, full_name, email, password_hash, role, department_id, line_name, shift, supervisor_id) VALUES
    (v_ceo,  'Tariq Mahmood',  'ceo@factoryos.demo',           v_hash, 'ceo',               NULL,       NULL,     'Morning (06:00-14:00)', NULL),
    (v_pm,   'Sanaullah Khan', 'plant@factoryos.demo',         v_hash, 'plant_manager',     NULL,       NULL,     'Morning (06:00-14:00)', v_ceo),
    (v_dh1,  'Imran Qureshi',  'head.assembly@factoryos.demo', v_hash, 'dept_head',         v_dept_asm, NULL,     'Morning (06:00-14:00)', v_pm),
    (v_dh2,  'Kamran Qureshi', 'head.packaging@factoryos.demo',v_hash, 'dept_head',         v_dept_pkg, NULL,     'Morning (06:00-14:00)', v_pm),
    (v_sup1, 'Bilal Ahmed',    'sup.a@factoryos.demo',         v_hash, 'supervisor',        v_dept_asm, 'Line A', 'Morning (06:00-14:00)', v_dh1),
    (v_sup2, 'Nadia Farooq',   'sup.p1@factoryos.demo',        v_hash, 'supervisor',        v_dept_pkg, 'Line P1','Morning (06:00-14:00)', v_dh2),
    (v_qc,   'Hamza Raza',     'qc@factoryos.demo',            v_hash, 'qc_inspector',      NULL,       NULL,     'Morning (06:00-14:00)', v_pm),
    (v_inv,  'Zainab Malik',   'store@factoryos.demo',         v_hash, 'inventory_manager', NULL,       NULL,     'Morning (06:00-14:00)', v_pm),
    (v_w1,   'Ali Hassan',     'ali@factoryos.demo',           v_hash, 'worker',            v_dept_asm, 'Line A', 'Morning (06:00-14:00)', v_sup1),
    (v_w2,   'Zainab Noor',    'worker2@factoryos.demo',       v_hash, 'worker',            v_dept_asm, 'Line A', 'Morning (06:00-14:00)', v_sup1),
    (v_w3,   'Danish Khan',    'worker3@factoryos.demo',       v_hash, 'worker',            v_dept_asm, 'Line A', 'Afternoon (14:00-22:00)', v_sup1),
    (v_w4,   'Hina Tariq',     'worker4@factoryos.demo',       v_hash, 'worker',            v_dept_pkg, 'Line P1','Morning (06:00-14:00)', v_sup2),
    (v_w5,   'Danish Nawaz',   'worker5@factoryos.demo',       v_hash, 'worker',            v_dept_pkg, 'Line P1','Morning (06:00-14:00)', v_sup2),
    (v_w6,   'Maryam Javed',   'worker6@factoryos.demo',       v_hash, 'worker',            v_dept_pkg, 'Line P1','Afternoon (14:00-22:00)', v_sup2);

  UPDATE departments SET head_user_id = v_dh1 WHERE id = v_dept_asm;
  UPDATE departments SET head_user_id = v_dh2 WHERE id = v_dept_pkg;

  -- 3. Production Lines
  INSERT INTO production_lines (name, department_id, supervisor_id) VALUES
    ('Line A',  v_dept_asm, v_sup1),
    ('Line P1', v_dept_pkg, v_sup2);

  -- 4. Products / SKUs
  INSERT INTO products_skus (id, sku_code, name, unit_name, default_daily_target, department_id) VALUES
    (v_sku1, 'CHR-001',     'Office chair',         'units', 120, v_dept_asm),
    (v_sku2, 'SKU-PCB-205', 'Control Board Module', 'units', 150, v_dept_asm),
    (v_sku3, 'SKU-BOX-310', 'Retail Export Carton', 'boxes', 200, v_dept_pkg),
    (v_sku4, 'SKU-LBL-402', 'Sealed Kit Bundle',    'packs', 180, v_dept_pkg);

  -- 5. Inventory Items
  INSERT INTO inventory_items (id, name, sku_code, type, current_qty, reorder_level, unit) VALUES
    (v_rm1, 'Steel tube',   NULL,          'raw_material',  420, 150, 'm'),
    (v_rm2, 'Seat foam',    NULL,          'raw_material',  85,  120, 'pcs'),
    (v_rm3, 'Carton sheet', NULL,          'raw_material',  680, 200, 'pcs'),
    (v_rm4, 'Packing tape', NULL,          'raw_material',  34,  50,  'rolls'),
    (v_fg1, 'Office chair', 'CHR-001',     'finished_good', 512, 100, 'units'),
    (v_fg2, 'Retail Export Carton', 'SKU-BOX-310', 'finished_good', 890, 150, 'boxes');

  -- 6. Today's Production Orders
  INSERT INTO production_orders (id, product_id, department_id, line_name, assigned_to, assigned_by, batch_code, target_qty, due_date, status) VALUES
    (v_ord_l1,   v_sku1, v_dept_asm, 'Line A',  v_w1, v_sup1, 'B-' || v_mmdd || '-L1', 120, CURRENT_DATE, 'assigned'),
    (v_ord_l2,   v_sku2, v_dept_asm, 'Line A',  v_w2, v_sup1, 'B-' || v_mmdd || '-L2', 110, CURRENT_DATE, 'submitted'),
    (v_ord_l3,   v_sku1, v_dept_asm, 'Line A',  v_w3, v_sup1, 'B-' || v_mmdd || '-L3', 100, CURRENT_DATE, 'supervisor_approved'),
    (v_ord_p1,   v_sku3, v_dept_pkg, 'Line P1', v_w4, v_sup2, 'B-' || v_mmdd || '-P1', 180, CURRENT_DATE, 'in_stock'),
    (v_ord_open, v_sku4, v_dept_pkg, 'Line P1', NULL, v_dh2,  'B-' || v_mmdd || '-P2', 160, CURRENT_DATE, 'open');

  -- 7. Today's Work Logs
  INSERT INTO work_and_output_logs (id, worker_id, order_id, work_date, clock_in, clock_out, break_minutes, hours_worked, units_submitted, notes, is_done, approval_status, reviewed_by) VALUES
    (v_log_l2, v_w2, v_ord_l2, CURRENT_DATE, CURRENT_DATE + TIME '08:00', CURRENT_DATE + TIME '16:30', 30, 8.00, 104, 'Completed solder inspection before submission.', TRUE, 'pending', NULL),
    (v_log_l3, v_w3, v_ord_l3, CURRENT_DATE, CURRENT_DATE + TIME '08:00', CURRENT_DATE + TIME '16:30', 30, 8.00, 97,  'Standard run on jig #2.', TRUE, 'approved', v_sup1),
    (v_log_p1, v_w4, v_ord_p1, CURRENT_DATE, CURRENT_DATE + TIME '08:00', CURRENT_DATE + TIME '16:30', 30, 8.00, 175, 'All cartons sealed and labeled.', TRUE, 'approved', v_sup2);

  -- 8. Today's QC Inspection
  INSERT INTO qc_inspections (log_id, order_id, batch_code, inspector_id, submitted_qty, passed_qty, defect_qty, defect_reason, qc_status) VALUES
    (v_log_p1, v_ord_p1, 'B-' || v_mmdd || '-P1', v_qc, 175, 171, 4, 'Packaging tear', 'passed');

  -- 9. Stock Movements
  INSERT INTO stock_movements (item_id, movement_type, quantity, reference_batch, notes, recorded_by) VALUES
    (v_fg2, 'in',  171, 'B-' || v_mmdd || '-P1', 'Automatic QC-passed finished goods receipt', v_qc),
    (v_rm2, 'out', 35,  'B-' || v_mmdd || '-L1', 'Issued to Line A', v_inv);

  -- 10. Material Requests & Line Escalations
  INSERT INTO material_requests (item_id, department_id, line_name, requested_by, quantity, notes, status) VALUES
    (v_rm2, v_dept_asm, 'Line A', v_sup1, 60, 'Needed for afternoon shift', 'pending');

  INSERT INTO line_escalations (department_id, line_name, reported_by, type, severity, description, status) VALUES
    (v_dept_asm, 'Line A', v_sup1, 'material_shortage', 'high', 'Seat foam will run out by afternoon', 'open');

  -- 11. Audit Log
  INSERT INTO audit_logs (actor_user_id, actor_name, actor_role, action, target_table, target_id, details) VALUES
    (v_ceo, 'Tariq Mahmood', 'ceo', 'SEED_DATABASE', 'system', 'seed', '{"message": "Initial FactoryOS demo dataset loaded"}'::jsonb);
END $$;
