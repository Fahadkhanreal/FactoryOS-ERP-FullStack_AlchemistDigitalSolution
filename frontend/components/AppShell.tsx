'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Boxes,
  ClipboardCheck,
  Factory,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ROLE_HOME, ROLE_LABELS, UserRole } from '@/lib/types';
import { LoadingSkeleton } from './States';

interface NavLink {
  href: string;
  label: string;
  roles: UserRole[];
  icon: React.ReactNode;
}

const NAV_LINKS: NavLink[] = [
  {
    href: '/dashboard/worker',
    label: 'Dashboard',
    roles: ['worker'],
    icon: <LayoutDashboard className="w-4 h-4" />,
  },
  {
    href: '/dashboard/supervisor',
    label: 'Dashboard',
    roles: ['supervisor'],
    icon: <ClipboardCheck className="w-4 h-4" />,
  },
  {
    href: '/dashboard/qc',
    label: 'Dashboard',
    roles: ['qc_inspector'],
    icon: <ShieldAlert className="w-4 h-4" />,
  },
  {
    href: '/dashboard/inventory',
    label: 'Dashboard',
    roles: ['inventory_manager'],
    icon: <Boxes className="w-4 h-4" />,
  },
  {
    href: '/dashboard/dept-head',
    label: 'Dashboard',
    roles: ['dept_head'],
    icon: <Factory className="w-4 h-4" />,
  },
  {
    href: '/dashboard/plant-manager',
    label: 'Dashboard',
    roles: ['plant_manager'],
    icon: <Gauge className="w-4 h-4" />,
  },
  {
    href: '/dashboard/ceo',
    label: 'Dashboard',
    roles: ['ceo'],
    icon: <LayoutDashboard className="w-4 h-4" />,
  },
  {
    href: '/admin/users-setup',
    label: 'Users & Factory Setup',
    roles: ['ceo'],
    icon: <Users className="w-4 h-4" />,
  },
  {
    href: '/admin/audit-logs',
    label: 'Audit Logs',
    roles: ['ceo'],
    icon: <FileText className="w-4 h-4" />,
  },
];

const SHORT_ROLE: Record<UserRole, string> = {
  worker: 'Worker',
  supervisor: 'Line Supervisor',
  qc_inspector: 'QC Inspector',
  inventory_manager: 'Inventory Manager',
  dept_head: 'Department Head',
  plant_manager: 'Plant Manager',
  ceo: 'Admin / CEO',
};

