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
import { Modal } from '@/components/Modal';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { InventoryItem, InventoryType, MovementType } from '@/lib/types';

export default function InventoryDashboardPage() {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  const [tab, setTab] = useState<InventoryType>('raw_material');
  const [movementFilter, setMovementFilter] = useState<'all' | MovementType>('all');
  const [batchSearch, setBatchSearch] = useState('');

  const [stockItem, setStockItem] = useState<InventoryItem | null>(null);
  const [moveType, setMoveType] = useState<MovementType>('in');
  const [moveQty, setMoveQty] = useState('25');
  const [moveBatch, setMoveBatch] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const data = useMemo(() => {
    if (!db) return null;
    const rawItems = db.inventory.filter((i) => i.type === 'raw_material');
    const finishedItems = db.inventory.filter((i) => i.type === 'finished_good');
    const lowStock = db.inventory.filter((i) => i.current_qty <= i.reorder_level);
    const finishedUnits = finishedItems.reduce((s, i) => s + i.current_qty, 0);
    const movementsToday = today
      ? db.stockMovements.filter((m) => m.created_at.slice(0, 10) === today)
      : [];
    const pendingRequests = db.materialRequests.filter((r) => r.status === 'pending');
    const qcReceipts = db.stockMovements.filter(
      (m) => m.movement_type === 'in' && m.notes.toLowerCase().includes('qc')
    );

    const filteredMovements = db.stockMovements.filter((m) => {
      if (movementFilter !== 'all' && m.movement_type !== movementFilter) return false;
      if (batchSearch && !m.reference_batch.toLowerCase().includes(batchSearch.toLowerCase())) {
        return false;
      }
      return true;
    });

    const chartData = rawItems.map((i) => ({
      name: i.name,
      current: i.current_qty,
      reorder: i.reorder_level,
    }));

    return {
      rawItems,
      finishedItems,
      lowStock,
      finishedUnits,
      movementsTodayCount: movementsToday.length,
      pendingRequests,
      qcReceipts,
      filteredMovements,
      chartData,
    };
  }, [db, today, movementFilter, batchSearch]);

  const handleStockMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !stockItem || busyAction) return;
    setBusyAction('stock-move');
    try {
      await api.recordStockMovement(user.id, {
        itemId: stockItem.id,
        movementType: moveType,
        quantity: Number(moveQty),
        referenceBatch: moveBatch,
        notes: moveNotes,
      });
      await refreshDb();
      showToast(`Recorded ${moveType.toUpperCase()} for ${stockItem.name}`, 'success');
      setStockItem(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock update failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReviewRequest = async (requestId: string, decision: 'approved' | 'declined') => {
    if (!user || busyAction) return;
    setBusyAction(`req-${requestId}-${decision}`);
    try {
      await api.reviewMaterialRequest(user.id, { requestId, decision });
      await refreshDb();
      showToast(`Material request ${decision}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AppShell title="Warehouse & inventory" allowedRoles={['inventory_manager']}>
      {data && db && (
        <div className="space-y-[16px]">
          {data.lowStock.length > 0 && (
            <div className="bg-[#FFF0C2] border border-[#F2B705] text-[#6B4A00] rounded-[8px] px-4 py-3 text-[14px]">
              <strong>Low stock warning:</strong>{' '}
              {data.lowStock.map((i) => `${i.name} (${i.current_qty} ${i.unit})`).join(', ')}
            </div>
          )}

          {/* 1. Stat cells */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#D5DAE0]">
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Raw material items</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.rawItems.length}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">Tracked SKUs</div>
            </div>
            <div className={`p-4 ${data.lowStock.length > 0 ? 'border-t-4 border-t-[#F2B705]' : ''}`}>
              <div className="text-[14px] text-[#5B6875]">Low stock</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.lowStock.length}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">At or below reorder</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Finished units</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.finishedUnits}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">QC-passed stock</div>
            </div>
            <div className="p-4">
              <div className="text-[14px] text-[#5B6875]">Movements today</div>
              <div className="font-heading text-[30px] font-bold text-[#17212B] leading-tight mt-1 tabular-nums">
                {data.movementsTodayCount}
              </div>
              <div className="text-[12px] text-[#5B6875] mt-1">In & out logs</div>
            </div>
          </section>

          {/* 2. Material requests */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0]">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Material requests ({data.pendingRequests.length})
              </h2>
            </div>
            <div className="p-4">
              {data.pendingRequests.length === 0 ? (
                <p className="text-[14px] text-[#5B6875]">No pending material requests.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.pendingRequests.map((req) => {
                    const item = db.inventory.find((i) => i.id === req.item_id);
                    const requester = db.users.find((u) => u.id === req.requested_by);
                    return (
                      <div
                        key={req.id}
                        className="border border-[#D5DAE0] rounded-[6px] p-3 flex flex-col justify-between gap-3"
                      >
                        <div className="text-[14px]">
                          <div className="font-semibold text-[#17212B]">
                            {item?.name} · {req.quantity} {item?.unit}
                          </div>
                          <div className="text-[13px] text-[#5B6875] mt-0.5">
                            {req.line_name} · {requester?.full_name}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busyAction === `req-${req.id}-approved`}
                            onClick={() => handleReviewRequest(req.id, 'approved')}
                            className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            {busyAction === `req-${req.id}-approved` && <Loader2 className="w-4 h-4 animate-spin" />}
                            {busyAction === `req-${req.id}-approved` ? 'Approving...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === `req-${req.id}-declined`}
                            onClick={() => handleReviewRequest(req.id, 'declined')}
                            className="min-h-[40px] rounded-[6px] bg-white border border-[#E3B3B3] text-[#A52020] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            {busyAction === `req-${req.id}-declined` && <Loader2 className="w-4 h-4 animate-spin" />}
                            {busyAction === `req-${req.id}-declined` ? 'Declining...' : 'Decline'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 3. Stock levels table with tabs */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">Stock levels</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab('raw_material')}
                  className={`min-h-[40px] px-3.5 rounded-[6px] text-[14px] font-semibold ${
                    tab === 'raw_material'
                      ? 'bg-[#1F2D3A] text-white'
                      : 'bg-white border border-[#D5DAE0] text-[#17212B]'
                  }`}
                >
                  Raw materials ({data.rawItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('finished_good')}
                  className={`min-h-[40px] px-3.5 rounded-[6px] text-[14px] font-semibold ${
                    tab === 'finished_good'
                      ? 'bg-[#1F2D3A] text-white'
                      : 'bg-white border border-[#D5DAE0] text-[#17212B]'
                  }`}
                >
                  Finished goods ({data.finishedItems.length})
                </button>
              </div>
            </div>

            <div className="p-4">
              <div className="hidden md:block max-h-[448px] overflow-y-auto">
                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2.5 pr-3 font-medium">Item</th>
                      <th className="py-2.5 px-3 font-medium">Current</th>
                      <th className="py-2.5 px-3 font-medium">Reorder level</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {(tab === 'raw_material' ? data.rawItems : data.finishedItems).map((item) => {
                      const isLow = item.current_qty <= item.reorder_level;
                      return (
                        <tr key={item.id}>
                          <td className="py-3 pr-3 font-medium text-[#17212B]">{item.name}</td>
                          <td className="py-3 px-3 tabular-nums">
                            {item.current_qty} {item.unit}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-[#5B6875]">
                            {item.reorder_level} {item.unit}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${
                                isLow
                                  ? 'bg-[#FDE4E4] text-[#9B1C1C]'
                                  : 'bg-[#E3F4E3] text-[#17621A]'
                              }`}
                            >
                              {isLow ? 'Low stock' : 'Healthy'}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setStockItem(item);
                                  setMoveType('in');
                                  setMoveQty('25');
                                  setMoveBatch('');
                                  setMoveNotes('');
                                }}
                                className="min-h-[40px] px-3 rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold hover:bg-[#EEF0F2]"
                              >
                                Stock in
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStockItem(item);
                                  setMoveType('out');
                                  setMoveQty('10');
                                  setMoveBatch('');
                                  setMoveNotes(
                                    item.type === 'finished_good' ? 'Shipment' : 'Issued to line'
                                  );
                                }}
                                className="min-h-[40px] px-3 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
                              >
                                {item.type === 'finished_good' ? 'Dispatch' : 'Issue out'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {(tab === 'raw_material' ? data.rawItems : data.finishedItems).map((item) => {
                  const isLow = item.current_qty <= item.reorder_level;
                  return (
                    <div
                      key={item.id}
                      className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-2 text-[14px]"
                    >
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Item</span>
                        <span className="font-medium">{item.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Current</span>
                        <span className="font-medium tabular-nums">
                          {item.current_qty} {item.unit}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6875]">Status</span>
                        <span className="font-medium">{isLow ? 'Low stock' : 'Healthy'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setStockItem(item);
                            setMoveType('in');
                            setMoveQty('25');
                          }}
                          className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
                        >
                          Stock in
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStockItem(item);
                            setMoveType('out');
                            setMoveQty('10');
                          }}
                          className="min-h-[40px] rounded-[6px] bg-[#F2B705] text-[#17212B] text-[14px] font-semibold"
                        >
                          {item.type === 'finished_good' ? 'Dispatch' : 'Issue out'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. Chart & QC receipts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Raw material vs. reorder level
                </h2>
              </div>
              <div className="p-4 h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.chartData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="#D5DAE0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5B6875' }} />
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
                      dataKey="reorder"
                      name="Reorder"
                      fill="#8D97A3"
                      barSize={28}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="current"
                      name="Current"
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
                  QC-passed receipts
                </h2>
              </div>
              <div className="p-4 divide-y divide-[#D5DAE0]">
                {data.qcReceipts.slice(0, 6).map((m) => {
                  const item = db.inventory.find((i) => i.id === m.item_id);
                  return (
                    <div key={m.id} className="py-2.5 flex justify-between text-[14px]">
                      <div>
                        <div className="font-medium text-[#17212B]">
                          {item?.name} (+{m.quantity} {item?.unit})
                        </div>
                        <div className="text-[12px] text-[#5B6875]">Batch: {m.reference_batch}</div>
                      </div>
                      <span className="inline-flex h-fit rounded-[4px] px-2 py-[2px] text-[12px] font-semibold bg-[#E3F4E3] text-[#17621A]">
                        In stock
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 5. Movement log */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Stock movement log
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  placeholder="Batch or shipment ref..."
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                />
                <select
                  value={movementFilter}
                  onChange={(e) => setMovementFilter(e.target.value as 'all' | MovementType)}
                  className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                >
                  <option value="all">All movements</option>
                  <option value="in">Stock in</option>
                  <option value="out">Stock out</option>
                </select>
              </div>
            </div>
            <div className="p-4 divide-y divide-[#D5DAE0]">
              {data.filteredMovements.slice(0, 12).map((m) => {
                const item = db.inventory.find((i) => i.id === m.item_id);
                const actor = db.users.find((u) => u.id === m.recorded_by);
                return (
                  <div key={m.id} className="py-2.5 flex flex-wrap justify-between gap-2 text-[14px]">
                    <div>
                      <span
                        className={`inline-flex mr-2 rounded-[4px] px-2 py-[2px] text-[12px] font-semibold uppercase ${
                          m.movement_type === 'in'
                            ? 'bg-[#E3F4E3] text-[#17621A]'
                            : 'bg-[#FFF0C2] text-[#6B4A00]'
                        }`}
                      >
                        {m.movement_type}
                      </span>
                      <span className="font-medium text-[#17212B]">
                        {m.quantity} {item?.unit} · {item?.name}
                      </span>
                      <div className="text-[12px] text-[#5B6875] mt-0.5">
                        Ref: {m.reference_batch} · {actor?.full_name} · {m.notes || 'None'}
                      </div>
                    </div>
                    <div className="text-[12px] text-[#5B6875]">{m.created_at.slice(0, 10)}</div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <Modal
        open={Boolean(stockItem)}
        onClose={() => setStockItem(null)}
        title={`${moveType === 'in' ? 'Stock in' : 'Stock out'} · ${stockItem?.name ?? ''}`}
      >
        <form onSubmit={handleStockMove} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Quantity ({stockItem?.unit})
            </label>
            <input
              type="number"
              min={1}
              required
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Reference batch / shipment
            </label>
            <input
              type="text"
              value={moveBatch}
              onChange={(e) => setMoveBatch(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Notes</label>
            <input
              type="text"
              value={moveNotes}
              onChange={(e) => setMoveNotes(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStockItem(null)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'stock-move'}
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {busyAction === 'stock-move' && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === 'stock-move' ? 'Saving...' : 'Save movement'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
