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
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BatchProgressStrip } from '@/components/BatchProgressStrip';
import { Modal } from '@/components/Modal';
import { OrderStatusBadge } from '@/components/States';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { EscalationType, ProductionOrder } from '@/lib/types';

export default function SupervisorDashboardPage() {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  // Filters for "Approve work and output"
  const [dateFilter, setDateFilter] = useState('');
  const [workerFilter, setWorkerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>('pending');

  // Assign popup
  const [assignOrder, setAssignOrder] = useState<ProductionOrder | null>(null);
  const [assignWorkerId, setAssignWorkerId] = useState('');
  const [assignTargetQty, setAssignTargetQty] = useState('');

  // Reject popup
  const [rejectLogId, setRejectLogId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Material request form
  const [reqItemId, setReqItemId] = useState('');
  const [reqQty, setReqQty] = useState('25');

  // Flag issue form
  const [escType, setEscType] = useState<EscalationType>('machine_downtime');
  const [escDesc, setEscDesc] = useState('');

  // Loading state for instant button feedback
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const data = useMemo(() => {
    if (!db || !user) return null;
    const lineName = user.line_name ?? 'Line A';
    const team = db.users.filter((u) => u.role === 'worker' && u.line_name === lineName && u.is_active);
    const lineOrders = db.orders.filter((o) => o.line_name === lineName);
    const lineOrderIds = new Set(lineOrders.map((o) => o.id));
    const lineLogs = [...db.workLogs]
      .filter((l) => lineOrderIds.has(l.order_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const pendingCount = lineLogs.filter((l) => l.approval_status === 'pending').length;
    const activeOrdersCount = lineOrders.filter(
      (o) => o.status !== 'in_stock' && o.status !== 'rejected'
    ).length;

    const todayOrders = today ? lineOrders.filter((o) => o.due_date === today) : [];
    const todayTarget = todayOrders.reduce((s, o) => s + o.target_qty, 0);
    const todayOutput = today
      ? lineLogs
          .filter((l) => l.work_date === today && l.approval_status !== 'rejected')
          .reduce((s, l) => s + l.units_submitted, 0)
      : 0;

    const filteredLogs = lineLogs.filter((l) => {
      if (dateFilter && l.work_date !== dateFilter) return false;
      if (workerFilter !== 'all' && l.worker_id !== workerFilter) return false;
      if (statusFilter !== 'all' && l.approval_status !== statusFilter) return false;
      return true;
    });

    // 7-day chart
    const chartPoints: { label: string; target: number; actual: number }[] = [];
    if (today) {
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const target = lineOrders
          .filter((o) => o.due_date === key)
          .reduce((s, o) => s + o.target_qty, 0);
        const actual = lineLogs
          .filter((l) => l.work_date === key && l.approval_status !== 'rejected')
          .reduce((s, l) => s + l.units_submitted, 0);
        chartPoints.push({ label: key.slice(5), target, actual });
      }
    }

    const rawMaterials = db.inventory.filter((i) => i.type === 'raw_material');
    const lineRequests = db.materialRequests.filter((r) => r.line_name === lineName);
    const lineIssues = db.escalations.filter((e) => e.line_name === lineName);

    return {
      lineName,
      team,
      lineOrders,
      pendingCount,
      activeOrdersCount,
      todayTarget,
      todayOutput,
      filteredLogs,
      chartPoints,
      rawMaterials,
      lineRequests,
      lineIssues,
    };
  }, [db, user, today, dateFilter, workerFilter, statusFilter]);

  const handleApprove = async (logId: string) => {
    if (!user || busyAction) return;
    setBusyAction(`approve-${logId}`);
    try {
      await api.reviewWorkLog(user.id, { logId, decision: 'approved' });
      await refreshDb();
      showToast('Approved and sent to QC', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to approve log', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !rejectLogId || busyAction) return;
    if (rejectionReason.trim().length < 5) {
      showToast('Give a rejection reason of at least 5 characters.', 'error');
      return;
    }
    setBusyAction('reject');
    try {
      await api.reviewWorkLog(user.id, {
        logId: rejectLogId,
        decision: 'rejected',
        rejectionReason,
      });
      await refreshDb();
      setRejectLogId(null);
      setRejectionReason('');
      showToast('Rejected and returned to worker', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reject log', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !assignOrder || busyAction) return;
    const qty = Number(assignTargetQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      showToast('Target must be a whole number above 0.', 'error');
      return;
    }
    setBusyAction('assign');
    try {
      await api.assignOrderToWorker(user.id, {
        orderId: assignOrder.id,
        workerId: assignWorkerId,
        targetQty: qty,
      });
      await refreshDb();
      setAssignOrder(null);
      showToast('Task assigned', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assignment failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMaterialRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || busyAction) return;
    const qty = Number(reqQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Quantity must be more than 0.', 'error');
      return;
    }
    setBusyAction('request');
    try {
      await api.createMaterialRequest(user.id, {
        itemId: reqItemId || data?.rawMaterials[0]?.id || '',
        quantity: qty,
        notes: '',
      });
      await refreshDb();
      showToast('Request sent to inventory', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Request failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFlagIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || busyAction) return;
    if (escDesc.trim().length < 5) {
      showToast('Describe the issue in a few words.', 'error');
      return;
    }
    setBusyAction('flag');
    try {
      await api.flagLineEscalation(user.id, {
        type: escType,
        severity: 'high',
        description: escDesc,
      });
      await refreshDb();
      setEscDesc('');
      showToast('Issue flagged to department head', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to flag issue', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AppShell title="Line control" allowedRoles={['supervisor']}>
      {data && db && (
        <div className="space-y-[16px]">
          {/* 1. Stat cells */}
          <section
            aria-label="Line summary"
            className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#D5DAE0]"
          >
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Workers on line</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.team.length}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">{data.lineName}</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Active orders</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.activeOrdersCount}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">In progress</div>
            </div>
            <div
              className={`p-4 ${
                data.pendingCount > 0 ? 'border-t-4 border-t-[#F2B705]' : ''
              }`}
            >
              <div className="text-[14px] text-[#5B6875]">Pending approvals</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.pendingCount}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Awaiting review</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Output today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.todayOutput}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Target {data.todayTarget}</div>
            </div>
          </section>

          {/* 2. Panel "Approve work and output" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Approve work and output
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  aria-label="Filter by date"
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                />
                <select
                  value={workerFilter}
                  onChange={(e) => setWorkerFilter(e.target.value)}
                  aria-label="Filter by worker"
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                >
                  <option value="all">All workers</option>
                  {data.team.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'pending' | 'all' | 'approved' | 'rejected')
                  }
                  aria-label="Filter by status"
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                >
                  <option value="pending">Pending</option>
                  <option value="all">All statuses</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            <div className="p-4">
              {data.filteredLogs.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">Nothing to review for these filters.</p>
              ) : (
                <>
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Worker</th>
                          <th className="py-2.5 px-3 font-medium">Date</th>
                          <th className="py-2.5 px-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Hours</th>
                          <th className="py-2.5 px-3 font-medium">Units / target</th>
                          <th className="py-2.5 px-3 font-medium">Notes</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.filteredLogs.map((log) => {
                          const worker = db.users.find((u) => u.id === log.worker_id);
                          const order = db.orders.find((o) => o.id === log.order_id);
                          const badgeCls =
                            log.approval_status === 'approved'
                              ? 'bg-[#E3F4E3] text-[#17621A]'
                              : log.approval_status === 'rejected'
                                ? 'bg-[#FDE4E4] text-[#9B1C1C]'
                                : 'bg-[#FFF0C2] text-[#6B4A00]';
                          const statusText =
                            log.approval_status === 'approved'
                              ? 'Approved'
                              : log.approval_status === 'rejected'
                                ? 'Rejected'
                                : 'Pending';
                          return (
                            <tr key={log.id}>
                              <td className="py-3 pr-3 font-medium text-[#17212B]">
                                {worker?.full_name}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#5B6875]">
                                {log.work_date}
                              </td>
                              <td className="py-3 px-3 text-[#17212B]">
                                {log.units_submitted > 0 ? order?.batch_code : 'No output'}
                              </td>
                              <td className="py-3 px-3 tabular-nums">{log.hours_worked}</td>
                              <td className="py-3 px-3 tabular-nums">
                                {log.units_submitted} / {order?.target_qty ?? '-'}
                              </td>
                              <td className="py-3 px-3 text-[#5B6875] max-w-[180px] truncate">
                                {log.notes || 'None'}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${badgeCls}`}
                                >
                                  {statusText}
                                </span>
                              </td>
                              <td className="py-3 pl-3 text-right">
                                {log.approval_status === 'pending' && (
                                  <div className="inline-flex gap-2">
                                    <button
                                      type="button"
                                      disabled={busyAction === `approve-${log.id}`}
                                      onClick={() => handleApprove(log.id)}
                                      className="min-h-[40px] px-3 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                                    >
                                      {busyAction === `approve-${log.id}` && <Loader2 className="w-4 h-4 animate-spin" />}
                                      {busyAction === `approve-${log.id}` ? 'Approving...' : 'Approve'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectLogId(log.id);
                                        setRejectionReason('');
                                      }}
                                      className="min-h-[40px] px-3 rounded-[6px] bg-white border border-[#E3B3B3] text-[#A52020] text-[14px] font-semibold hover:bg-[#FDE4E4]/40"
                                    >
                                      Reject
                                    </button>
                                  </div>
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
                    {data.filteredLogs.map((log) => {
                      const worker = db.users.find((u) => u.id === log.worker_id);
                      const order = db.orders.find((o) => o.id === log.order_id);
                      const badgeCls =
                        log.approval_status === 'approved'
                          ? 'bg-[#E3F4E3] text-[#17621A]'
                          : log.approval_status === 'rejected'
                            ? 'bg-[#FDE4E4] text-[#9B1C1C]'
                            : 'bg-[#FFF0C2] text-[#6B4A00]';
                      return (
                        <div
                          key={log.id}
                          className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                        >
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Worker</span>
                            <span className="font-medium">{worker?.full_name}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Date</span>
                            <span className="font-medium tabular-nums">{log.work_date}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Batch</span>
                            <span className="font-medium">
                              {log.units_submitted > 0 ? order?.batch_code : 'No output'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Hours</span>
                            <span className="font-medium tabular-nums">{log.hours_worked}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Units / target</span>
                            <span className="font-medium tabular-nums">
                              {log.units_submitted} / {order?.target_qty ?? '-'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Notes</span>
                            <span className="font-medium text-right">{log.notes || 'None'}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[#5B6875]">Status</span>
                            <span
                              className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${badgeCls}`}
                            >
                              {log.approval_status}
                            </span>
                          </div>
                          {log.approval_status === 'pending' && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleApprove(log.id)}
                                className="min-h-[40px] rounded-[6px] bg-[#F2B705] text-[#17212B] text-[14px] font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectLogId(log.id);
                                  setRejectionReason('');
                                }}
                                className="min-h-[40px] rounded-[6px] bg-white border border-[#E3B3B3] text-[#A52020] text-[14px] font-semibold"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 3. Panel "Production orders" */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0]">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Production orders
              </h2>
            </div>
            <div className="p-4">
              {data.lineOrders.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">
                  No orders yet. Your department head creates them.
                </p>
              ) : (
                <>
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Target</th>
                          <th className="py-2.5 px-3 font-medium">Due</th>
                          <th className="py-2.5 px-3 font-medium">Worker</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium">Progress</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.lineOrders.map((order) => {
                          const worker = db.users.find((u) => u.id === order.assigned_to);
                          const canAssign = order.status === 'open' || order.status === 'assigned';
                          return (
                            <tr key={order.id}>
                              <td className="py-3 pr-3 font-medium text-[#17212B]">
                                {order.batch_code}
                              </td>
                              <td className="py-3 px-3 tabular-nums">{order.target_qty}</td>
                              <td className="py-3 px-3 tabular-nums text-[#5B6875]">
                                {order.due_date}
                              </td>
                              <td className="py-3 px-3">{worker?.full_name ?? 'Unassigned'}</td>
                              <td className="py-3 px-3">
                                <OrderStatusBadge status={order.status} />
                              </td>
                              <td className="py-3 px-3">
                                <BatchProgressStrip status={order.status} />
                              </td>
                              <td className="py-3 pl-3 text-right">
                                {canAssign && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAssignOrder(order);
                                      setAssignWorkerId(
                                        order.assigned_to ?? data.team[0]?.id ?? ''
                                      );
                                      setAssignTargetQty(String(order.target_qty));
                                    }}
                                    className="min-h-[40px] px-3.5 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
                                  >
                                    {order.assigned_to ? 'Reassign' : 'Assign'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden space-y-3">
                    {data.lineOrders.map((order) => {
                      const worker = db.users.find((u) => u.id === order.assigned_to);
                      const canAssign = order.status === 'open' || order.status === 'assigned';
                      return (
                        <div
                          key={order.id}
                          className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                        >
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Batch</span>
                            <span className="font-medium">{order.batch_code}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Target</span>
                            <span className="font-medium tabular-nums">{order.target_qty}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Due</span>
                            <span className="font-medium tabular-nums">{order.due_date}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Worker</span>
                            <span className="font-medium">{worker?.full_name ?? 'Unassigned'}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[#5B6875]">Status</span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[#5B6875]">Progress</span>
                            <BatchProgressStrip status={order.status} />
                          </div>
                          {canAssign && (
                            <button
                              type="button"
                              onClick={() => {
                                setAssignOrder(order);
                                setAssignWorkerId(order.assigned_to ?? data.team[0]?.id ?? '');
                                setAssignTargetQty(String(order.target_qty));
                              }}
                              className="w-full min-h-[40px] rounded-[6px] bg-[#F2B705] text-[#17212B] text-[14px] font-semibold"
                            >
                              {order.assigned_to ? 'Reassign' : 'Assign'}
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

          {/* 4. Two-column grid from 1024px */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            {/* My team */}
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">My team</h2>
              </div>
              <div className="p-4">
                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 px-3 font-medium">Shift</th>
                      <th className="py-2 pl-3 font-medium text-right">Today</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {data.team.map((w) => {
                      const isClockedIn = db.activeClocks.some((c) => c.worker_id === w.id);
                      const hasLogToday =
                        today && db.workLogs.some((l) => l.worker_id === w.id && l.work_date === today);
                      const present = isClockedIn || hasLogToday;
                      return (
                        <tr key={w.id}>
                          <td className="py-2.5 pr-3 font-medium text-[#17212B]">{w.full_name}</td>
                          <td className="py-2.5 px-3 text-[#5B6875]">
                            {w.shift.startsWith('Morning') ? 'Morning' : 'Evening'}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <span
                              className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${
                                present
                                  ? 'bg-[#E3F4E3] text-[#17621A]'
                                  : 'bg-[#EEF0F2] text-[#17212B]'
                              }`}
                            >
                              {present ? 'Present' : 'Not clocked in'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Line target and output */}
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Line target and output
                </h2>
              </div>
              <div className="p-4">
                <div className="h-[240px] w-full">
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
              </div>
            </section>

            {/* Request raw material */}
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Request raw material
                </h2>
              </div>
              <div className="p-4 space-y-4">
                <form onSubmit={handleMaterialRequest} className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={reqItemId || data.rawMaterials[0]?.id || ''}
                    onChange={(e) => setReqItemId(e.target.value)}
                    aria-label="Material"
                    className="flex-1 min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                  >
                    {data.rawMaterials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={reqQty}
                    onChange={(e) => setReqQty(e.target.value)}
                    aria-label="Quantity"
                    className="w-full sm:w-24 min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'request'}
                    className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {busyAction === 'request' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyAction === 'request' ? 'Sending...' : 'Send request'}
                  </button>
                </form>

                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Material</th>
                      <th className="py-2 px-3 font-medium">Qty</th>
                      <th className="py-2 pl-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {data.lineRequests.map((r) => {
                      const item = db.inventory.find((i) => i.id === r.item_id);
                      const cls =
                        r.status === 'approved'
                          ? 'bg-[#E3F4E3] text-[#17621A]'
                          : r.status === 'declined'
                            ? 'bg-[#FDE4E4] text-[#9B1C1C]'
                            : 'bg-[#FFF0C2] text-[#6B4A00]';
                      return (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3 font-medium">{item?.name}</td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {r.quantity} {item?.unit}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <span
                              className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold capitalize ${cls}`}
                            >
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Flag a line issue */}
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Flag a line issue
                </h2>
              </div>
              <div className="p-4 space-y-4">
                <form onSubmit={handleFlagIssue} className="space-y-2.5">
                  <select
                    value={escType}
                    onChange={(e) => setEscType(e.target.value as EscalationType)}
                    aria-label="Issue type"
                    className="w-full min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                  >
                    <option value="machine_downtime">Machine downtime</option>
                    <option value="material_shortage">Material shortage</option>
                  </select>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={escDesc}
                    onChange={(e) => setEscDesc(e.target.value)}
                    placeholder="What happened"
                    className="w-full p-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'flag'}
                    className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {busyAction === 'flag' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyAction === 'flag' ? 'Flagging...' : 'Flag issue'}
                  </button>
                </form>

                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Type</th>
                      <th className="py-2 px-3 font-medium">Note</th>
                      <th className="py-2 pl-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {data.lineIssues.map((esc) => (
                      <tr key={esc.id}>
                        <td className="py-2.5 pr-3 font-medium capitalize">
                          {esc.type.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 px-3 text-[#5B6875]">{esc.description}</td>
                        <td className="py-2.5 pl-3 text-right">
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Assign Popup */}
      <Modal
        open={Boolean(assignOrder)}
        onClose={() => setAssignOrder(null)}
        title={`Assign ${assignOrder?.batch_code ?? ''}`}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Worker</label>
            <select
              value={assignWorkerId}
              onChange={(e) => setAssignWorkerId(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
            >
              {data?.team.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name} ({w.shift.startsWith('Morning') ? 'Morning' : 'Evening'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Unit target
            </label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={assignTargetQty}
              onChange={(e) => setAssignTargetQty(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignOrder(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'assign'}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {busyAction === 'assign' && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === 'assign' ? 'Assigning...' : 'Assign task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Log Popup */}
      <Modal
        open={Boolean(rejectLogId)}
        onClose={() => setRejectLogId(null)}
        title="Reject log"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Reason (the worker will see this)
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="w-full p-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRejectLogId(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'reject'}
              className="min-h-[40px] rounded-[6px] bg-white border border-[#E3B3B3] text-[#A52020] text-[14px] font-semibold hover:bg-[#FDE4E4]/40 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {busyAction === 'reject' && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === 'reject' ? 'Rejecting...' : 'Reject log'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
