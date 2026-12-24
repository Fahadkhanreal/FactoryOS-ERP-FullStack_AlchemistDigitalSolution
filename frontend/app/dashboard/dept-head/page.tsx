'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Operations } from '@/components/Operations';
import { useAuth } from '@/lib/auth-context';

export default function DeptHeadDashboardPage() {
  const { user, db } = useAuth();
  const deptName =
    db?.departments.find((d) => d.id === user?.department_id)?.name ?? 'Assembly';

  return (
    <AppShell title={`${deptName} department`} allowedRoles={['dept_head']}>
      <Operations deptId={user?.department_id ?? 'dept-asm'} canCreate />
    </AppShell>
  );
}
