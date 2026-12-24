import { createInitialDemoData } from './demo-data';
import {
  AuditLog,
  Department,
  EscalationType,
  FactoryDatabase,
  InventoryItem,
  InventoryType,
  LineEscalation,
  MaterialRequest,
  MovementType,
  ProductSku,
  ProductionLine,
  ProductionOrder,
  QcDecision,
  QcInspection,
  StockMovement,
  User,
  UserRole,
  WorkAndOutputLog,
} from './types';

/**
 * SECURITY NOTE:
 * Client-side role checks in demo mode and UI route guards are for UX only.
 * When NEXT_PUBLIC_API_URL is configured, all requests go to the Express backend,
 * which enforces JWT authentication, strict server-side RBAC + department/line scope
 * checks (returning HTTP 403 Forbidden), and repeats all Zod + state-machine validations.
 */

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

const DB_STORAGE_KEY = 'factoryos_demo_db_v4';
const SESSION_STORAGE_KEY = 'factoryos_session_user_id_v1';
const TOKEN_STORAGE_KEY = 'factoryos_jwt_token_v1';

const DEMO_EMAIL_BY_ROLE: Record<UserRole, string> = {
  worker: 'ali@factoryos.demo',
  supervisor: 'sup.a@factoryos.demo',
  qc_inspector: 'qc@factoryos.demo',
  inventory_manager: 'store@factoryos.demo',
  dept_head: 'head.assembly@factoryos.demo',
  plant_manager: 'plant@factoryos.demo',
  ceo: 'ceo@factoryos.demo',
};

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

function setToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function httpRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadDb(): FactoryDatabase {
  if (typeof window === 'undefined') {
    return createInitialDemoData();
  }
  const raw = window.localStorage.getItem(DB_STORAGE_KEY);
  if (!raw) {
    const initial = createInitialDemoData();
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw) as FactoryDatabase;
  } catch {
    const initial = createInitialDemoData();
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
}

function saveDb(db: FactoryDatabase): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

function appendAudit(
  db: FactoryDatabase,
  actor: User,
  action: string,
  target_table: string,
  target_id: string,
  details: string
): void {
  const entry: AuditLog = {
    id: uid('aud'),
    actor_user_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    target_table,
    target_id,
    details,
    created_at: nowIso(),
  };
  db.auditLogs.unshift(entry);
}

function requireActor(db: FactoryDatabase, actorId: string, allowedRoles?: UserRole[]): User {
  const actor = db.users.find((u) => u.id === actorId && u.is_active);
  if (!actor) {
    throw new Error('401 Unauthorized: Active user session not found.');
  }
  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    throw new Error(`403 Forbidden: Role "${actor.role}" is not permitted to perform this action.`);
  }
  return actor;
}

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be greater than zero.`);
  }
}

function assertNonNegativeNumber(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} cannot be negative.`);
  }
}

