'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2 } from 'lucide-react';
import { BatchProgressStrip } from './BatchProgressStrip';
import { Modal } from './Modal';
import { OrderStatusBadge } from './States';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { downloadCsv, exportPrintPdf } from '@/lib/export';
import { useToast } from '@/lib/toast-context';
import { LineEscalation, User } from '@/lib/types';

export function Operations({
  deptId,
  canCreate = false,
  showAdminLinks = false,
}: {
  deptId?: string | null;
  canCreate?: boolean;
  showAdminLinks?: boolean;
}) {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');
  const [selectedDept, setSelectedDept] = useState(deptId ?? 'all');
  const [lineFilter, setLineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [batchSearch, setBatchSearch] = useState('');

  // New production order popup
  const [orderOpen, setOrderOpen] = useState(false);
  const [ordSkuId, setOrdSkuId] = useState('');
  const [ordQty, setOrdQty] = useState('120');
  const [ordDue, setOrdDue] = useState('');

  // Resolve escalation modal
  const [resolveEsc, setResolveEsc] = useState<LineEscalation | null>(null);
  const [resNote, setResNote] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const effectiveDeptId = deptId ?? (selectedDept === 'all' ? null : selectedDept);

  const data = useMemo(() => {
    if (!db) return null;

    const cutoffDays = period === 'today' ? 0 : period === '7d' ? 6 : 29;
    let cutoffStr = '';
    if (today) {
      const c = new Date();
      c.setDate(c.getDate() - cutoffDays);
      cutoffStr = c.toISOString().slice(0, 10);
    }

    const visibleDepts = effectiveDeptId
      ? db.departments.filter((d) => d.id === effectiveDeptId)
      : db.departments;
    const visibleLines = effectiveDeptId
      ? db.lines.filter((l) => l.department_id === effectiveDeptId)
      : db.lines;
    const visibleLineNames = new Set(visibleLines.map((l) => l.name));

    const baseOrders = db.orders.filter((o) => {
      if (effectiveDeptId && o.department_id !== effectiveDeptId) return false;
      if (cutoffStr && o.due_date < cutoffStr) return false;
      if (lineFilter !== 'all' && o.line_name !== lineFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });

    const q = batchSearch.trim().toLowerCase();
    const searchedOrders = [...baseOrders]
      .filter((o) => (q ? o.batch_code.toLowerCase().includes(q) : true))
      .sort((a, b) => b.due_date.localeCompare(a.due_date));

    const baseOrderIds = new Set(baseOrders.map((o) => o.id));
    const logs = db.workLogs.filter(
      (l) => baseOrderIds.has(l.order_id) && l.approval_status !== 'rejected'
    );
    const qc = db.qcInspections.filter((q) => baseOrderIds.has(q.order_id));

    const totalTarget = baseOrders.reduce((s, o) => s + o.target_qty, 0);
    const totalActual = logs.reduce((s, l) => s + l.units_submitted, 0);
    const efficiency = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 100) : 0;
    const totalHours = Number(logs.reduce((s, l) => s + l.hours_worked, 0).toFixed(1));
    const passed = qc.reduce((s, q) => s + q.passed_qty, 0);
    const defects = qc.reduce((s, q) => s + q.defect_qty, 0);
    const passRate = passed + defects > 0 ? Math.round((passed / (passed + defects)) * 100) : 100;

    const escalations = db.escalations.filter((e) =>
      effectiveDeptId ? e.department_id === effectiveDeptId : true
    );
    const openEscalationsCount = escalations.filter((e) => e.status === 'open').length;

    // 7-day charts
    const chartPoints: { label: string; target: number; actual: number; defects: number }[] = [];
    if (today) {
      const scopeOrders = db.orders.filter((o) =>
        effectiveDeptId ? o.department_id === effectiveDeptId : true
      );
      const scopeOrderIds = new Set(scopeOrders.map((o) => o.id));
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const t = scopeOrders
          .filter((o) => o.due_date === key)
          .reduce((s, o) => s + o.target_qty, 0);
        const a = db.workLogs
          .filter(
            (l) =>
              scopeOrderIds.has(l.order_id) &&
              l.work_date === key &&
              l.approval_status !== 'rejected'
          )
          .reduce((s, l) => s + l.units_submitted, 0);
        const def = db.qcInspections
          .filter((q) => scopeOrderIds.has(q.order_id) && q.inspected_at.slice(0, 10) === key)
          .reduce((s, q) => s + q.defect_qty, 0);
        chartPoints.push({ label: key.slice(5), target: t, actual: a, defects: def });
      }
    }

    // Department report rows
    const reportRows = visibleDepts.map((d) => {
      const dOrders = baseOrders.filter((o) => o.department_id === d.id);
      const dIds = new Set(dOrders.map((o) => o.id));
      const dLogs = logs.filter((l) => dIds.has(l.order_id));
      const dQc = qc.filter((q) => dIds.has(q.order_id));
      const target = dOrders.reduce((s, o) => s + o.target_qty, 0);
      const actual = dLogs.reduce((s, l) => s + l.units_submitted, 0);
      const eff = target > 0 ? Math.round((actual / target) * 100) : 0;
      const hrs = Number(dLogs.reduce((s, l) => s + l.hours_worked, 0).toFixed(1));
      const p = dQc.reduce((s, q) => s + q.passed_qty, 0);
      const def = dQc.reduce((s, q) => s + q.defect_qty, 0);
      const qcPass = p + def > 0 ? Math.round((p / (p + def)) * 100) : 100;
      return {
        id: d.id,
        name: d.name,
        target,
        actual,
        efficiency: eff,
        qcPass,
        defects: def,
        hours: hrs,
      };
    });

    // Lines, supervisors & attendance
    const lineSummary = visibleLines.map((l) => {
      const sup = db.users.find((u) => u.id === l.supervisor_id);
      const lineWorkers = db.users.filter(
        (u) => u.role === 'worker' && u.line_name === l.name && u.is_active
      );
      const presentCount = lineWorkers.filter(
        (w) =>
          db.activeClocks.some((c) => c.worker_id === w.id) ||
          (today && db.workLogs.some((log) => log.worker_id === w.id && log.work_date === today))
      ).length;
      return {
        id: l.id,
        name: l.name,
        supervisor: sup?.full_name ?? 'Unassigned',
        presentCount,
        totalWorkers: lineWorkers.length,
      };
    });

    // Material usage (stock movements out to these lines/batches)
    const materialUsage = db.stockMovements.filter((m) => {
      if (m.movement_type !== 'out') return false;
      if (!effectiveDeptId) return true;
      if (visibleLineNames.has(m.reference_batch)) return true;
      const matchingOrder = db.orders.find(
        (o) => o.batch_code === m.reference_batch && o.department_id === effectiveDeptId
      );
      return Boolean(matchingOrder);
    });

    // Workers & shifts
    const workers = db.users.filter(
      (u) =>
        u.role === 'worker' &&
        u.is_active &&
        (!effectiveDeptId || u.department_id === effectiveDeptId)
    );

    const availableSkus = effectiveDeptId
      ? db.products.filter((p) => p.department_id === effectiveDeptId)
      : db.products;

    return {
      visibleLines,
      searchedOrders,
      totalTarget,
      totalActual,
      efficiency,
      totalHours,
      passRate,
      defects,
      openEscalationsCount,
      chartPoints,
      reportRows,
      lineSummary,
      escalations,
      materialUsage,
      workers,
      availableSkus,
    };
  }, [db, today, period, effectiveDeptId, lineFilter, statusFilter, batchSearch]);

  const openNewOrderModal = () => {
    const firstSku = data?.availableSkus[0];
    setOrdSkuId(firstSku?.id ?? '');
    setOrdQty(String(firstSku?.default_daily_target ?? 120));
    setOrdDue(today || new Date().toISOString().slice(0, 10));
    setOrderOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !db || busyAction) return;
    const qty = Number(ordQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      showToast('Target must be a whole number above 0.', 'error');
      return;
    }
    if (today && ordDue < today) {
      showToast("Due date can't be in the past.", 'error');
      return;
    }
    const sku = db.products.find((p) => p.id === ordSkuId);
    const targetDeptId = effectiveDeptId ?? sku?.department_id ?? 'dept-asm';
    const targetLine =
      db.lines.find((l) => l.department_id === targetDeptId)?.name ?? 'Line A';

    setBusyAction('create-order');
    try {
      await api.createProductionOrder(user.id, {
        productId: ordSkuId,
        departmentId: targetDeptId,
        lineName: targetLine,
        targetQty: qty,
        dueDate: ordDue,
      });
      await refreshDb();
      setOrderOpen(false);
      showToast('Order created', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create order', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveEscalation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !resolveEsc || busyAction) return;
    setBusyAction('resolve-esc');
    try {
      await api.resolveEscalation(user.id, {
        escalationId: resolveEsc.id,
        resolutionNote: resNote || 'Resolved by operations',
      });
      await refreshDb();
      setResolveEsc(null);
      setResNote('');
      showToast('Escalation resolved', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to resolve escalation', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShiftChange = async (workerId: string, shift: User['shift']) => {
    if (!user) return;
    try {
      await api.updateWorkerShift(user.id, { workerId, shift });
      await refreshDb();
      showToast('Shift updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Shift update failed', 'error');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const dateTag = today || new Date().toISOString().slice(0, 10);
    downloadCsv(
      `production-report-${dateTag}.csv`,
      ['Department', 'Target', 'Actual', 'Efficiency %', 'QC pass %', 'Defects', 'Hours'],
      data.reportRows.map((r) => [
        r.name,
        r.target,
        r.actual,
        r.efficiency,
        r.qcPass,
        r.defects,
        r.hours,
      ])
    );
    showToast('CSV exported', 'success');
  };

  if (!data || !db) return null;

  return (
    <div className="space-y-[16px]">
      {/* CEO Admin Links Bar */}
      {showAdminLinks && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link
            href="/admin/users-setup"
            className="min-h-[40px] px-4 rounded-[6px] bg-[#1F2D3A] text-white text-[14px] font-semibold inline-flex items-center"
          >
            Users & factory setup
          </Link>
          <Link
            href="/admin/audit-logs"
            className="min-h-[40px] px-4 rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold inline-flex items-center hover:bg-[#EEF0F2]"
          >
            Audit logs
          </Link>
        </div>
      )}

      {/* 1. Filters */}
      <section className="bg-white border border-[#D5DAE0] rounded-[8px] p-3 flex flex-wrap items-center gap-2 print:hidden">
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as 'today' | '7d' | '30d')}
          aria-label="Filter by period"
          className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
        >
          <option value="today">Daily (today)</option>
          <option value="7d">Weekly (7 days)</option>
          <option value="30d">Monthly (30 days)</option>
        </select>

        {!deptId && (
          <select
            value={selectedDept}
            onChange={(e) => {
              setSelectedDept(e.target.value);
              setLineFilter('all');
            }}
            aria-label="Filter by department"
            className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
          >
            <option value="all">All departments</option>
            {db.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={lineFilter}
          onChange={(e) => setLineFilter(e.target.value)}
          aria-label="Filter by line"
          className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
        >
          <option value="all">All lines</option>
          {data.visibleLines.map((l) => (
            <option key={l.id} value={l.name}>
              {l.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by order status"
          className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
        >
          <option value="all">All order statuses</option>
          <option value="open">Open</option>
          <option value="assigned">Assigned</option>
          <option value="submitted">Submitted</option>
          <option value="supervisor_approved">Approved</option>
          <option value="rework">Rework</option>
          <option value="qc_passed">QC passed</option>
          <option value="in_stock">In stock</option>
          <option value="rejected">Rejected</option>
        </select>
      </section>

      {/* 2. Stat cells */}
      <section
        aria-label="Operations summary"
        className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y lg:divide-y-0 divide-x divide-[#D5DAE0]"
      >
        <div className="p-4">
          <div className="text-[14px] text-[#5B6875]">Units produced</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.totalActual}
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Target {data.totalTarget}</div>
        </div>
        <div className="p-4">
          <div className="text-[14px] text-[#5B6875]">Efficiency</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.efficiency}%
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Actual / target</div>
        </div>
        <div className="p-4">
          <div className="text-[14px] text-[#5B6875]">Hours logged</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.totalHours}
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Approved & pending</div>
        </div>
        <div className="p-4">
          <div className="text-[14px] text-[#5B6875]">QC pass rate</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.passRate}%
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Quality gate</div>
        </div>
        <div className="p-4">
          <div className="text-[14px] text-[#5B6875]">Defects</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.defects}
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Scrap / rework</div>
        </div>
        <div
          className={`p-4 ${
            data.openEscalationsCount > 0 ? 'border-t-4 border-t-[#F2B705]' : ''
          }`}
        >
          <div className="text-[14px] text-[#5B6875]">Open escalations</div>
          <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
            {data.openEscalationsCount}
          </div>
          <div className="text-[12px] text-[#5B6875] mt-1">Line issues</div>
        </div>
      </section>

      {/* 3. Two charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              {deptId ? 'Department target and output' : 'Factory target and output'}
            </h2>
          </div>
          <div className="p-4 h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.chartPoints}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#D5DAE0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#5B6875' }} />
                <YAxis tick={{ fontSize: 12, fill: '#5B6875' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #D5DAE0',
                    borderRadius: '6px',
                    fontSize: '13px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '13px' }} />
                <Bar
                  dataKey="target"
                  name="Target"
                  fill="#8D97A3"
                  barSize={28}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="actual"
                  name="Actual"
                  fill="#2A78D6"
                  barSize={28}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              Defect trend
            </h2>
          </div>
          <div className="p-4 h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.chartPoints}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#D5DAE0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#5B6875' }} />
                <YAxis tick={{ fontSize: 12, fill: '#5B6875' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #D5DAE0',
                    borderRadius: '6px',
                    fontSize: '13px',
                  }}
                />
                <Bar
                  dataKey="defects"
                  name="Defects"
                  fill="#E34948"
                  barSize={28}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 4. Panel "Department report" */}
      <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
        <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
            Department report
          </h2>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] px-3.5 rounded-[6px] border border-[#D5DAE0] bg-white hover:bg-[#EEF0F2] text-[#17212B] text-[14px] font-semibold"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportPrintPdf}
              className="min-h-[40px] px-3.5 rounded-[6px] border border-[#D5DAE0] bg-white hover:bg-[#EEF0F2] text-[#17212B] text-[14px] font-semibold"
            >
              Save as PDF
            </button>
          </div>
        </div>
        <div className="p-4">
          <div className="hidden md:block">
            <table className="w-full text-[14px] text-left">
              <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Department</th>
                  <th className="py-2.5 px-3 font-medium">Target</th>
                  <th className="py-2.5 px-3 font-medium">Actual</th>
                  <th className="py-2.5 px-3 font-medium">Efficiency</th>
                  <th className="py-2.5 px-3 font-medium">QC pass</th>
                  <th className="py-2.5 pl-3 font-medium">Defects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5DAE0]">
                {data.reportRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-3 font-medium text-[#17212B]">{r.name}</td>
                    <td className="py-3 px-3 tabular-nums">{r.target}</td>
                    <td className="py-3 px-3 tabular-nums">{r.actual}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${
                          r.efficiency < 90
                            ? 'bg-[#FFF0C2] text-[#6B4A00]'
                            : 'bg-[#E3F4E3] text-[#17621A]'
                        }`}
                      >
                        {r.efficiency}%
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums">{r.qcPass}%</td>
                    <td className="py-3 pl-3 tabular-nums text-[#9B1C1C] font-medium">
                      {r.defects}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {data.reportRows.map((r) => (
              <div
                key={r.id}
                className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
              >
                <div className="flex justify-between">
                  <span className="text-[#5B6875]">Department</span>
                  <span className="font-medium">{r.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5B6875]">Target / Actual</span>
                  <span className="font-medium tabular-nums">
                    {r.target} / {r.actual}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#5B6875]">Efficiency</span>
                  <span
                    className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${
                      r.efficiency < 90
                        ? 'bg-[#FFF0C2] text-[#6B4A00]'
                        : 'bg-[#E3F4E3] text-[#17621A]'
                    }`}
                  >
                    {r.efficiency}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5B6875]">QC pass / Defects</span>
                  <span className="font-medium tabular-nums">
                    {r.qcPass}% / {r.defects}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Panel "Production orders" */}
      <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
        <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
            Production orders
          </h2>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <input
              type="text"
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
              placeholder="Search batch code"
              className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
            />
            {canCreate && (
              <button
                type="button"
                onClick={openNewOrderModal}
                className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
              >
                New order
              </button>
            )}
          </div>
        </div>
        <div className="p-4">
          {data.searchedOrders.length === 0 ? (
            <p className="text-[14px] text-[#5B6875]">No orders match these filters.</p>
          ) : (
            <>
              <div className="hidden md:block max-h-[448px] overflow-y-auto">
                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2.5 pr-3 font-medium">Batch</th>
                      <th className="py-2.5 px-3 font-medium">Product</th>
                      <th className="py-2.5 px-3 font-medium">Target</th>
                      <th className="py-2.5 px-3 font-medium">Due</th>
                      <th className="py-2.5 px-3 font-medium">Worker</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 pl-3 font-medium">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {data.searchedOrders.map((o) => {
                      const sku = db.products.find((p) => p.id === o.product_id);
                      const worker = db.users.find((u) => u.id === o.assigned_to);
                      return (
                        <tr key={o.id}>
                          <td className="py-3 pr-3 font-medium text-[#17212B]">{o.batch_code}</td>
                          <td className="py-3 px-3">
                            {sku ? `${sku.sku_code} ${sku.name}` : o.product_id}
                          </td>
                          <td className="py-3 px-3 tabular-nums">{o.target_qty}</td>
                          <td className="py-3 px-3 tabular-nums text-[#5B6875]">{o.due_date}</td>
                          <td className="py-3 px-3">{worker?.full_name ?? 'Unassigned'}</td>
                          <td className="py-3 px-3">
                            <OrderStatusBadge status={o.status} />
                          </td>
                          <td className="py-3 pl-3">
                            <BatchProgressStrip status={o.status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {data.searchedOrders.map((o) => {
                  const sku = db.products.find((p) => p.id === o.product_id);
                  const worker = db.users.find((u) => u.id === o.assigned_to);
                  return (
                    <div
                      key={o.id}
                      className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                    >
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Batch</span>
                        <span className="font-medium">{o.batch_code}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Product</span>
                        <span className="font-medium">{sku?.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Target / Due</span>
                        <span className="font-medium tabular-nums">
                          {o.target_qty} · {o.due_date}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Worker</span>
                        <span className="font-medium">{worker?.full_name ?? 'Unassigned'}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#5B6875]">Status</span>
                        <OrderStatusBadge status={o.status} />
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#5B6875]">Progress</span>
                        <BatchProgressStrip status={o.status} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 6. Two-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
        {/* Lines, supervisors and attendance */}
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              Lines, supervisors and attendance
            </h2>
          </div>
          <div className="p-4">
            <table className="w-full text-[14px] text-left">
              <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Line</th>
                  <th className="py-2 px-3 font-medium">Supervisor</th>
                  <th className="py-2 pl-3 font-medium text-right">Present today</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5DAE0]">
                {data.lineSummary.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 font-medium text-[#17212B]">{l.name}</td>
                    <td className="py-2.5 px-3 text-[#5B6875]">{l.supervisor}</td>
                    <td className="py-2.5 pl-3 text-right tabular-nums">
                      {l.presentCount} of {l.totalWorkers}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Line escalations */}
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              Line escalations
            </h2>
          </div>
          <div className="p-4">
            {data.escalations.length === 0 ? (
              <p className="text-[14px] text-[#5B6875]">
                No escalations. Supervisors can flag line issues.
              </p>
            ) : (
              <table className="w-full text-[14px] text-left">
                <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Line</th>
                    <th className="py-2 px-3 font-medium">Type</th>
                    <th className="py-2 px-3 font-medium">Note</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5DAE0]">
                  {data.escalations.map((esc) => (
                    <tr key={esc.id}>
                      <td className="py-2.5 pr-3 font-medium">{esc.line_name}</td>
                      <td className="py-2.5 px-3 capitalize">{esc.type.replace('_', ' ')}</td>
                      <td className="py-2.5 px-3 text-[#5B6875]">{esc.description}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold capitalize ${
                            esc.status === 'resolved'
                              ? 'bg-[#E3F4E3] text-[#17621A]'
                              : 'bg-[#FFF0C2] text-[#6B4A00]'
                          }`}
                        >
                          {esc.status}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        {esc.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => {
                              setResolveEsc(esc);
                              setResNote('');
                            }}
                            className="min-h-[36px] px-3 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[13px] font-semibold"
                          >
                            Resolve
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Material usage */}
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              Material usage
            </h2>
          </div>
          <div className="p-4">
            {data.materialUsage.length === 0 ? (
              <p className="text-[14px] text-[#5B6875]">
                No material issued to these lines yet.
              </p>
            ) : (
              <table className="w-full text-[14px] text-left">
                <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Material</th>
                    <th className="py-2 px-3 font-medium">Qty</th>
                    <th className="py-2 px-3 font-medium">Line</th>
                    <th className="py-2 pl-3 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5DAE0]">
                  {data.materialUsage.slice(0, 8).map((m) => {
                    const item = db.inventory.find((i) => i.id === m.item_id);
                    return (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-3 font-medium">{item?.name ?? m.item_id}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {m.quantity} {item?.unit}
                        </td>
                        <td className="py-2.5 px-3 text-[#5B6875]">{m.reference_batch}</td>
                        <td className="py-2.5 pl-3 text-right tabular-nums text-[#5B6875]">
                          {m.created_at.slice(0, 10)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Workers and shifts */}
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0]">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              Workers and shifts
            </h2>
          </div>
          <div className="p-4">
            <table className="w-full text-[14px] text-left">
              <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 px-3 font-medium">Line</th>
                  <th className="py-2 pl-3 font-medium text-right">Shift</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5DAE0]">
                {data.workers.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 pr-3 font-medium text-[#17212B]">{w.full_name}</td>
                    <td className="py-2.5 px-3 text-[#5B6875]">{w.line_name}</td>
                    <td className="py-2.5 pl-3 text-right">
                      <select
                        value={w.shift}
                        onChange={(e) => handleShiftChange(w.id, e.target.value as User['shift'])}
                        aria-label={`Shift for ${w.full_name}`}
                        className="min-h-[36px] px-2 border border-[#D5DAE0] rounded-[6px] text-[13px] bg-white"
                      >
                        <option value="Morning (06:00-14:00)">Morning</option>
                        <option value="Afternoon (14:00-22:00)">Evening</option>
                        <option value="Night (22:00-06:00)">Night</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Popup: New production order */}
      <Modal
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        title="New production order"
      >
        <form onSubmit={handleCreateOrder} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Product</label>
            <select
              value={ordSkuId}
              onChange={(e) => setOrdSkuId(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
            >
              {data.availableSkus.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sku_code}, {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Target quantity
            </label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={ordQty}
              onChange={(e) => setOrdQty(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Due date</label>
            <input
              type="date"
              min={today || undefined}
              required
              value={ordDue}
              onChange={(e) => setOrdDue(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOrderOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'create-order'}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {busyAction === 'create-order' && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === 'create-order' ? 'Creating...' : 'Create order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Resolve escalation popup */}
      <Modal
        open={Boolean(resolveEsc)}
        onClose={() => setResolveEsc(null)}
        title="Resolve escalation"
      >
        <form onSubmit={handleResolveEscalation} className="space-y-3">
          <textarea
            rows={3}
            required
            value={resNote}
            onChange={(e) => setResNote(e.target.value)}
            placeholder="Resolution note..."
            className="w-full p-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
          />
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResolveEsc(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'resolve-esc'}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {busyAction === 'resolve-esc' && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === 'resolve-esc' ? 'Resolving...' : 'Resolve'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
