export type UserRole =
  | 'worker'
  | 'supervisor'
  | 'qc_inspector'
  | 'inventory_manager'
  | 'dept_head'
  | 'plant_manager'
  | 'ceo';

export type OrderStatus =
  | 'open'
  | 'assigned'
  | 'submitted'
  | 'supervisor_approved'
  | 'qc_passed'
  | 'in_stock'
  | 'rework'
  | 'rejected';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type QcDecision = 'passed' | 'rework' | 'rejected';

export type InventoryType = 'raw_material' | 'finished_good';

export type MovementType = 'in' | 'out';

export type MaterialRequestStatus = 'pending' | 'approved' | 'declined';

export type EscalationType = 'machine_downtime' | 'material_shortage' | 'quality_alert';

export type EscalationStatus = 'open' | 'resolved';

export interface Department {
  id: string;
  name: string;
  description: string;
  head_user_id: string | null;
  created_at: string;
}

export interface ProductionLine {
  id: string;
  name: string;
  department_id: string;
  supervisor_id: string | null;
  is_active: boolean;
}

export interface User {
  id: string;
  full_name: string;
  email: string;
  password: string; // Demo only; backend stores bcrypt password_hash
  role: UserRole;
  department_id: string | null;
  line_name: string | null;
  shift: 'Morning (06:00-14:00)' | 'Afternoon (14:00-22:00)' | 'Night (22:00-06:00)';
  supervisor_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ProductSku {
  id: string;
  sku_code: string;
  name: string;
  unit_name: string;
  default_daily_target: number;
  department_id: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  sku_code?: string;
  type: InventoryType;
  current_qty: number;
  reorder_level: number;
  unit: string;
  updated_at: string;
}

export interface ProductionOrder {
  id: string;
  product_id: string;
  department_id: string;
  line_name: string;
  assigned_to: string | null;
  assigned_by: string;
  batch_code: string;
  target_qty: number;
  due_date: string; // YYYY-MM-DD
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

export interface WorkAndOutputLog {
  id: string;
  worker_id: string;
  order_id: string;
  work_date: string; // YYYY-MM-DD
  clock_in: string; // ISO
  clock_out: string | null; // ISO
  break_minutes: number;
  hours_worked: number;
  units_submitted: number;
  notes: string;
  is_done: boolean;
  approval_status: ApprovalStatus;
  reviewed_by: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface QcInspection {
  id: string;
  log_id: string;
  order_id: string;
  batch_code: string;
  inspector_id: string;
  submitted_qty: number;
  passed_qty: number;
  defect_qty: number;
  defect_reason: string;
  qc_status: QcDecision;
  inspected_at: string;
}

export interface StockMovement {
  id: string;
  item_id: string;
  movement_type: MovementType;
  quantity: number;
  reference_batch: string;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export interface MaterialRequest {
  id: string;
  item_id: string;
  department_id: string;
  line_name: string;
  requested_by: string;
  quantity: number;
  notes: string;
  status: MaterialRequestStatus;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LineEscalation {
  id: string;
  department_id: string;
  line_name: string;
  reported_by: string;
  type: EscalationType;
  severity: 'medium' | 'high';
  description: string;
  status: EscalationStatus;
  resolved_by: string | null;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AuditLog {
  id: string;
  actor_user_id: string;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  target_table: string;
  target_id: string;
  details: string;
  created_at: string;
}

export interface ActiveClockSession {
  worker_id: string;
  clock_in: string;
}

export interface FactoryDatabase {
  departments: Department[];
  lines: ProductionLine[];
  users: User[];
  products: ProductSku[];
  inventory: InventoryItem[];
  orders: ProductionOrder[];
  workLogs: WorkAndOutputLog[];
  qcInspections: QcInspection[];
  stockMovements: StockMovement[];
  materialRequests: MaterialRequest[];
  escalations: LineEscalation[];
  auditLogs: AuditLog[];
  activeClocks: ActiveClockSession[];
}

export const ROLE_LABELS: Record<UserRole, string> = {
  worker: 'Worker / Operator',
  supervisor: 'Line Supervisor',
  qc_inspector: 'QC Inspector',
  inventory_manager: 'Inventory Manager',
  dept_head: 'Department Head',
  plant_manager: 'Plant Manager',
  ceo: 'CEO / Admin',
};

export const ROLE_HOME: Record<UserRole, string> = {
  worker: '/dashboard/worker',
  supervisor: '/dashboard/supervisor',
  qc_inspector: '/dashboard/qc',
  inventory_manager: '/dashboard/inventory',
  dept_head: '/dashboard/dept-head',
  plant_manager: '/dashboard/plant-manager',
  ceo: '/dashboard/ceo',
};
