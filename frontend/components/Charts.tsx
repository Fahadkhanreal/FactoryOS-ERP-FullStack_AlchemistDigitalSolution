'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TargetActualPoint {
  label: string;
  target: number;
  actual: number;
}

export interface DefectTrendPoint {
  label: string;
  defects: number;
  passRate: number;
}

export interface DefectReasonPoint {
  reason: string;
  count: number;
}

export interface StockLevelPoint {
  name: string;
  qty: number;
  reorder: number;
}

export function TargetVsActualChart({
  data,
  title = 'Target vs. Actual Output',
}: {
  data: TargetActualPoint[];
  title?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-md p-4">
      <h3 className="font-heading text-base font-semibold text-slate-900 mb-3">{title}</h3>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="target" name="Target" fill="#94A3B8" radius={[3, 3, 0, 0]} />
            <Bar dataKey="actual" name="Actual Output" fill="#2A78D6" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DefectTrendChart({
  data,
  title = 'Defect Trend (Units)',
}: {
  data: DefectTrendPoint[];
  title?: string;
}) {
  return (
    <div className="bg-white border border-[#D5DAE0] rounded-[8px] p-4">
      <h3 className="font-heading text-base font-semibold text-[#17212B] mb-3">{title}</h3>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
              name="Defective Units"
              fill="#E34948"
              barSize={28}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DefectsByReasonChart({ data }: { data: DefectReasonPoint[] }) {
  return (
    <div className="bg-white border border-slate-200 rounded-md p-4">
      <h3 className="font-heading text-base font-semibold text-slate-900 mb-3">
        Defects by Reason
      </h3>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis type="number" tick={{ fontSize: 12, fill: '#475569' }} />
            <YAxis type="category" dataKey="reason" width={110} tick={{ fontSize: 12, fill: '#475569' }} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                fontSize: '12px',
              }}
            />
            <Bar dataKey="count" name="Defective Units" fill="#E34948" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function StockLevelsChart({ data }: { data: StockLevelPoint[] }) {
  return (
    <div className="bg-white border border-slate-200 rounded-md p-4">
      <h3 className="font-heading text-base font-semibold text-slate-900 mb-3">
        Raw Material Stock vs. Reorder Level
      </h3>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="qty" name="Current Stock" radius={[3, 3, 0, 0]}>
              {data.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.qty <= entry.reorder ? '#E34948' : '#2A78D6'}
                />
              ))}
            </Bar>
            <Bar dataKey="reorder" name="Reorder Level" fill="#94A3B8" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
