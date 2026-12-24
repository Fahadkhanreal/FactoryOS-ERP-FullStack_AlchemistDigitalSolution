'use client';

import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { OrderStatus } from '@/lib/types';

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Loading content">
      <div className="bg-white border border-[#D5DAE0] rounded-[8px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D5DAE0]">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-4 space-y-2">
            <div className="h-3.5 w-20 bg-[#D5DAE0] rounded" />
            <div className="h-7 w-16 bg-[#D5DAE0] rounded" />
            <div className="h-3 w-24 bg-[#EEF0F2] rounded" />
          </div>
        ))}
      </div>
      <div className="bg-white border border-[#D5DAE0] rounded-[8px] p-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-10 bg-[#EEF0F2] rounded" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-[#D5DAE0] rounded-[8px] p-8 text-center flex flex-col items-center justify-center">
      <div className="w-10 h-10 rounded-[6px] bg-[#EEF0F2] flex items-center justify-center text-[#5B6875] mb-3">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="font-heading text-[16px] font-semibold text-[#17212B]">{title}</h3>
      {description && <p className="text-[14px] text-[#5B6875] mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="bg-[#FDE4E4] text-[#9B1C1C] rounded-[4px] p-2.5 text-[14px] flex items-start gap-2.5"
    >
      <AlertTriangle className="w-4 h-4 text-[#9B1C1C] shrink-0 mt-0.5" />
      <span className="flex-1">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold underline hover:no-underline px-1"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

const ORDER_STATUS_META: Record<OrderStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-[#EEF0F2] text-[#17212B]' },
  assigned: { label: 'Assigned', cls: 'bg-[#EEF0F2] text-[#17212B]' },
  submitted: { label: 'Pending supervisor review', cls: 'bg-[#FFF0C2] text-[#6B4A00]' },
  supervisor_approved: { label: 'Approved', cls: 'bg-[#E3F4E3] text-[#17621A]' },
  qc_passed: { label: 'QC passed', cls: 'bg-[#E3F4E3] text-[#17621A]' },
  in_stock: { label: 'QC passed', cls: 'bg-[#E3F4E3] text-[#17621A]' },
  rework: { label: 'Hold for rework', cls: 'bg-[#FFF0C2] text-[#6B4A00]' },
  rejected: { label: 'Rejected', cls: 'bg-[#FDE4E4] text-[#9B1C1C]' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${meta.cls}`}
    >
      {meta.label}
    </span>
  );
}