export function AppShell({
  title,
  allowedRoles,
  children,
}: {
  title: string;
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, db, loading, logout, resetDemo } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const pathname = usePathname();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    setDrawerOpen(false);
    setAlertsOpen(false);
  }, [pathname]);

  const alerts = useMemo(() => {
    if (!db || !user) return { lowStock: [], openEscalations: [] };
    if (user.role === 'worker' || user.role === 'supervisor') {
      return { lowStock: [], openEscalations: [] };
    }
    if (user.role === 'dept_head') {
      const openEscalations = db.escalations.filter(
        (e) => e.status === 'open' && e.department_id === user.department_id
      );
      return { lowStock: [], openEscalations };
    }
    const lowStock = db.inventory.filter((i) => i.current_qty <= i.reorder_level);
    const openEscalations = db.escalations.filter((e) => e.status === 'open');
    return { lowStock, openEscalations };
  }, [db, user]);

  const totalAlerts = alerts.lowStock.length + alerts.openEscalations.length;

  const deptName = useMemo(() => {
    if (!db || !user?.department_id) return 'All Departments';
    return db.departments.find((d) => d.id === user.department_id)?.name ?? 'Factory';
  }, [db, user]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#EEF0F2] p-4 sm:p-6 max-w-[1280px] mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user || !db) {
    return null;
  }

  const isAuthorized = allowedRoles.includes(user.role);
  const visibleLinks = NAV_LINKS.filter((l) => l.roles.includes(user.role));

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const handleReset = async () => {
    await resetDemo();
    showToast('Demo data reset', 'success');
  };

  const scopeLine = user.line_name ? `${deptName}, ${user.line_name}` : deptName;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1F2D3A] text-white p-4">
      <div className="flex items-center justify-between mb-6">
        <div className="font-heading font-bold text-[24px] leading-none">
          Factory
          <span className="inline-block bg-[#F2B705] text-[#17212B] ml-1.5 px-1.5">OS</span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center text-white/80 hover:text-white rounded-[6px]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {visibleLinks.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 px-3 min-h-[40px] rounded-[6px] text-[14px] font-medium transition-colors ${
                active ? 'bg-white/15 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="pt-3 border-t border-white/20 text-[14px] space-y-1">
        <div className="font-semibold text-white">{user.full_name}</div>
        <div className="text-white/90 text-[13px]">{SHORT_ROLE[user.role]}</div>
        <div className="text-white/75 text-[13px]">{scopeLine}</div>
        <button
          type="button"
          onClick={handleReset}
          className="mt-2 text-[13px] text-white/90 hover:text-white underline min-h-[32px] text-left"
        >
          Reset demo data
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#EEF0F2] text-[#17212B]">
      {/* Fixed Desktop Sidebar (240px from 1024px) */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-[240px] flex-col z-40 print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer (256px below 1024px) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/50"
          onClick={() => setDrawerOpen(false)}
        >
          <aside className="w-[256px] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="lg:pl-[240px] min-h-screen flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-[#D5DAE0] px-3 sm:px-6 h-16 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[6px] border border-[#D5DAE0] text-[#17212B] hover:bg-[#EEF0F2]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-heading text-[20px] sm:text-[24px] font-bold text-[#17212B] truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setAlertsOpen((v) => !v)}
              aria-label="Alerts"
              className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[6px] border border-[#D5DAE0] text-[#17212B] hover:bg-[#EEF0F2]"
            >
              <Bell className="w-4 h-4" />
              {totalAlerts > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 text-[11px] font-semibold rounded-full bg-[#E34948] text-white">
                  {totalAlerts}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-[6px] border border-[#D5DAE0] text-[14px] font-semibold text-[#17212B] hover:bg-[#EEF0F2] flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Log out</span>
            </button>

            {alertsOpen && (
              <div className="absolute right-0 top-12 w-72 max-w-[calc(100vw-1.5rem)] bg-white border border-[#D5DAE0] rounded-[8px] shadow-lg p-3 z-40">
                {totalAlerts === 0 ? (
                  <p className="text-[14px] text-[#5B6875]">No alerts right now.</p>
                ) : (
                  <div className="divide-y divide-[#D5DAE0] max-h-64 overflow-y-auto text-[13px]">
                    {alerts.lowStock.map((item) => (
                      <div key={item.id} className="py-2">
                        <div className="font-semibold text-[#17212B]">Low stock: {item.name}</div>
                        <div className="text-[#5B6875]">
                          {item.current_qty} {item.unit} left (reorder {item.reorder_level})
                        </div>
                      </div>
                    ))}
                    {alerts.openEscalations.map((esc) => (
                      <div key={esc.id} className="py-2">
                        <div className="font-semibold text-[#17212B]">
                          {esc.line_name}: {esc.type.replace('_', ' ')}
                        </div>
                        <div className="text-[#5B6875]">{esc.description}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto p-[12px] sm:p-[24px] space-y-[16px]">
          {!isAuthorized ? (
            <div className="bg-white border border-[#D5DAE0] rounded-[8px] p-8 max-w-md mx-auto mt-6 text-center space-y-3">
              <h2 className="font-heading text-[20px] font-bold text-[#17212B]">
                403: Not allowed
              </h2>
              <p className="text-[14px] text-[#5B6875]">
                Your role ({ROLE_LABELS[user.role]}) cannot access this dashboard.
              </p>
              <Link
                href={ROLE_HOME[user.role]}
                className="inline-flex items-center justify-center px-4 min-h-[40px] rounded-[6px] bg-[#F2B705] text-[#17212B] font-semibold text-[14px]"
              >
                Go to my dashboard
              </Link>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
