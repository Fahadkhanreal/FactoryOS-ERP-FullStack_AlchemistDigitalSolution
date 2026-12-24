'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Modal } from '@/components/Modal';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ProductSku, ROLE_LABELS, User, UserRole } from '@/lib/types';

export default function AdminUsersSetupPage() {
  const { user, db, refreshDb } = useAuth();
  const { showToast } = useToast();

  // User Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editUserId, setEditUserId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('worker');
  const [deptId, setDeptId] = useState<string>('');
  const [lineName, setLineName] = useState<string>('');
  const [shift, setShift] = useState<User['shift']>('Morning (06:00-14:00)');
  const [isActive, setIsActive] = useState(true);

  // Dept & Line inline forms
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [newLineName, setNewLineName] = useState('');
  const [newLineDeptId, setNewLineDeptId] = useState('');

  // SKU Modal
  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [editSkuId, setEditSkuId] = useState<string | undefined>(undefined);
  const [skuCode, setSkuCode] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuUnit, setSkuUnit] = useState('units');
  const [skuTarget, setSkuTarget] = useState('120');
  const [skuDeptId, setSkuDeptId] = useState('');

  const openUserModal = (u?: User) => {
    if (u) {
      setEditUserId(u.id);
      setFullName(u.full_name);
      setEmail(u.email);
      setPassword('');
      setRole(u.role);
      setDeptId(u.department_id ?? '');
      setLineName(u.line_name ?? '');
      setShift(u.shift);
      setIsActive(u.is_active);
    } else {
      setEditUserId(undefined);
      setFullName('');
      setEmail('');
      setPassword('Factory@123');
      setRole('worker');
      setDeptId(db?.departments[0]?.id ?? '');
      setLineName(db?.lines[0]?.name ?? '');
      setShift('Morning (06:00-14:00)');
      setIsActive(true);
    }
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await api.upsertUser(user.id, {
        id: editUserId,
        full_name: fullName,
        email,
        password: !editUserId && password.trim() ? password.trim() : undefined,
        role,
        department_id: deptId || null,
        line_name: lineName || null,
        shift,
        is_active: isActive,
      });
      await refreshDb();
      showToast(editUserId ? 'User updated' : 'User created', 'success');
      setUserModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save user', 'error');
    }
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await api.createDepartment(user.id, { name: newDeptName, description: newDeptDesc });
      await refreshDb();
      setNewDeptName('');
      setNewDeptDesc('');
      showToast('Department added', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add department', 'error');
    }
  };

  const handleAddLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await api.createLine(user.id, {
        name: newLineName,
        department_id: newLineDeptId || db?.departments[0]?.id || '',
      });
      await refreshDb();
      setNewLineName('');
      showToast('Production line added', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add line', 'error');
    }
  };

  const openSkuModal = (s?: ProductSku) => {
    if (s) {
      setEditSkuId(s.id);
      setSkuCode(s.sku_code);
      setSkuName(s.name);
      setSkuUnit(s.unit_name);
      setSkuTarget(String(s.default_daily_target));
      setSkuDeptId(s.department_id);
    } else {
      setEditSkuId(undefined);
      setSkuCode('');
      setSkuName('');
      setSkuUnit('units');
      setSkuTarget('120');
      setSkuDeptId(db?.departments[0]?.id ?? '');
    }
    setSkuModalOpen(true);
  };

  const handleSaveSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await api.upsertProductSku(user.id, {
        id: editSkuId,
        sku_code: skuCode,
        name: skuName,
        unit_name: skuUnit,
        default_daily_target: Number(skuTarget),
        department_id: skuDeptId,
      });
      await refreshDb();
      showToast(editSkuId ? 'Product SKU updated' : 'Product SKU created', 'success');
      setSkuModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save SKU', 'error');
    }
  };

  return (
    <AppShell title="Users & factory setup" allowedRoles={['ceo']}>
      {db && (
        <div className="space-y-[16px]">
          {/* Users Panel */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Factory users ({db.users.length})
              </h2>
              <button
                type="button"
                onClick={() => openUserModal()}
                className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
              >
                Add user
              </button>
            </div>
            <div className="p-4">
              <div className="hidden md:block max-h-[448px] overflow-y-auto">
                <table className="w-full text-[14px] text-left">
                  <thead className="border-b border-[#D5DAE0] text-[#5B6875]">
                    <tr>
                      <th className="py-2.5 pr-3 font-medium">Name</th>
                      <th className="py-2.5 px-3 font-medium">Email</th>
                      <th className="py-2.5 px-3 font-medium">Role</th>
                      <th className="py-2.5 px-3 font-medium">Dept / Line</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5DAE0]">
                    {db.users.map((u) => {
                      const dept = db.departments.find((d) => d.id === u.department_id);
                      return (
                        <tr key={u.id}>
                          <td className="py-3 pr-3 font-medium text-[#17212B]">{u.full_name}</td>
                          <td className="py-3 px-3 text-[#5B6875]">{u.email}</td>
                          <td className="py-3 px-3">{ROLE_LABELS[u.role]}</td>
                          <td className="py-3 px-3 text-[#5B6875]">
                            {dept?.name ?? 'All'} {u.line_name ? `· ${u.line_name}` : ''}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex rounded-[4px] px-2 py-[2px] text-[12px] font-semibold ${
                                u.is_active
                                  ? 'bg-[#E3F4E3] text-[#17621A]'
                                  : 'bg-[#FDE4E4] text-[#9B1C1C]'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => openUserModal(u)}
                              className="min-h-[36px] px-3 rounded-[6px] border border-[#D5DAE0] bg-white hover:bg-[#EEF0F2] text-[13px] font-semibold"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {db.users.map((u) => (
                  <div
                    key={u.id}
                    className="border border-[#D5DAE0] rounded-[6px] p-3 space-y-1.5 text-[14px]"
                  >
                    <div className="flex justify-between">
                      <span className="font-medium text-[#17212B]">{u.full_name}</span>
                      <span className="text-[12px] text-[#5B6875]">{ROLE_LABELS[u.role]}</span>
                    </div>
                    <div className="text-[12px] text-[#5B6875]">{u.email}</div>
                    <button
                      type="button"
                      onClick={() => openUserModal(u)}
                      className="w-full min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[14px] font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Departments & Lines */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Departments ({db.departments.length})
                </h2>
              </div>
              <div className="p-4 space-y-4">
                <div className="divide-y divide-[#D5DAE0]">
                  {db.departments.map((d) => (
                    <div key={d.id} className="py-2 text-[14px]">
                      <div className="font-medium text-[#17212B]">{d.name}</div>
                      <div className="text-[12px] text-[#5B6875]">{d.description}</div>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddDept} className="space-y-2 pt-2 border-t border-[#D5DAE0]">
                  <input
                    type="text"
                    required
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="New department name"
                    className="w-full min-h-[40px] px-3 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                  <input
                    type="text"
                    value={newDeptDesc}
                    onChange={(e) => setNewDeptDesc(e.target.value)}
                    placeholder="Description"
                    className="w-full min-h-[40px] px-3 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-[6px] bg-[#1F2D3A] text-white text-[14px] font-semibold"
                  >
                    Add department
                  </button>
                </form>
              </div>
            </section>

            <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
              <div className="px-4 py-3 border-b border-[#D5DAE0]">
                <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                  Production lines ({db.lines.length})
                </h2>
              </div>
              <div className="p-4 space-y-4">
                <div className="divide-y divide-[#D5DAE0]">
                  {db.lines.map((l) => {
                    const dept = db.departments.find((d) => d.id === l.department_id);
                    return (
                      <div key={l.id} className="py-2 text-[14px] flex justify-between">
                        <span className="font-medium text-[#17212B]">{l.name}</span>
                        <span className="text-[12px] text-[#5B6875]">{dept?.name}</span>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={handleAddLine} className="space-y-2 pt-2 border-t border-[#D5DAE0]">
                  <input
                    type="text"
                    required
                    value={newLineName}
                    onChange={(e) => setNewLineName(e.target.value)}
                    placeholder="New line name"
                    className="w-full min-h-[40px] px-3 border border-[#D5DAE0] rounded-[6px] text-[14px]"
                  />
                  <select
                    value={newLineDeptId || db.departments[0]?.id || ''}
                    onChange={(e) => setNewLineDeptId(e.target.value)}
                    className="w-full min-h-[40px] px-3 border border-[#D5DAE0] rounded-[6px] text-[14px] bg-white"
                  >
                    {db.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-[6px] bg-[#1F2D3A] text-white text-[14px] font-semibold"
                  >
                    Add line
                  </button>
                </form>
              </div>
            </section>
          </div>

          {/* Master Products / SKUs */}
          <section className="bg-white border border-[#D5DAE0] rounded-[8px]">
            <div className="px-4 py-3 border-b border-[#D5DAE0] flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-[18px] font-semibold text-[#17212B]">
                Products & SKUs ({db.products.length})
              </h2>
              <button
                type="button"
                onClick={() => openSkuModal()}
                className="min-h-[40px] px-4 rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
              >
                Add SKU
              </button>
            </div>
            <div className="p-4 divide-y divide-[#D5DAE0]">
              {db.products.map((p) => {
                const dept = db.departments.find((d) => d.id === p.department_id);
                return (
                  <div
                    key={p.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[14px]"
                  >
                    <div>
                      <span className="font-medium text-[#17212B]">{p.sku_code}</span> · {p.name}
                      <div className="text-[12px] text-[#5B6875]">
                        {dept?.name} · Daily target: {p.default_daily_target} {p.unit_name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openSkuModal(p)}
                      className="min-h-[36px] px-3 rounded-[6px] border border-[#D5DAE0] bg-white hover:bg-[#EEF0F2] text-[13px] font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editUserId ? 'Edit user' : 'Create user'}
      >
        <form onSubmit={handleSaveUser} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Full name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          {!editUserId && (
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">
                Password (min 6 characters)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Factory@123"
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">
                Department
              </label>
              <select
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
              >
                <option value="">All / None</option>
                {db?.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">Line</label>
              <select
                value={lineName}
                onChange={(e) => setLineName(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
              >
                <option value="">None</option>
                {db?.lines.map((l) => (
                  <option key={l.id} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">Shift</label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as User['shift'])}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
              >
                <option value="Morning (06:00-14:00)">Morning</option>
                <option value="Afternoon (14:00-22:00)">Evening</option>
                <option value="Night (22:00-06:00)">Night</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 min-h-[40px] text-[14px]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4"
            />
            <span>Account active</span>
          </label>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
            >
              Save user
            </button>
          </div>
        </form>
      </Modal>

      {/* SKU Modal */}
      <Modal
        open={skuModalOpen}
        onClose={() => setSkuModalOpen(false)}
        title={editSkuId ? 'Edit SKU' : 'Create SKU'}
      >
        <form onSubmit={handleSaveSku} className="space-y-3">
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">SKU code</label>
            <input
              type="text"
              required
              value={skuCode}
              onChange={(e) => setSkuCode(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Product name
            </label>
            <input
              type="text"
              required
              value={skuName}
              onChange={(e) => setSkuName(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">Unit</label>
              <input
                type="text"
                required
                value={skuUnit}
                onChange={(e) => setSkuUnit(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#17212B] mb-1">
                Daily target
              </label>
              <input
                type="number"
                min={1}
                required
                value={skuTarget}
                onChange={(e) => setSkuTarget(e.target.value)}
                className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#17212B] mb-1">
              Department
            </label>
            <select
              value={skuDeptId}
              onChange={(e) => setSkuDeptId(e.target.value)}
              className="w-full min-h-[42px] px-3 border border-[#D5DAE0] rounded-[6px] bg-white"
            >
              {db?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSkuModalOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D5DAE0] bg-white text-[#17212B] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-[6px] bg-[#F2B705] hover:bg-[#e0a904] text-[#17212B] text-[14px] font-semibold"
            >
              Save SKU
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
