'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BatchProgressStrip } from '@/components/BatchProgressStrip';
import { Modal } from '@/components/Modal';
import { OrderStatusBadge } from '@/components/States';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ProductionOrder, QcDecision } from '@/lib/types';

export default function QcDashboardPage() {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  const [batchSearch, setBatchSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | QcDecision>('all');

  const [inspectOrder, setInspectOrder] = useState<ProductionOrder | null>(null);
  const [submittedQty, setSubmittedQty] = useState(0);
  const [passedQty, setPassedQty] = useState('');
  const [defectQty, setDefectQty] = useState('0');
  const [defectReason, setDefectReason] = useState('Packaging tear');
  const [decision, setDecision] = useState<QcDecision>('passed');
  const [submitting, setSubmitting] = useState(false);

  const data = useMemo(() => {
    if (!db) return null;
    const queue = db.orders.filter((o) => o.status === 'supervisor_approved');
    const inspectedToday = today
      ? db.qcInspections.filter((q) => q.inspected_at.slice(0, 10) === today)
      : [];
    const totalPassed = db.qcInspections.reduce((s, q) => s + q.passed_qty, 0);
    const totalSubmitted = db.qcInspections.reduce((s, q) => s + q.submitted_qty, 0);
    const passRate = totalSubmitted > 0 ? Math.round((totalPassed / totalSubmitted) * 100) : 100;
    const defectsToday = inspectedToday.reduce((s, q) => s + q.defect_qty, 0);

    const history = db.qcInspections.filter((q) => {
      if (batchSearch && !q.batch_code.toLowerCase().includes(batchSearch.toLowerCase())) return false;
      if (dateFilter && q.inspected_at.slice(0, 10) !== dateFilter) return false;
      if (resultFilter !== 'all' && q.qc_status !== resultFilter) return false;
      return true;
    });

    const defectTrend: { label: string; defects: number }[] = [];
    if (today) {
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const defects = db.qcInspections
          .filter((q) => q.inspected_at.slice(0, 10) === key)
          .reduce((s, q) => s + q.defect_qty, 0);
        defectTrend.push({ label: key.slice(5), defects });
      }
    }

    const reasonMap = new Map<string, number>();
    db.qcInspections.forEach((q) => {
      if (q.defect_qty > 0) {
        const key = q.defect_reason || 'Other';
        reasonMap.set(key, (reasonMap.get(key) ?? 0) + q.defect_qty);
      }
    });
    const byReason = Array.from(reasonMap.entries()).map(([reason, count]) => ({ reason, count }));

    return {
      queue,
      inspectedTodayCount: inspectedToday.length,
      passRate,
      defectsToday,
      history,
      defectTrend,
      byReason,
    };
  }, [db, today, batchSearch, dateFilter, resultFilter]);

  const openInspectModal = (order: ProductionOrder) => {
    const log = db?.workLogs.find(
      (l) => l.order_id === order.id && l.approval_status === 'approved'
    );
    const sub = log?.units_submitted ?? order.target_qty;
    setInspectOrder(order);
    setSubmittedQty(sub);
    setPassedQty(String(sub));
    setDefectQty('0');
    setDefectReason('Packaging tear');
    setDecision('passed');
  };

  const handleInspectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !inspectOrder || submitting) return;
    setSubmitting(true);
    try {
      await api.submitQcInspection(user.id, {
        orderId: inspectOrder.id,
        passedQty: Number(passedQty),
        defectQty: Number(defectQty),
        defectReason: Number(defectQty) > 0 ? defectReason : 'None',
        decision,
      });
      await refreshDb();
      showToast(
        decision === 'passed'
          ? `Batch ${inspectOrder.batch_code} passed QC and added to stock`
          : `Batch ${inspectOrder.batch_code} marked ${decision}`,
        'success'
      );
      setInspectOrder(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'QC submission failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Quality control" allowedRoles={['qc_inspector']}>
      {data && db && (
        <div className="space-y-[16px]">
          {/* 1. Stat cells */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#D5DAE0]">
            <div className={`p-4 ${data.queue.length > 0 ? 'border-t-4 border-t-[#F2B705]' : ''}`}>
              <div className="text-[14px] text-[#5B6875]">Pending batches</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.queue.length}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Ready for inspection</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Inspected today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.inspectedTodayCount}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Completed checks</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Pass rate</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.passRate}%
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Passed vs. submitted</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Defects today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.defectsToday}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Rejected units</div>
            </div>
          </section>

          {/* 2. Inspection queue */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0]">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Inspection queue
              </h2>
            </div>
            <div className="p-4">
              {data.queue.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">
                  No batches waiting for QC right now.
                </p>
              ) : (
                <>
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Product</th>
                          <th className="py-2.5 px-3 font-medium">Line</th>
                          <th className="py-2.5 px-3 font-medium">Submitted</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium">Progress</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.queue.map((order) => {
                          const sku = db.products.find((p) => p.id === order.product_id);
                          const log = db.workLogs.find(
                            (l) => l.order_id === order.id && l.approval_status === 'approved'
                          );
                          return (
                            <tr key={order.id}>
                              <td className="py-3 pr-3 font-medium text-[#17212B]">
                                {order.batch_code}
                              </td>
                              <td className="py-3 px-3">{sku?.name}</td>
                              <td className="py-3 px-3 text-[#5B6875]">{order.line_name}</td>
                              <td className="py-3 px-3 tabular-nums">
                                {log?.units_submitted ?? order.target_qty}
                              </td>
                              <td className="py-3 px-3">
                                <OrderStatusBadge status={order.status} />
                              </td>
                              <td className="py-3 px-3">
                                <BatchProgressStrip status={order.status} />
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => openInspectModal(order)}
                                  className="min-h-[40px] px-3.5 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
                                >
                                  Inspect batch
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden space-y-3">
                    {data.queue.map((order) => {
                      const sku = db.products.find((p) => p.id === order.product_id);
                      const log = db.workLogs.find(
                        (l) => l.order_id === order.id && l.approval_status === 'approved'
                      );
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
                            <span className="text-[#5B6875]">Product</span>
                            <span className="font-medium">{sku?.name}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#5B6875]">Submitted</span>
                            <span className="font-medium tabular-nums">
                              {log?.units_submitted ?? order.target_qty}
                            </span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[#5B6875]">Progress</span>
                            <BatchProgressStrip status={order.status} />
                          </div>
                          <button
                            type="button"
                            onClick={() => openInspectModal(order)}
                            className="w-full min-h-[40px] rounded-[6px] bg-[#F2B705] text-[#17212B] text-[14px] font-semibold"
                          >
                            Inspect batch
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 3. Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Defect trend, last 7 days
                </h2>
              </div>
              <div className="p-4 h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.defectTrend}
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

            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Defects by reason
                </h2>
              </div>
              <div className="p-4 h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.byReason}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="#D5DAE0" />
                    <XAxis dataKey="reason" tick={{ fontSize: 11, fill: '#5B6875' }} />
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
                      dataKey="count"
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

          {/* 4. Inspection history */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Inspection history
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5B6875] absolute left-2.5 top-3" />
                  <input
                    type="text"
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="Batch..."
                    className="min-h-[40px] pl-8 pr-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                </div>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                />
                <select
                  value={resultFilter}
                  onChange={(e) => setResultFilter(e.target.value as 'all' | QcDecision)}
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                >
                  <option value="all">All results</option>
                  <option value="passed">Passed</option>
                  <option value="rework">Hold for rework</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>
            <div className="p-4">
              {data.history.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">No inspections match these filters.</p>
              ) : (
                <>
                  <div className="hidden md:block max-h-[448px] overflow-y-auto">
                    <table className="w-full text-[14px] text-left">
                      <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                        <tr>
                          <th className="py-2.5 pr-3 font-medium">Batch</th>
                          <th className="py-2.5 px-3 font-medium">Passed</th>
                          <th className="py-2.5 px-3 font-medium">Defective</th>
                          <th className="py-2.5 px-3 font-medium">Reason</th>
                          <th className="py-2.5 px-3 font-medium">Decision</th>
                          <th className="py-2.5 pl-3 font-medium">Inspected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5DAE0]">
                        {data.history.map((q) => {
                          const cls =
                            q.qc_status === 'passed'
                              ? 'bg-[#E3F4E3] text-[#17621A]'
                              : q.qc_status === 'rework'
                                ? 'bg-[#FFF0C2] text-[#6B4A00]'
                                : 'bg-[#FDE4E4] text-[#9B1C1C]';
                          return (
                            <tr key={q.id}>
                              <td className="py-3 pr-3 font-medium text-[#17212B]">
                                {q.batch_code}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#17621A] font-medium">
                                {q.passed_qty}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-[#9B1C1C] font-medium">
                                {q.defect_qty}
                              </td>
                              <td className="py-3 px-3 text-[#5B6875]">
                                {q.defect_reason || 'None'}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold capitalize ${cls}`}
                                >
                                  {q.qc_status}
                                </span>
                              </td>
                              <td className="py-3 pl-3 text-[#5B6875] text-[13px]">
                                {q.inspected_at.slice(0, 10)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden space-y-3">
                    {data.history.map((q) => (
                      <div
                        key={q.id}
                        className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-1.5 text-[14px]"
                      >
                        <div className="flex justify-between">
                          <span className="text-[#5B6875]">Batch</span>
                          <span className="font-medium">{q.batch_code}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#5B6875]">Passed / Defective</span>
                          <span className="font-medium tabular-nums">
                            {q.passed_qty} / {q.defect_qty}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#5B6875]">Reason</span>
                          <span className="font-medium">{q.defect_reason || 'None'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#5B6875]">Decision</span>
                          <span className="font-medium capitalize">{q.qc_status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      <Modal
        open={Boolean(inspectOrder)}
        onClose={() => setInspectOrder(null)}
        title={`Inspect ${inspectOrder?.batch_code ?? ''}`}
      >
        <form onSubmit={handleInspectSubmit} className="space-y-3">
          <p className="text-[14px] text-[#5B6875]">
            Submitted units: <strong>{submittedQty}</strong>. Passed + defective must equal{' '}
            {submittedQty}.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">
                Passed units
              </label>
              <input
                type="number"
                min={0}
                max={submittedQty}
                required
                value={passedQty}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(submittedQty, Number(e.target.value)));
                  setPassedQty(e.target.value);
                  setDefectQty(String(Math.max(0, submittedQty - val)));
                }}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">
                Defective units
              </label>
              <input
                type="number"
                min={0}
                max={submittedQty}
                required
                value={defectQty}
                onChange={(e) => setDefectQty(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Defect reason
            </label>
            <input
              type="text"
              value={defectReason}
              onChange={(e) => setDefectReason(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Decision</label>
            <select
              value={decision}
              onChange={(e) => setDecision(e.target.value as QcDecision)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
            >
              <option value="passed">Passed (Add to finished goods)</option>
              <option value="rework">Hold for rework</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInspectOrder(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Saving...' : 'Save inspection'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
