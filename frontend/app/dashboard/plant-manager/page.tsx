'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Operations } from '@/components/Operations';

export default function PlantManagerDashboardPage() {
  return (
    <AppShell title="Plant overview" allowedRoles={['plant_manager']}>
      <Operations canCreate={false} />
    </AppShell>
  );
}
