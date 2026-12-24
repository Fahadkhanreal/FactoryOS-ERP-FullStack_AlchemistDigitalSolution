'use client';

import React from 'react';
import { OrderStatus } from '@/lib/types';

export function BatchProgressStrip({ status }: { status: OrderStatus }) {
  const blocks = [0, 1, 2, 3, 4];

  const getBlockColor = (idx: number): string => {
    if (status === 'rework') {
      return idx === 0 ? 'bg-[#F2B705]' : 'bg-[#D5DAE0]';
    }
    if (status === 'rejected') {
      if (idx < 3) return 'bg-[#1F2D3A]';
      if (idx === 3) return 'bg-[#E34948]';
      return 'bg-[#D5DAE0]';
    }
    const filledCount =
      status === 'open'
        ? 0
        : status === 'assigned'
          ? 1
          : status === 'submitted'
            ? 2
            : status === 'supervisor_approved'
              ? 3
              : 5; // qc_passed | in_stock
    return idx < filledCount ? 'bg-[#1F2D3A]' : 'bg-[#D5DAE0]';
  };

  return (
    <div className="inline-flex items-center gap-[2px]" aria-label={`Progress: ${status}`}>
      {blocks.map((idx) => (
        <span
          key={idx}
          className={`w-[16px] h-[10px] -skew-x-12 block ${getBlockColor(idx)}`}
        />
      ))}
    </div>
  );
}
