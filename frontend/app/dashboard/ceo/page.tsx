'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Operations } from '@/components/Operations';

export default function CeoDashboardPage() {
  return (
    <AppShell title="Executive overview" allowedRoles={['ceo']}>
      <Operations canCreate showAdminLinks />
    </AppShell>
  );
}
