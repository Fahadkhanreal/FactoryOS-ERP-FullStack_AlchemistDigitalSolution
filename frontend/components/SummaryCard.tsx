'use client';

import React from 'react';

export function SummaryCard({
  label,
  value,
  subtext,
  accent = 'neutral',
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: 'neutral' | 'blue' | 'amber' | 'red' | 'green';
  icon?: React.ReactNode;
}) {
  const borderAccent =
    accent === 'blue'
      ? 'border-t-2 border-t-[#2A78D6]'
      : accent === 'amber'
        ? 'border-t-2 border-t-[#F2B705]'
        : accent === 'red'
          ? 'border-t-2 border-t-[#E34948]'
          : accent === 'green'
            ? 'border-t-2 border-t-emerald-600'
            : 'border-t-2 border-t-slate-400';

  return (
    <div className={`bg-white border border-slate-200 ${borderAccent} rounded-md p-4 flex flex-col justify-between`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-2 font-heading text-2xl font-bold text-slate-900 tabular-nums">
        {value}
      </div>
      {subtext && <p className="text-xs text-slate-500 mt-1">{subtext}</p>}
    </div>
  );
}
