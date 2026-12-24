'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BatchProgressStrip } from '@/components/BatchProgressStrip';
import { Modal } from '@/components/Modal';
import { OrderStatusBadge } from '@/components/States';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ProductionOrder, WorkAndOutputLog } from '@/lib/types';

function formatHm(iso: string | null): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function WorkerDashboardPage() {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  const [breakMinutes, setBreakMinutes] = useState('30');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [showChartTable, setShowChartTable] = useState(false);

  // Submit popup state
  const [selectedOrder, setSelectedOrder] = useState<ProductionOrder | null>(null);
  const [unitsInput, setUnitsInput] = useState('');
  const [modalBreakInput, setModalBreakInput] = useState('30');
  const [notesInput, setNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [clockBusy, setClockBusy] = useState<'in' | 'out' | null>(null);

  const data = useMemo(() => {
    if (!db || !user) return null;

    const myOrders = db.orders.filter((o) => o.assigned_to === user.id);
    const myLogs = [...db.workLogs]
      .filter((l) => l.worker_id === user.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const activeClock = db.activeClocks.find((c) => c.worker_id === user.id) ?? null;
    const todayLogs = today ? myLogs.filter((l) => l.work_date === today) : [];
    const hoursToday = Number(todayLogs.reduce((s, l) => s + l.hours_worked, 0).toFixed(2));
    const unitsToday = todayLogs.reduce((s, l) => s + l.units_submitted, 0);

    const activeTasks = myOrders.filter(
      (o) => o.status === 'assigned' || o.status === 'rework'
    );

    const hasReworkOrRejected =
      myOrders.some((o) => o.status === 'rework') ||
      todayLogs.some((l) => l.approval_status === 'rejected');

    const hasSubmittedUnitsToday = todayLogs.some((l) => l.units_submitted > 0);
    const shiftDone = !activeClock && hasSubmittedUnitsToday && !hasReworkOrRejected;
    const todayState: 'Not started' | 'Clocked in' | 'Clocked out' = activeClock
      ? 'Clocked in'
      : todayLogs.length > 0
        ? 'Clocked out'
        : 'Not started';

    // Visible tasks in "My tasks" (active + today's orders)
    const visibleTasks = myOrders.filter(
      (o) => o.due_date === today || o.status === 'assigned' || o.status === 'rework' || o.status === 'submitted'
    );

    // 7-day chart (oldest first)
    const chartPoints: { label: string; date: string; target: number; actual: number }[] = [];
    if (today) {
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const target = myOrders
          .filter((o) => o.due_date === key)
          .reduce((s, o) => s + o.target_qty, 0);
        const actual = myLogs
          .filter((l) => l.work_date === key && l.approval_status !== 'rejected')
          .reduce((s, l) => s + l.units_submitted, 0);
        chartPoints.push({
          date: key,
          label: key.slice(5),
          target,
          actual,
        });
      }
    }

    // Filtered logs
    const filteredLogs = myLogs.filter((l) => {
      if (dateFilter && l.work_date !== dateFilter) return false;
      if (statusFilter !== 'all' && l.approval_status !== statusFilter) return false;
      return true;
    });

    return {
      activeClock,
      shiftDone,
      todayState,
      hoursToday,
      unitsToday,
      activeTasksCount: activeTasks.length,
      visibleTasks,
      chartPoints,
      filteredLogs,
    };
  }, [db, user, today, dateFilter, statusFilter]);

  const getLogStatusMeta = (log: WorkAndOutputLog): { text: string; cls: string } => {
    const order = db?.orders.find((o) => o.id === log.order_id);
    if (log.approval_status === 'rejected') {
      return { text: 'Rejected', cls: 'bg-[#FDE4E4] text-[#9B1C1C]' };
    }
    if (log.approval_status === 'pending') {
      return { text: 'Pending supervisor review', cls: 'bg-[#FFF0C2] text-[#6B4A00]' };
    }
    if (order?.status === 'rework') {
      return { text: 'Hold for rework', cls: 'bg-[#FFF0C2] text-[#6B4A00]' };
    }
    if (order?.status === 'qc_passed' || order?.status === 'in_stock') {
      return { text: 'QC passed', cls: 'bg-[#E3F4E3] text-[#17621A]' };
    }
    return { text: 'Approved', cls: 'bg-[#E3F4E3] text-[#17621A]' };
  };

  const handleClockIn = async () => {
    if (!user || clockBusy) return;
    setClockBusy('in');
    try {
      await api.clockIn(user.id);
      await refreshDb();
      showToast('Clocked in', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clock in', 'error');
    } finally {
      setClockBusy(null);
    }
  };

  const handleClockOut = async () => {
    if (!user || clockBusy) return;
    const brk = Number(breakMinutes);
    if (!Number.isFinite(brk) || brk < 0 || brk > 240) {
      showToast('Break must be between 0 and 240 minutes.', 'error');
      return;
    }
    setClockBusy('out');
    try {
      await api.clockOut(user.id, brk);
      await refreshDb();
      showToast('Clocked out, sent for review', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clock out', 'error');
    } finally {
      setClockBusy(null);
    }
  };

  const openSubmitPopup = (order: ProductionOrder) => {
    if (!data?.activeClock) {
      showToast('Clock in before you submit output.', 'error');
      return;
    }
    setSelectedOrder(order);
    setUnitsInput('');
    setModalBreakInput(breakMinutes || '30');
    setNotesInput('');
  };

  const handleSubmitOutput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedOrder) return;
    if (!data?.activeClock) {
      showToast('Clock in before you submit output.', 'error');
      return;
    }
    const units = Number(unitsInput);
    if (unitsInput.trim() === '' || !Number.isInteger(units) || units < 0) {
      showToast('Units must be a whole number, 0 or more.', 'error');
      return;
    }
    const brk = Number(modalBreakInput);
    if (modalBreakInput.trim() === '' || !Number.isFinite(brk) || brk < 0 || brk > 240) {
      showToast('Break must be between 0 and 240 minutes.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await api.submitWorkOutput(user.id, {
        orderId: selectedOrder.id,
        unitsSubmitted: units,
        breakMinutes: brk,
        notes: notesInput,
        markDone: true,
      });
      await refreshDb();
      setSelectedOrder(null);
      showToast('Submitted for supervisor review', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Submission failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedSku = selectedOrder
    ? db?.products.find((p) => p.id === selectedOrder.product_id)
    : null;

  return (
    <AppShell title="My shift" allowedRoles={['worker']}>
      {data && db && (
        <div className="space-y-[16px]">
          {/* 1. Four stat cells in one bordered box */}
          <section
            aria-label="Shift summary"
            className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#D5DAE0]"
          >
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1">
                {data.todayState}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Morning shift</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Hours today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.hoursToday}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Net worked</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Units today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.unitsToday}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Submitted output</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Active tasks</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.activeTasksCount}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Assigned or rework</div>
            </div>
          </section>

          {/* 2. Panel "Shift clock" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0]">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">Shift clock</h2>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {data.activeClock ? (
                  <>
                    <p className="text-[14px] text-[#17212B]">
                      Clocked in at <strong>{formatHm(data.activeClock.clock_in)}</strong>.
                    </p>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <label className="flex items-center gap-2 text-[14px] text-[#17212B]">
                        <span className="text-[#5B6875]">Break (minutes)</span>
                        <input
                          type="number"
                          min={0}
                          max={240}
                          value={breakMinutes}
                          onChange={(e) => setBreakMinutes(e.target.value)}
                          className="w-24 min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] text-[#17212B]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={clockBusy === 'out'}
                        onClick={handleClockOut}
                        className="min-h-[40px] px-4 rounded-[6px] bg-white border border-[#E3B3B3] text-[#A52020] text-[14px] font-semibold hover:bg-[#FDE4E4]/40 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {clockBusy === 'out' && <Loader2 className="w-4 h-4 animate-spin" />}
                        {clockBusy === 'out' ? 'Clocking out...' : 'Clock out'}
                      </button>
                    </div>
                  </>
                ) : data.shiftDone ? (
                  <>
                    <p className="text-[14px] text-[#17212B]">Today&apos;s shift is logged.</p>
                    <button
                      type="button"
                      disabled
                      className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] text-[#17212B] text-[14px] font-semibold opacity-50 cursor-not-allowed"
                    >
                      Clock in
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-[14px] text-[#17212B]">You haven&apos;t clocked in yet.</p>
                    <button
                      type="button"
                      disabled={clockBusy === 'in'}
                      onClick={handleClockIn}
                      className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {clockBusy === 'in' && <Loader2 className="w-4 h-4 animate-spin" />}
                      {clockBusy === 'in' ? 'Clocking in...' : 'Clock in'}
                    </button>
                  </>
                )}
              </div>
              <p className="text-[12px] text-[#5B6875]">
                Tip: To finish a batch, click <strong>Submit output</strong> on your task — it logs units and clocks you out automatically.
              </p>
            </div>
          </section>

          {/* 3. Panel "My tasks" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0]">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">My tasks</h2>
            </div>
            <div className="p-4">
              {data.visibleTasks.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">
                  No tasks assigned. Your supervisor will add them here.
                </p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Product</th>
                          <th className="py-2.5 px-3 font-medium">Target</th>
                          <th className="py-2.5 px-3 font-medium">Due</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium">Progress</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.visibleTasks.map((order) => {
                          const sku = db.products.find((p) => p.id === order.product_id);
                          const canSubmit = order.status === 'assigned' || order.status === 'rework';
                          return (
                            <tr key={order.id}>
                              <td className="py-3 pr-3 font-medium text-[#17212B]">
                                {order.batch_code}
                              </td>
                              <td className="py-3 px-3 text-[#17212B]">
                                {sku ? `${sku.sku_code} ${sku.name}` : order.product_id}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#17212B]">
                                {order.target_qty}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#5B6875]">
                                {order.due_date}
                              </td>
                              <td className="py-3 px-3">
                                <OrderStatusBadge status={order.status} />
                              </td>
                              <td className="py-3 px-3">
                                <BatchProgressStrip status={order.status} />
                              </td>
                              <td className="py-3 pl-3 text-right">
                                {canSubmit && (
                                  <button
                                    type="button"
                                    onClick={() => openSubmitPopup(order)}
                                    className="min-h-[40px] px-3.5 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
                                  >
                                    Submit output
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {data.visibleTasks.map((order) => {
                      const sku = db.products.find((p) => p.id === order.product_id);
                      const canSubmit = order.status === 'assigned' || order.status === 'rework';
                      return (
                        <div
                          key={order.id}
                          className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Batch</span>
                            <span className="font-medium text-[#17212B]">{order.batch_code}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Product</span>
                            <span className="font-medium text-[#17212B] text-right">
                              {sku ? `${sku.sku_code} ${sku.name}` : order.product_id}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Target</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {order.target_qty}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Due</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {order.due_date}
                            </span>
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#5B6875]">Status</span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#5B6875]">Progress</span>
                            <BatchProgressStrip status={order.status} />
                          </div>
                          {canSubmit && (
                            <button
                              type="button"
                              onClick={() => openSubmitPopup(order)}
                              className="w-full min-h-[40px] mt-1 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
                            >
                              Submit output
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 4. Panel "My target and output, last 7 days" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex items-center justify-between gap-2">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                My target and output, last 7 days
              </h2>
              <button
                type="button"
                onClick={() => setShowChartTable((v) => !v)}
                className="text-[13px] font-medium text-[#2A78D6] hover:underline inline-flex items-center gap-1 min-h-[32px]"
              >
                <span>View as table</span>
                {showChartTable ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.chartPoints} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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

              {showChartTable && (
                <div className="border-t border-[#D5DAE0] pt-3 overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="text-[#5B6875] border-b border-[#D5DAE0]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Date</th>
                        <th className="py-2 px-3 font-medium">Target</th>
                        <th className="py-2 pl-3 font-medium">Actual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5DAE0]">
                      {data.chartPoints.map((pt) => (
                        <tr key={pt.date}>
                          <td className="py-2 pr-3 text-[#17212B] tabular-nums">{pt.date}</td>
                          <td className="py-2 px-3 text-[#5B6875] tabular-nums">{pt.target}</td>
                          <td className="py-2 pl-3 font-medium text-[#17212B] tabular-nums">
                            {pt.actual}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* 5. Panel "My work logs" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                My work logs
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  aria-label="Filter logs by date"
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] text-[#17212B] bg-white"
                />
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')
                  }
                  aria-label="Filter logs by status"
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] text-[#17212B] bg-white"
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Pending review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            <div className="p-4">
              {data.filteredLogs.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">No logs match these filters.</p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Date</th>
                          <th className="py-2.5 px-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Time</th>
                          <th className="py-2.5 px-3 font-medium">Hours</th>
                          <th className="py-2.5 px-3 font-medium">Units</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 pl-3 font-medium">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.filteredLogs.map((log) => {
                          const meta = getLogStatusMeta(log);
                          const ord = db.orders.find((o) => o.id === log.order_id);
                          return (
                            <tr key={log.id}>
                              <td className="py-3 pr-3 tabular-nums text-[#17212B]">
                                {log.work_date}
                              </td>
                              <td className="py-3 px-3 font-medium text-[#17212B]">
                                {ord?.batch_code ?? '-'}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#5B6875]">
                                {formatHm(log.clock_in)} to {formatHm(log.clock_out)}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#17212B]">
                                {log.hours_worked}
                              </td>
                              <td className="py-3 px-3 tabular-nums font-medium text-[#17212B]">
                                {log.units_submitted}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${meta.cls}`}
                                >
                                  {meta.text}
                                </span>
                              </td>
                              <td className="py-3 pl-3 text-[#5B6875]">
                                {log.rejection_reason || 'None'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {data.filteredLogs.map((log) => {
                      const meta = getLogStatusMeta(log);
                      const ord = db.orders.find((o) => o.id === log.order_id);
                      return (
                        <div
                          key={log.id}
                          className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Date</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {log.work_date}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Batch</span>
                            <span className="font-medium text-[#17212B]">
                              {ord?.batch_code ?? '-'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Time</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {formatHm(log.clock_in)} to {formatHm(log.clock_out)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Hours</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {log.hours_worked}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Units</span>
                            <span className="font-medium text-[#17212B] tabular-nums">
                              {log.units_submitted}
                            </span>
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#5B6875]">Status</span>
                            <span
                              className={`inline-flex items-center rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${meta.cls}`}
                            >
                              {meta.text}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[#5B6875]">Reason</span>
                            <span className="font-medium text-[#17212B] text-right">
                              {log.rejection_reason || 'None'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Submit Popup */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={`Submit ${selectedOrder?.batch_code ?? ''}`}
      >
        <form onSubmit={handleSubmitOutput} className="space-y-3">
          <p className="text-[14px] text-[#5B6875]">
            {selectedSku ? `${selectedSku.sku_code} ${selectedSku.name}` : ''}, target{' '}
            {selectedOrder?.target_qty}. Submitting also clocks you out.
          </p>

          <div>
            <label
              htmlFor="units-completed"
              className="block text-[14px] font-medium text-[#17212B] mb-1"
            >
              Units completed
            </label>
            <input
              id="units-completed"
              type="number"
              min={0}
              step={1}
              required
              value={unitsInput}
              onChange={(e) => setUnitsInput(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] text-[#17212B]"
            />
          </div>

          <div>
            <label
              htmlFor="modal-break"
              className="block text-[14px] font-medium text-[#17212B] mb-1"
            >
              Break (minutes)
            </label>
            <input
              id="modal-break"
              type="number"
              min={0}
              max={240}
              required
              value={modalBreakInput}
              onChange={(e) => setModalBreakInput(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] text-[#17212B]"
            />
          </div>

          <div>
            <label
              htmlFor="submit-notes"
              className="block text-[14px] font-medium text-[#17212B] mb-1"
            >
              Notes
            </label>
            <textarea
              id="submit-notes"
              rows={3}
              maxLength={500}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="w-full p-2.5 border border-[#D5DAE0] rounded-[6px] text-[#17212B]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold hover:bg-[#EEF0F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Submitting...' : 'Mark as done'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
