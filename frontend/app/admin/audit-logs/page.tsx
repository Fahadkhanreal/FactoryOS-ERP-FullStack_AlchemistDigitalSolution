'use client';

import React, { useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/lib/auth-context';
import { downloadCsv } from '@/lib/export';
import { useToast } from '@/lib/toast-context';
import { ROLE_LABELS } from '@/lib/types';

function formatDetails(details: unknown): string {
  if (details === null || details === undefined) return '';
  if (typeof details === 'string') return details;
  if (typeof details === 'object') {
    const obj = details as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    try {
      return JSON.stringify(obj);
    } catch {
      return String(details);
    }
  }
  return String(details);
}

const PAGE_SIZE = 10;

export default function AdminAuditLogsPage() {
  const { db } = useAuth();
  const { showToast } = useToast();

  const [actorFilter, setActorFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [tableFilter, setTableFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  const { actions, tables, filtered } = useMemo(() => {
    if (!db) return { actions: [], tables: [], filtered: [] };
    const actionSet = Array.from(new Set(db.auditLogs.map((a) => a.action)));
    const tableSet = Array.from(new Set(db.auditLogs.map((a) => a.target_table)));
    const list = db.auditLogs.filter((log) => {
      if (
        actorFilter &&
        !log.actor_name.toLowerCase().includes(actorFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (tableFilter !== 'all' && log.target_table !== tableFilter) return false;
      if (dateFilter && log.created_at.slice(0, 10) !== dateFilter) return false;
      return true;
    });
    return { actions: actionSet, tables: tableSet, filtered: list };
  }, [db, actorFilter, actionFilter, tableFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExport = () => {
    downloadCsv(
      'factoryos-audit-logs.csv',
      ['Timestamp', 'Actor', 'Role', 'Action', 'Table', 'Target ID', 'Details'],
      filtered.map((l) => [
        l.created_at,
        l.actor_name,
        ROLE_LABELS[l.actor_role],
        l.action,
        l.target_table,
        l.target_id,
        formatDetails(l.details),
      ])
    );
    showToast('Audit logs exported', 'success');
  };

  return (
    <AppShell title="Audit logs" allowedRoles={['ceo']}>
      <div className="space-y-[16px]">
        <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
          <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
              System audit trail ({filtered.length})
            </h2>
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[40px] px-4 rounded-[6px] border border-[#D5DAE0] bg-white hover:bg-[#EEF0F2] text-[#17212B] text-[14px] font-semibold"
            >
              Export CSV
            </button>
          </div>

          <div className="p-4 space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by actor..."
                className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] flex-1 min-w-[180px]"
              />
              <select
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
              >
                <option value="all">All actions</option>
                {actions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <select
                value={tableFilter}
                onChange={(e) => {
                  setTableFilter(e.target.value);
                  setPage(1);
                }}
                className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
              >
                <option value="all">All tables</option>
                {tables.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by date"
                className="min-h-[40px] px-2.5 border border-[#D5DAE0] rounded-[6px] text-[14px]"
              />
            </div>

            {filtered.length === 0 ? (
              <p className="text-[14px] text-[#5B6875]">No audit logs match these filters.</p>
            ) : (
              <>
                <div className="hidden md:block max-h-[448px] overflow-y-auto">
                  <table className="w-full text-[14px] text-left">
                    <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                      <tr>
                        <th className="py-2.5 pr-3 font-medium">Actor</th>
                        <th className="py-2.5 px-3 font-medium">Role</th>
                        <th className="py-2.5 px-3 font-medium">Action</th>
                        <th className="py-2.5 px-3 font-medium">Table / Target</th>
                        <th className="py-2.5 px-3 font-medium">Details</th>
                        <th className="py-2.5 pl-3 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5DAE0]">
                      {paginated.map((l) => (
                        <tr key={l.id}>
                          <td className="py-3 pr-3 font-medium text-[#17212B]">{l.actor_name}</td>
                          <td className="py-3 px-3 text-[#5B6875]">{ROLE_LABELS[l.actor_role]}</td>
                          <td className="py-3 px-3 font-mono text-[12px] font-semibold text-[#2A78D6]">
                            {l.action}
                          </td>
                          <td className="py-3 px-3 text-[12px] text-[#5B6875]">
                            <div>{l.target_table}</div>
                            <div>{l.target_id}</div>
                          </td>
                          <td className="py-3 px-3 text-[#17212B]">{formatDetails(l.details)}</td>
                          <td className="py-3 pl-3 text-[12px] text-[#5B6875] whitespace-nowrap">
                            {l.created_at.slice(0, 19).replace('T', ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden space-y-3">
                  {paginated.map((l) => (
                    <div
                      key={l.id}
                      className="border border-[#D5DAE0] rounded-[6px] p-3 text-[14px] space-y-1"
                    >
                      <div className="flex justify-between">
                        <span className="font-medium text-[#17212B]">{l.actor_name}</span>
                        <span className="font-mono text-[12px] font-semibold text-[#2A78D6]">
                          {l.action}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#5B6875]">
                        {ROLE_LABELS[l.actor_role]} · {l.target_table} ({l.target_id})
                      </div>
                      <p className="text-[13px] text-[#17212B]">{formatDetails(l.details)}</p>
                    </div>
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-3 border-t border-[#D5DAE0] text-[13px] text-[#5B6875]">
                    <span>
                      Page {safePage} of {totalPages}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="min-h-[36px] px-3 rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] font-semibold disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="min-h-[36px] px-3 rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] font-semibold disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