export const api = {
  // ---- Session & Demo Reset ----
  async login(email: string, password: string): Promise<User> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.token);
      return res.user;
    }

    const db = loadDb();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password
    );
    if (!user) {
      throw new Error('Invalid email or password.');
    }
    if (!user.is_active) {
      throw new Error('This account has been deactivated. Contact CEO/Admin.');
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SESSION_STORAGE_KEY, user.id);
    }
    return user;
  },

  async loginAsDemoRole(role: UserRole): Promise<User> {
    if (API_BASE_URL) {
      return this.login(DEMO_EMAIL_BY_ROLE[role], 'Factory@123');
    }

    const db = loadDb();
    const user = db.users.find((u) => u.role === role && u.is_active);
    if (!user) {
      throw new Error(`No active demo user found for role ${role}.`);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SESSION_STORAGE_KEY, user.id);
    }
    return user;
  },

  async getCurrentUser(): Promise<User | null> {
    if (API_BASE_URL) {
      const token = getToken();
      if (!token) return null;
      try {
        const res = await httpRequest<{ user: User }>('/api/auth/me');
        return res.user;
      } catch {
        setToken(null);
        return null;
      }
    }

    if (typeof window === 'undefined') return null;
    const userId = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!userId) return null;
    const db = loadDb();
    return db.users.find((u) => u.id === userId && u.is_active) ?? null;
  },

  async logout(): Promise<void> {
    if (API_BASE_URL) {
      setToken(null);
      return;
    }
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  },

  async resetDemoData(): Promise<FactoryDatabase> {
    if (API_BASE_URL) {
      return this.getDatabaseSnapshot();
    }
    const initial = createInitialDemoData();
    saveDb(initial);
    return initial;
  },

  // ---- Snapshot Read ----
  async getDatabaseSnapshot(): Promise<FactoryDatabase> {
    if (API_BASE_URL) {
      const token = getToken();
      if (!token) return createInitialDemoData();
      const data = await httpRequest<Omit<FactoryDatabase, 'activeClocks'>>('/api/dashboard/snapshot');
      const orders = (data.orders || []).map((o) => ({
        ...o,
        due_date: o.due_date ? String(o.due_date).slice(0, 10) : '',
      }));
      const workLogs = (data.workLogs || []).map((l) => ({
        ...l,
        work_date: l.work_date ? String(l.work_date).slice(0, 10) : '',
        hours_worked: Number(l.hours_worked ?? 0),
        units_submitted: Number(l.units_submitted ?? 0),
        break_minutes: Number(l.break_minutes ?? 0),
      }));
      const activeClocks = workLogs
        .filter((l) => !l.clock_out)
        .map((l) => ({ worker_id: l.worker_id, clock_in: l.clock_in }));
      return { ...data, orders, workLogs, activeClocks };
    }
    return loadDb();
  },

  // ---- Worker: Clock In / Clock Out ----
  async clockIn(workerId: string): Promise<void> {
    if (API_BASE_URL) {
      await httpRequest('/api/worker/clock-in', { method: 'POST' });
      return;
    }

    const db = loadDb();
    const actor = requireActor(db, workerId, ['worker']);
    const existing = db.activeClocks.find((c) => c.worker_id === actor.id);
    if (existing) {
      throw new Error('You are already clocked in.');
    }
    const today = todayDate();
    const todayLogs = db.workLogs.filter((l) => l.worker_id === actor.id && l.work_date === today);
    const hasSubmittedUnitsToday = todayLogs.some((l) => l.units_submitted > 0);
    const hasReworkOrRejected = db.orders.some(
      (o) => o.assigned_to === actor.id && o.status === 'rework'
    ) || todayLogs.some((l) => l.approval_status === 'rejected');
    if (hasSubmittedUnitsToday && !hasReworkOrRejected) {
      throw new Error("Today's shift is already logged.");
    }
    db.activeClocks.push({ worker_id: actor.id, clock_in: nowIso() });
    appendAudit(db, actor, 'CLOCK_IN', 'work_and_output_logs', actor.id, 'Worker clocked in for shift');
    saveDb(db);
  },

  async clockOut(workerId: string, breakMinutes: number): Promise<number> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ log: WorkAndOutputLog }>('/api/worker/clock-out', {
        method: 'POST',
        body: JSON.stringify({ breakMinutes }),
      });
      return Number(res.log.hours_worked);
    }

    const db = loadDb();
    const actor = requireActor(db, workerId, ['worker']);
    if (!Number.isFinite(breakMinutes) || breakMinutes < 0 || breakMinutes > 240) {
      throw new Error('Break must be between 0 and 240 minutes.');
    }
    const idx = db.activeClocks.findIndex((c) => c.worker_id === actor.id);
    if (idx === -1) {
      throw new Error('You are not currently clocked in.');
    }
    const session = db.activeClocks[idx];
    const clockOutIso = nowIso();
    const elapsedMs = Math.max(0, new Date(clockOutIso).getTime() - new Date(session.clock_in).getTime());
    const netHours = Math.max(0, Number((elapsedMs / 3600000 - breakMinutes / 60).toFixed(2)));
    db.activeClocks.splice(idx, 1);

    const activeOrder = db.orders.find(
      (o) => o.assigned_to === actor.id && (o.status === 'assigned' || o.status === 'rework')
    );
    if (activeOrder) {
      const log: WorkAndOutputLog = {
        id: uid('log'),
        worker_id: actor.id,
        order_id: activeOrder.id,
        work_date: todayDate(),
        clock_in: session.clock_in,
        clock_out: clockOutIso,
        break_minutes: Math.round(breakMinutes),
        hours_worked: netHours,
        units_submitted: 0,
        notes: 'Clocked out from shift clock',
        is_done: false,
        approval_status: 'pending',
        reviewed_by: null,
        rejection_reason: null,
        created_at: clockOutIso,
      };
      db.workLogs.unshift(log);
    }

    appendAudit(
      db,
      actor,
      'CLOCK_OUT',
      'work_and_output_logs',
      actor.id,
      `Worker clocked out (${netHours} hrs net, ${breakMinutes}m break)`
    );
    saveDb(db);
    return netHours;
  },

  // ---- Worker: Submit Output / Mark Done ----
  async submitWorkOutput(
    workerId: string,
    payload: {
      orderId: string;
      unitsSubmitted: number;
      hoursWorked?: number;
      breakMinutes: number;
      notes: string;
      markDone: boolean;
    }
  ): Promise<WorkAndOutputLog> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ log: WorkAndOutputLog }>('/api/worker/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.log;
    }

    const db = loadDb();
    const actor = requireActor(db, workerId, ['worker']);
    const clockIdx = db.activeClocks.findIndex((c) => c.worker_id === actor.id);
    if (clockIdx === -1) {
      throw new Error('Clock in before you submit output.');
    }
    if (!Number.isInteger(payload.unitsSubmitted) || payload.unitsSubmitted < 0) {
      throw new Error('Units must be a whole number, 0 or more.');
    }
    if (!Number.isFinite(payload.breakMinutes) || payload.breakMinutes < 0 || payload.breakMinutes > 240) {
      throw new Error('Break must be between 0 and 240 minutes.');
    }

    const order = db.orders.find((o) => o.id === payload.orderId);
    if (!order) throw new Error('Production order not found.');
    if (order.assigned_to !== actor.id) {
      throw new Error('403 Forbidden: This order is not assigned to you.');
    }
    if (order.status !== 'assigned' && order.status !== 'rework') {
      throw new Error(`Invalid status transition: cannot submit output when order is "${order.status}".`);
    }

    const activeClock = db.activeClocks[clockIdx];
    const clockOutIso = nowIso();
    const elapsedMs = Math.max(0, new Date(clockOutIso).getTime() - new Date(activeClock.clock_in).getTime());
    const computedHours = Math.max(
      0,
      Number((elapsedMs / 3600000 - payload.breakMinutes / 60).toFixed(2))
    );
    db.activeClocks.splice(clockIdx, 1);

    const newLog: WorkAndOutputLog = {
      id: uid('log'),
      worker_id: actor.id,
      order_id: order.id,
      work_date: todayDate(),
      clock_in: activeClock.clock_in,
      clock_out: clockOutIso,
      break_minutes: Math.round(payload.breakMinutes),
      hours_worked: computedHours,
      units_submitted: payload.unitsSubmitted,
      notes: payload.notes.trim().slice(0, 500),
      is_done: payload.markDone,
      approval_status: 'pending',
      reviewed_by: null,
      rejection_reason: null,
      created_at: clockOutIso,
    };

    db.workLogs.unshift(newLog);
    if (payload.markDone) {
      order.status = 'submitted';
      order.updated_at = clockOutIso;
    }

    appendAudit(
      db,
      actor,
      'SUBMIT_OUTPUT',
      'work_and_output_logs',
      newLog.id,
      `Submitted ${newLog.units_submitted} units (${newLog.hours_worked}h) for batch ${order.batch_code}${payload.markDone ? ' [Marked Done]' : ''}`
    );
    saveDb(db);
    return newLog;
  },

  // ---- Supervisor: Assign Order & Target ----
  async assignOrderToWorker(
    supervisorId: string,
    payload: { orderId: string; workerId: string; targetQty: number }
  ): Promise<ProductionOrder> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ order: ProductionOrder }>('/api/supervisor/assign', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.order;
    }

    const db = loadDb();
    const actor = requireActor(db, supervisorId, ['supervisor', 'dept_head', 'ceo']);
    if (!Number.isInteger(payload.targetQty) || payload.targetQty <= 0) {
      throw new Error('Target must be a whole number above 0.');
    }

    const order = db.orders.find((o) => o.id === payload.orderId);
    if (!order) throw new Error('Order not found.');
    if (actor.role === 'supervisor' && order.line_name !== actor.line_name) {
      throw new Error('403 Forbidden: You can only manage orders on your own line.');
    }
    if (order.status !== 'open' && order.status !== 'assigned') {
      throw new Error(`Invalid status jump: cannot assign order in "${order.status}" state.`);
    }

    const worker = db.users.find((u) => u.id === payload.workerId && u.role === 'worker' && u.is_active);
    if (!worker) throw new Error('Selected worker not found or inactive.');
    if (actor.role === 'supervisor' && worker.line_name !== actor.line_name) {
      throw new Error('You can only assign workers on your line.');
    }

    order.assigned_to = worker.id;
    order.assigned_by = actor.id;
    order.target_qty = payload.targetQty;
    order.status = 'assigned';
    order.updated_at = nowIso();

    appendAudit(
      db,
      actor,
      'ASSIGN_ORDER',
      'production_orders',
      order.id,
      `Assigned batch ${order.batch_code} (${order.target_qty} target) to ${worker.full_name}`
    );
    saveDb(db);
    return order;
  },

  // ---- Supervisor: Approve / Reject Work Log ----
  async reviewWorkLog(
    supervisorId: string,
    payload: { logId: string; decision: 'approved' | 'rejected'; rejectionReason?: string }
  ): Promise<WorkAndOutputLog> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ log: WorkAndOutputLog }>('/api/supervisor/review-log', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.log;
    }

    const db = loadDb();
    const actor = requireActor(db, supervisorId, ['supervisor', 'dept_head', 'ceo']);
    const log = db.workLogs.find((l) => l.id === payload.logId);
    if (!log) throw new Error('Work log not found.');
    if (log.approval_status !== 'pending') {
      throw new Error('This log has already been reviewed.');
    }

    const order = db.orders.find((o) => o.id === log.order_id);
    if (!order) throw new Error('Associated production order not found.');
    if (actor.role === 'supervisor' && order.line_name !== actor.line_name) {
      throw new Error('403 Forbidden: You can only review logs from your own line.');
    }

    if (payload.decision === 'rejected') {
      const reason = (payload.rejectionReason ?? '').trim();
      if (reason.length < 5) {
        throw new Error('Give a rejection reason of at least 5 characters.');
      }
      log.approval_status = 'rejected';
      log.reviewed_by = actor.id;
      log.rejection_reason = reason;
      order.status = 'assigned';
      order.updated_at = nowIso();

      appendAudit(
        db,
        actor,
        'REJECT_LOG',
        'work_and_output_logs',
        log.id,
        `Rejected log for batch ${order.batch_code}: ${reason}`
      );
    } else {
      if (order.status !== 'submitted') {
        throw new Error('Invalid status jump: order must be "submitted" before supervisor approval.');
      }
      log.approval_status = 'approved';
      log.reviewed_by = actor.id;
      log.rejection_reason = null;
      order.status = 'supervisor_approved';
      order.updated_at = nowIso();

      appendAudit(
        db,
        actor,
        'APPROVE_LOG',
        'work_and_output_logs',
        log.id,
        `Approved ${log.units_submitted} units (${log.hours_worked}h) for batch ${order.batch_code}`
      );
    }

    saveDb(db);
    return log;
  },

  // ---- Supervisor: Material Request & Escalation ----
  async createMaterialRequest(
    actorId: string,
    payload: { itemId: string; quantity: number; notes: string }
  ): Promise<MaterialRequest> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ request: MaterialRequest }>('/api/supervisor/material-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.request;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['supervisor', 'dept_head', 'ceo']);
    if (!Number.isFinite(payload.quantity) || payload.quantity <= 0) {
      throw new Error('Quantity must be more than 0.');
    }

    const item = db.inventory.find((i) => i.id === payload.itemId && i.type === 'raw_material');
    if (!item) throw new Error('Raw material item not found.');

    const req: MaterialRequest = {
      id: uid('req'),
      item_id: item.id,
      department_id: actor.department_id ?? 'dept-asm',
      line_name: actor.line_name ?? 'Line A',
      requested_by: actor.id,
      quantity: Math.round(payload.quantity),
      notes: payload.notes.trim(),
      status: 'pending',
      reviewed_by: null,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    db.materialRequests.unshift(req);
    appendAudit(
      db,
      actor,
      'REQUEST_MATERIAL',
      'material_requests',
      req.id,
      `Requested ${req.quantity} ${item.unit} of ${item.name} for ${req.line_name}`
    );
    saveDb(db);
    return req;
  },

  async flagLineEscalation(
    actorId: string,
    payload: { type: EscalationType; severity: 'medium' | 'high'; description: string }
  ): Promise<LineEscalation> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ escalation: LineEscalation }>('/api/supervisor/escalations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.escalation;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['supervisor', 'dept_head', 'ceo']);
    if (payload.description.trim().length < 5) {
      throw new Error('Describe the issue in a few words.');
    }

    const esc: LineEscalation = {
      id: uid('esc'),
      department_id: actor.department_id ?? 'dept-asm',
      line_name: actor.line_name ?? 'Line A',
      reported_by: actor.id,
      type: payload.type,
      severity: payload.severity,
      description: payload.description.trim().slice(0, 300),
      status: 'open',
      resolved_by: null,
      resolution_note: null,
      created_at: nowIso(),
      resolved_at: null,
    };
    db.escalations.unshift(esc);
    appendAudit(
      db,
      actor,
      'FLAG_ESCALATION',
      'line_escalations',
      esc.id,
      `Flagged ${esc.type} (${esc.severity}) on ${esc.line_name}: ${esc.description}`
    );
    saveDb(db);
    return esc;
  },

  // ---- QC Inspector: Inspect Batch ----
  async submitQcInspection(
    inspectorId: string,
    payload: {
      orderId: string;
      passedQty: number;
      defectQty: number;
      defectReason: string;
      decision: QcDecision;
    }
  ): Promise<QcInspection> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ inspection: QcInspection }>('/api/qc/inspect', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.inspection;
    }

    const db = loadDb();
    const actor = requireActor(db, inspectorId, ['qc_inspector', 'ceo']);
    assertNonNegativeNumber(payload.passedQty, 'Passed units');
    assertNonNegativeNumber(payload.defectQty, 'Defective units');

    const order = db.orders.find((o) => o.id === payload.orderId);
    if (!order) throw new Error('Production order not found.');
    if (order.status !== 'supervisor_approved') {
      throw new Error('Invalid status jump: batch must be "supervisor_approved" before QC inspection.');
    }

    const latestLog = db.workLogs.find(
      (l) => l.order_id === order.id && l.approval_status === 'approved'
    );
    if (!latestLog) {
      throw new Error('No supervisor-approved work log found for this batch.');
    }

    const passed = Math.round(payload.passedQty);
    const defect = Math.round(payload.defectQty);
    if (passed + defect !== latestLog.units_submitted) {
      throw new Error(
        `Passed (${passed}) + Defective (${defect}) must equal submitted units (${latestLog.units_submitted}).`
      );
    }
    if (defect > 0 && !payload.defectReason.trim()) {
      throw new Error('Please provide a defect reason when defective units > 0.');
    }

    const inspection: QcInspection = {
      id: uid('qc'),
      log_id: latestLog.id,
      order_id: order.id,
      batch_code: order.batch_code,
      inspector_id: actor.id,
      submitted_qty: latestLog.units_submitted,
      passed_qty: passed,
      defect_qty: defect,
      defect_reason: payload.defectReason.trim() || 'None',
      qc_status: payload.decision,
      inspected_at: nowIso(),
    };
    db.qcInspections.unshift(inspection);

    if (payload.decision === 'passed') {
      order.status = 'qc_passed';
      const sku = db.products.find((p) => p.id === order.product_id);
      let fgItem = db.inventory.find(
        (i) => i.type === 'finished_good' && sku && i.sku_code === sku.sku_code
      );
      if (!fgItem && sku) {
        fgItem = {
          id: uid('inv-fg'),
          name: sku.name,
          sku_code: sku.sku_code,
          type: 'finished_good',
          current_qty: 0,
          reorder_level: 100,
          unit: sku.unit_name,
          updated_at: nowIso(),
        };
        db.inventory.push(fgItem);
      }
      if (fgItem && passed > 0) {
        fgItem.current_qty += passed;
        fgItem.updated_at = nowIso();
        const mov: StockMovement = {
          id: uid('mov'),
          item_id: fgItem.id,
          movement_type: 'in',
          quantity: passed,
          reference_batch: order.batch_code,
          notes: 'Automatic QC-passed finished goods receipt',
          recorded_by: actor.id,
          created_at: nowIso(),
        };
        db.stockMovements.unshift(mov);
        order.status = 'in_stock';
        appendAudit(
          db,
          actor,
          'AUTO_STOCK_IN',
          'stock_movements',
          mov.id,
          `Added ${passed} QC-passed units of ${fgItem.name} (${order.batch_code}) to finished goods`
        );
      }
    } else if (payload.decision === 'rework') {
      order.status = 'rework';
    } else {
      order.status = 'rejected';
    }
    order.updated_at = nowIso();

    appendAudit(
      db,
      actor,
      'QC_INSPECT',
      'qc_inspections',
      inspection.id,
      `Batch ${order.batch_code} marked ${payload.decision.toUpperCase()} (${passed} passed, ${defect} defective)`
    );
    saveDb(db);
    return inspection;
  },

  // ---- Inventory Manager: Stock In/Out & Material Requests ----
  async recordStockMovement(
    actorId: string,
    payload: {
      itemId: string;
      movementType: MovementType;
      quantity: number;
      referenceBatch: string;
      notes: string;
    }
  ): Promise<StockMovement> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ movement: StockMovement }>('/api/inventory/movements', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.movement;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['inventory_manager', 'ceo']);
    assertPositiveInt(payload.quantity, 'Quantity');

    const item = db.inventory.find((i) => i.id === payload.itemId);
    if (!item) throw new Error('Inventory item not found.');

    const qty = Math.round(payload.quantity);
    if (payload.movementType === 'out' && item.current_qty - qty < 0) {
      throw new Error(`Insufficient stock: only ${item.current_qty} ${item.unit} available.`);
    }

    item.current_qty = payload.movementType === 'in' ? item.current_qty + qty : item.current_qty - qty;
    item.updated_at = nowIso();

    const movement: StockMovement = {
      id: uid('mov'),
      item_id: item.id,
      movement_type: payload.movementType,
      quantity: qty,
      reference_batch: payload.referenceBatch.trim() || 'MANUAL',
      notes: payload.notes.trim(),
      recorded_by: actor.id,
      created_at: nowIso(),
    };
    db.stockMovements.unshift(movement);

    appendAudit(
      db,
      actor,
      payload.movementType === 'in' ? 'STOCK_IN' : 'STOCK_OUT',
      'stock_movements',
      movement.id,
      `${payload.movementType.toUpperCase()} ${qty} ${item.unit} of ${item.name} (Ref: ${movement.reference_batch})`
    );
    saveDb(db);
    return movement;
  },

  async reviewMaterialRequest(
    actorId: string,
    payload: { requestId: string; decision: 'approved' | 'declined' }
  ): Promise<MaterialRequest> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ request: MaterialRequest }>(
        `/api/inventory/material-requests/${payload.requestId}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision: payload.decision }),
        }
      );
      return res.request;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['inventory_manager', 'ceo']);
    const req = db.materialRequests.find((r) => r.id === payload.requestId);
    if (!req) throw new Error('Material request not found.');
    if (req.status !== 'pending') {
      throw new Error('Material request has already been processed.');
    }

    const item = db.inventory.find((i) => i.id === req.item_id);
    if (!item) throw new Error('Inventory item not found.');

    if (payload.decision === 'approved') {
      if (item.current_qty - req.quantity < 0) {
        throw new Error(`Cannot approve: only ${item.current_qty} ${item.unit} in stock.`);
      }
      item.current_qty -= req.quantity;
      item.updated_at = nowIso();
      const movement: StockMovement = {
        id: uid('mov'),
        item_id: item.id,
        movement_type: 'out',
        quantity: req.quantity,
        reference_batch: req.line_name,
        notes: `Issued for material request ${req.id}`,
        recorded_by: actor.id,
        created_at: nowIso(),
      };
      db.stockMovements.unshift(movement);
    }

    req.status = payload.decision;
    req.reviewed_by = actor.id;
    req.updated_at = nowIso();

    appendAudit(
      db,
      actor,
      payload.decision === 'approved' ? 'APPROVE_MATERIAL_REQ' : 'DECLINE_MATERIAL_REQ',
      'material_requests',
      req.id,
      `${payload.decision.toUpperCase()} request for ${req.quantity} ${item.unit} of ${item.name} (${req.line_name})`
    );
    saveDb(db);
    return req;
  },

  // ---- Dept Head & CEO: Create Production Order ----
  async createProductionOrder(
    actorId: string,
    payload: {
      productId: string;
      departmentId: string;
      lineName: string;
      targetQty: number;
      dueDate: string;
      assignedTo?: string | null;
    }
  ): Promise<ProductionOrder> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ order: ProductionOrder }>('/api/operations/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.order;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['dept_head', 'ceo']);
    if (!Number.isInteger(payload.targetQty) || payload.targetQty <= 0) {
      throw new Error('Target must be a whole number above 0.');
    }
    const today = todayDate();
    if (!payload.dueDate || payload.dueDate < today) {
      throw new Error("Due date can't be in the past.");
    }

    if (actor.role === 'dept_head' && actor.department_id !== payload.departmentId) {
      throw new Error('403 Forbidden: Department Head can only create orders in their own department.');
    }

    const sku = db.products.find((p) => p.id === payload.productId);
    if (!sku) throw new Error('Product SKU not found.');

    const batchNum = 107 + db.orders.length;
    const order: ProductionOrder = {
      id: uid('ord'),
      product_id: sku.id,
      department_id: payload.departmentId,
      line_name: payload.lineName,
      assigned_to: payload.assignedTo || null,
      assigned_by: actor.id,
      batch_code: `B-2026-${batchNum}`,
      target_qty: payload.targetQty,
      due_date: payload.dueDate,
      status: payload.assignedTo ? 'assigned' : 'open',
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    db.orders.unshift(order);

    appendAudit(
      db,
      actor,
      'CREATE_ORDER',
      'production_orders',
      order.id,
      `Created batch ${order.batch_code} (${order.target_qty} ${sku.unit_name} of ${sku.sku_code})`
    );
    saveDb(db);
    return order;
  },

  // ---- Dept Head / CEO: Change Worker Shift & Resolve Escalation ----
  async updateWorkerShift(
    actorId: string,
    payload: { workerId: string; shift: User['shift'] }
  ): Promise<User> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ user: User }>(`/api/operations/workers/${payload.workerId}/shift`, {
        method: 'PATCH',
        body: JSON.stringify({ shift: payload.shift }),
      });
      return res.user;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['dept_head', 'ceo']);
    const worker = db.users.find((u) => u.id === payload.workerId);
    if (!worker) throw new Error('Worker not found.');
    if (actor.role === 'dept_head' && worker.department_id !== actor.department_id) {
      throw new Error('403 Forbidden: Worker is outside your department.');
    }
    const prev = worker.shift;
    worker.shift = payload.shift;
    appendAudit(
      db,
      actor,
      'UPDATE_SHIFT',
      'users',
      worker.id,
      `Changed ${worker.full_name} shift from ${prev} to ${payload.shift}`
    );
    saveDb(db);
    return worker;
  },

  async resolveEscalation(
    actorId: string,
    payload: { escalationId: string; resolutionNote: string }
  ): Promise<LineEscalation> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ escalation: LineEscalation }>(
        `/api/operations/escalations/${payload.escalationId}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({ resolutionNote: payload.resolutionNote }),
        }
      );
      return res.escalation;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['dept_head', 'plant_manager', 'ceo']);
    const esc = db.escalations.find((e) => e.id === payload.escalationId);
    if (!esc) throw new Error('Escalation not found.');
    if (actor.role === 'dept_head' && esc.department_id !== actor.department_id) {
      throw new Error('403 Forbidden: Escalation belongs to another department.');
    }
    if (!payload.resolutionNote.trim()) {
      throw new Error('Resolution note is required.');
    }
    esc.status = 'resolved';
    esc.resolved_by = actor.id;
    esc.resolution_note = payload.resolutionNote.trim();
    esc.resolved_at = nowIso();

    appendAudit(
      db,
      actor,
      'RESOLVE_ESCALATION',
      'line_escalations',
      esc.id,
      `Resolved ${esc.type} on ${esc.line_name}: ${esc.resolution_note}`
    );
    saveDb(db);
    return esc;
  },

  // ---- CEO Only: Admin Users, Departments, Lines & SKUs ----
  async upsertUser(
    actorId: string,
    payload: {
      id?: string;
      full_name: string;
      email: string;
      password?: string;
      role: UserRole;
      department_id: string | null;
      line_name: string | null;
      shift: User['shift'];
      is_active: boolean;
    }
  ): Promise<User> {
    if (API_BASE_URL) {
      if (payload.id) {
        const res = await httpRequest<{ user: User }>(`/api/admin/users/${payload.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        return res.user;
      }
      const res = await httpRequest<{ user: User }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          password: payload.password?.trim() || undefined,
        }),
      });
      return res.user;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['ceo']);

    if (!payload.full_name.trim() || !payload.email.trim()) {
      throw new Error('Full name and email are required.');
    }

    if (payload.id) {
      const existing = db.users.find((u) => u.id === payload.id);
      if (!existing) throw new Error('User not found.');
      existing.full_name = payload.full_name.trim();
      existing.email = payload.email.trim().toLowerCase();
      existing.role = payload.role;
      existing.department_id = payload.department_id;
      existing.line_name = payload.line_name;
      existing.shift = payload.shift;
      existing.is_active = payload.is_active;

      appendAudit(
        db,
        actor,
        'UPDATE_USER',
        'users',
        existing.id,
        `Updated user ${existing.full_name} (role: ${existing.role}, active: ${existing.is_active})`
      );
      saveDb(db);
      return existing;
    }

    if (db.users.some((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase())) {
      throw new Error('A user with this email already exists.');
    }

    const newUser: User = {
      id: uid('usr'),
      full_name: payload.full_name.trim(),
      email: payload.email.trim().toLowerCase(),
      password: 'Factory@123',
      role: payload.role,
      department_id: payload.department_id,
      line_name: payload.line_name,
      shift: payload.shift,
      supervisor_id: null,
      is_active: payload.is_active,
      created_at: nowIso(),
    };
    db.users.push(newUser);
    appendAudit(
      db,
      actor,
      'CREATE_USER',
      'users',
      newUser.id,
      `Created user ${newUser.full_name} (${newUser.role})`
    );
    saveDb(db);
    return newUser;
  },

  async createDepartment(
    actorId: string,
    payload: { name: string; description: string }
  ): Promise<Department> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ department: Department }>('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.department;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['ceo']);
    if (!payload.name.trim()) throw new Error('Department name is required.');
    const dept: Department = {
      id: uid('dept'),
      name: payload.name.trim(),
      description: payload.description.trim(),
      head_user_id: null,
      created_at: nowIso(),
    };
    db.departments.push(dept);
    appendAudit(db, actor, 'CREATE_DEPARTMENT', 'departments', dept.id, `Created department ${dept.name}`);
    saveDb(db);
    return dept;
  },

  async createLine(
    actorId: string,
    payload: { name: string; department_id: string }
  ): Promise<ProductionLine> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ line: ProductionLine }>('/api/admin/lines', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.line;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['ceo']);
    if (!payload.name.trim()) throw new Error('Line name is required.');
    const line: ProductionLine = {
      id: uid('line'),
      name: payload.name.trim(),
      department_id: payload.department_id,
      supervisor_id: null,
      is_active: true,
    };
    db.lines.push(line);
    appendAudit(db, actor, 'CREATE_LINE', 'production_lines', line.id, `Created production line ${line.name}`);
    saveDb(db);
    return line;
  },

  async upsertProductSku(
    actorId: string,
    payload: {
      id?: string;
      sku_code: string;
      name: string;
      unit_name: string;
      default_daily_target: number;
      department_id: string;
    }
  ): Promise<ProductSku> {
    if (API_BASE_URL) {
      if (payload.id) {
        const res = await httpRequest<{ sku: ProductSku }>(`/api/admin/skus/${payload.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        return res.sku;
      }
      const res = await httpRequest<{ sku: ProductSku }>('/api/admin/skus', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.sku;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['ceo']);
    assertPositiveInt(payload.default_daily_target, 'Default daily target');
    if (!payload.sku_code.trim() || !payload.name.trim()) {
      throw new Error('SKU code and product name are required.');
    }

    if (payload.id) {
      const existing = db.products.find((p) => p.id === payload.id);
      if (!existing) throw new Error('SKU not found.');
      existing.sku_code = payload.sku_code.trim();
      existing.name = payload.name.trim();
      existing.unit_name = payload.unit_name.trim() || 'units';
      existing.default_daily_target = Math.round(payload.default_daily_target);
      existing.department_id = payload.department_id;
      appendAudit(db, actor, 'UPDATE_SKU', 'products_skus', existing.id, `Updated SKU ${existing.sku_code}`);
      saveDb(db);
      return existing;
    }

    const sku: ProductSku = {
      id: uid('sku'),
      sku_code: payload.sku_code.trim(),
      name: payload.name.trim(),
      unit_name: payload.unit_name.trim() || 'units',
      default_daily_target: Math.round(payload.default_daily_target),
      department_id: payload.department_id,
    };
    db.products.push(sku);
    appendAudit(db, actor, 'CREATE_SKU', 'products_skus', sku.id, `Created SKU ${sku.sku_code} (${sku.name})`);
    saveDb(db);
    return sku;
  },

  async addInventoryItem(
    actorId: string,
    payload: { name: string; type: InventoryType; current_qty: number; reorder_level: number; unit: string }
  ): Promise<InventoryItem> {
    if (API_BASE_URL) {
      const res = await httpRequest<{ item: InventoryItem }>('/api/inventory/items', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.item;
    }

    const db = loadDb();
    const actor = requireActor(db, actorId, ['inventory_manager', 'ceo']);
    assertNonNegativeNumber(payload.current_qty, 'Initial quantity');
    assertNonNegativeNumber(payload.reorder_level, 'Reorder level');
    if (!payload.name.trim()) throw new Error('Item name is required.');

    const item: InventoryItem = {
      id: uid('inv'),
      name: payload.name.trim(),
      type: payload.type,
      current_qty: Math.round(payload.current_qty),
      reorder_level: Math.round(payload.reorder_level),
      unit: payload.unit.trim() || 'pcs',
      updated_at: nowIso(),
    };
    db.inventory.push(item);
    appendAudit(db, actor, 'CREATE_INVENTORY_ITEM', 'inventory_items', item.id, `Added ${item.name} (${item.current_qty} ${item.unit})`);
    saveDb(db);
    return item;
  },
};
