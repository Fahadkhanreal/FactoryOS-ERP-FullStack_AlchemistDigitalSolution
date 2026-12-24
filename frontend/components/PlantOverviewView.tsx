'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Gauge,
  Plus,
  Printer,
  Users,
} from 'lucide-react';
import { DefectTrendChart, TargetVsActualChart } from './Charts';
import { Modal } from './Modal';
import { ErrorBanner } from './States';
import { SummaryCard } from './SummaryCard';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { downloadCsv, exportPrintPdf } from '@/lib/export';
import { useToast } from '@/lib/toast-context';

export function PlantOverviewView({ isCeo = false }: { isCeo?: boolean }) {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');
  const [deptFilter, setDeptFilter] = useState('all');
  const [lineFilter, setLineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');

  // CEO Create Order modal
  const [orderOpen, setOrderOpen] = useState(false);
  const [ordDeptId, setOrdDeptId] = useState('dept-asm');
  const [ordSkuId, setOrdSkuId] = useState('sku-1');
  const [ordLine, setOrdLine] = useState('Line A1');
  const [ordQty, setOrdQty] = useState('150');
  const [ordDue, setOrdDue] = useState('');

  const data = useMemo(() => {
    if (!db) return null;
    const cutoffDays = period === 'today' ? 0 : period === '7d' ? 6 : 29;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - cutoffDays);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const orders = db.orders.filter((o) => {
      if (o.due_date < cutoffStr) return false;
      if (deptFilter !== 'all' && o.department_id !== deptFilter) return false;
      if (lineFilter !== 'all' && o.line_name !== lineFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });

    const orderIds = new Set(orders.map((o) => o.id));
    const logs = db.workLogs.filter(
      (l) => orderIds.has(l.order_id) && l.approval_status !== 'rejected'
    );
    const qc = db.qcInspections.filter((q) => orderIds.has(q.order_id));

    const totalHours = logs.reduce((s, l) => s + l.hours_worked, 0);
    const totalUnits = logs.reduce((s, l) => s + l.units_submitted, 0);
    const totalTarget = orders.reduce((s, o) => s + o.target_qty, 0);
    const qcPassed = qc.reduce((s, q) => s + q.passed_qty, 0);
    const qcSub = qc.reduce((s, q) => s + q.submitted_qty, 0);
    const passRate = qcSub > 0 ? Math.round((qcPassed / qcSub) * 100) : 100;
    const defects = qc.reduce((s, q) => s + q.defect_qty, 0);
    const lowStock = db.inventory.filter((i) => i.current_qty <= i.reorder_level);

    // Department comparison
    const deptComparison = db.departments.map((d) => {
      const dOrders = orders.filter((o) => o.department_id === d.id);
      const dIds = new Set(dOrders.map((o) => o.id));
      const dLogs = logs.filter((l) => dIds.has(l.order_id));
      const dQc = qc.filter((q) => dIds.has(q.order_id));
      const target = dOrders.reduce((s, o) => s + o.target_qty, 0);
      const actual = dLogs.reduce((s, l) => s + l.units_submitted, 0);
      const hrs = dLogs.reduce((s, l) => s + l.hours_worked, 0);
      const passed = dQc.reduce((s, q) => s + q.passed_qty, 0);
      const sub = dQc.reduce((s, q) => s + q.submitted_qty, 0);
      const def = dQc.reduce((s, q) => s + q.defect_qty, 0);
      return {
        id: d.id,
        name: d.name,
        target,
        actual,
        efficiency: target > 0 ? Math.round((actual / target) * 100) : 0,
        hours: hrs,
        passRate: sub > 0 ? Math.round((passed / sub) * 100) : 100,
        defects: def,
      };
    });

    // 7-day charts
    const daysMap = new Map<string, { target: number; actual: number; defects: number; passed: number; total: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      daysMap.set(d.toISOString().slice(0, 10), { target: 0, actual: 0, defects: 0, passed: 0, total: 0 });
    }
    orders.forEach((o) => {
      const p = daysMap.get(o.due_date);
      if (p) p.target += o.target_qty;
    });
    logs.forEach((l) => {
      const p = daysMap.get(l.work_date);
      if (p) p.actual += l.units_submitted;
    });
    qc.forEach((q) => {
      const p = daysMap.get(q.inspected_at.slice(0, 10));
      if (p) {
        p.defects += q.defect_qty;
        p.passed += q.passed_qty;
        p.total += q.submitted_qty;
      }
    });

    const targetActualChart = Array.from(daysMap.entries()).map(([d, v]) => ({
      label: d.slice(5),
      target: v.target,
      actual: v.actual,
    }));
    const defectChart = Array.from(daysMap.entries()).map(([d, v]) => ({
      label: d.slice(5),
      defects: v.defects,
      passRate: v.total > 0 ? Math.round((v.passed / v.total) * 100) : 100,
    }));

    return {
      totalHours,
      totalUnits,
      totalTarget,
      passRate,
      defects,
      lowStock,
      deptComparison,
      targetActualChart,
      defectChart,
    };
  }, [db, period, deptFilter, lineFilter, statusFilter]);

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsv(
      `factoryos-report-${period}.csv`,
      ['Department', 'Target Units', 'Actual Units', 'Efficiency %', 'Hours Logged', 'QC Pass Rate %', 'Defects'],
      data.deptComparison.map((d) => [
        d.name,
        d.target,
        d.actual,
        d.efficiency,
        d.hours.toFixed(1),
        d.passRate,
        d.defects,
      ])
    );
    showToast('Production report CSV exported', 'success');
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    try {
      await api.createProductionOrder(user.id, {
        productId: ordSkuId,
        departmentId: ordDeptId,
        lineName: ordLine,
        targetQty: Number(ordQty),
        dueDate: ordDue,
      });
      await refreshDb();
      showToast('Production order created', 'success');
      setOrderOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order');
    }
  };

  if (!data || !db) return null;

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap gap-2">
          {isCeo && (
            <>
              <button
                type="button"
                onClick={() => setOrderOpen(true)}
                className="min-h-[42px] px-4 rounded-md bg-[#F2B705] hover:bg-[#d9a404] text-[#141B22] font-semibold text-sm inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Create Production Order
              </button>
              <Link
                href="/admin/users-setup"
                className="min-h-[42px] px-4 rounded-md bg-[#1F2D3A] text-white font-semibold text-sm inline-flex items-center gap-2"
              >
                <Users className="w-4 h-4" />
                Users & Setup
              </Link>
              <Link
                href="/admin/audit-logs"
                className="min-h-[42px] px-4 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold text-sm inline-flex items-center gap-2"
              >
                <FileText className="w-4 h-4" />
                Audit Logs
              </Link>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportPrintPdf}
            className="min-h-[40px] px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-md p-3 flex flex-wrap items-center gap-3 print:hidden">
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as 'today' | '7d' | '30d')}
          className="min-h-[40px] px-3 border border-slate-300 rounded-md text-sm bg-white"
        >
          <option value="today">Daily (Today)</option>
          <option value="7d">Weekly (Last 7 days)</option>
          <option value="30d">Monthly (Last 30 days)</option>
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="min-h-[40px] px-3 border border-slate-300 rounded-md text-sm bg-white"
        >
          <option value="all">All departments</option>
          {db.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={lineFilter}
          onChange={(e) => setLineFilter(e.target.value)}
          className="min-h-[40px] px-3 border border-slate-300 rounded-md text-sm bg-white"
        >
          <option value="all">All lines</option>
          {db.lines.map((l) => (
            <option key={l.id} value={l.name}>
              {l.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[40px] px-3 border border-slate-300 rounded-md text-sm bg-white"
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="assigned">Assigned</option>
          <option value="submitted">Submitted</option>
          <option value="supervisor_approved">Supervisor Approved</option>
          <option value="in_stock">In Stock</option>
          <option value="rework">Rework</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <SummaryCard
          label="Total Hours Logged"
          value={`${data.totalHours.toFixed(1)}h`}
          accent="neutral"
          icon={<Clock className="w-4 h-4" />}
        />
        <SummaryCard
          label="Units Produced"
          value={`${data.totalUnits} / ${data.totalTarget}`}
          subtext="Actual vs target"
          accent="blue"
          icon={<Gauge className="w-4 h-4" />}
        />
        <SummaryCard
          label="QC Pass Rate"
          value={`${data.passRate}%`}
          accent="green"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <SummaryCard label="Total Scrap / Defects" value={data.defects} accent="red" />
        <SummaryCard
          label="Material Shortages"
          value={data.lowStock.length}
          subtext={data.lowStock.map((i) => i.name).slice(0, 2).join(', ') || 'All healthy'}
          accent={data.lowStock.length > 0 ? 'amber' : 'green'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TargetVsActualChart data={data.targetActualChart} title="Factory Target vs. Actual Output" />
        <DefectTrendChart data={data.defectChart} title="Factory Defect Trend" />
      </div>

      {/* Department Comparison Table */}
      <section className="space-y-3">
        <h2 className="font-heading text-lg font-bold text-slate-900">
          Department Performance & Bottleneck Comparison
        </h2>
        <div className="hidden md:block bg-white border border-slate-200 rounded-md overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Department</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Actual</th>
                <th className="px-4 py-3 font-semibold">Efficiency</th>
                <th className="px-4 py-3 font-semibold">Hours</th>
                <th className="px-4 py-3 font-semibold">QC Pass Rate</th>
                <th className="px-4 py-3 font-semibold">Defects</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.deptComparison.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{d.name}</td>
                  <td className="px-4 py-3 tabular-nums">{d.target}</td>
                  <td className="px-4 py-3 tabular-nums text-[#2A78D6] font-semibold">{d.actual}</td>
                  <td className="px-4 py-3 tabular-nums">{d.efficiency}%</td>
                  <td className="px-4 py-3 tabular-nums">{d.hours.toFixed(1)}h</td>
                  <td className="px-4 py-3 tabular-nums">{d.passRate}%</td>
                  <td className="px-4 py-3 tabular-nums text-[#E34948] font-medium">{d.defects}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3">
          {data.deptComparison.map((d) => (
            <div key={d.id} className="bg-white border border-slate-200 rounded-md p-4 space-y-1.5 text-sm">
              <div className="font-semibold text-slate-900">{d.name}</div>
              <div className="text-xs text-slate-600">
                Output: {d.actual}/{d.target} ({d.efficiency}%) · Hours: {d.hours.toFixed(1)}h
              </div>
              <div className="text-xs text-slate-600">
                QC Pass: {d.passRate}% · Defects: <span className="text-[#E34948]">{d.defects}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CEO Create Order Modal */}
      {isCeo && (
        <Modal
          open={orderOpen}
          onClose={() => setOrderOpen(false)}
          title="Create Production Order (CEO)"
        >
          <form onSubmit={handleCreateOrder} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
              <select
                value={ordDeptId}
                onChange={(e) => {
                  const id = e.target.value;
                  setOrdDeptId(id);
                  const firstLine = db.lines.find((l) => l.department_id === id);
                  const firstSku = db.products.find((p) => p.department_id === id);
                  if (firstLine) setOrdLine(firstLine.name);
                  if (firstSku) setOrdSkuId(firstSku.id);
                }}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-md bg-white"
              >
                {db.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Product SKU</label>
              <select
                value={ordSkuId}
                onChange={(e) => setOrdSkuId(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-md bg-white"
              >
                {db.products.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sku_code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Line</label>
              <select
                value={ordLine}
                onChange={(e) => setOrdLine(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-md bg-white"
              >
                {db.lines.map((l) => (
                  <option key={l.id} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Target Qty</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={ordQty}
                  onChange={(e) => setOrdQty(e.target.value)}
                  className="w-full min-h-[42px] px-3 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  required
                  value={ordDue}
                  onChange={(e) => setOrdDue(e.target.value)}
                  className="w-full min-h-[42px] px-3 border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOrderOpen(false)}
                className="min-h-[42px] px-4 rounded-md border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-md bg-[#F2B705] text-[#141B22] font-semibold text-sm"
              >
                Create Order
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
