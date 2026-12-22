import { useState } from 'react';
import { PageHeader, Button } from '@/components/ui';
import { useUsers, useSaveUser, useRoles, useRevokeUserSessions } from '@/hooks/useData';
import { Loader2, Plus, Pencil, UserCircle, X, ShieldOff } from 'lucide-react';
import type { AppUser, Role } from '@/types';
import {
  formatIndonesianPhone,
  isValidEmail,
  isValidIndonesianPhone,
  normalizeIndonesianPhoneDigits,
  toIndonesianPhoneStorage,
  generateId,
} from '@/lib/utils';
import { toast } from '@/store/toastStore';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

const isTruthyFlag = (val: unknown) => val === true || val === 'TRUE' || val === 'true';

const isRoleSuperAdmin = (role?: Role) =>
  Boolean(role && (role.id === 'ROLE-SUPERADMIN' || isTruthyFlag(role.is_super_admin)));

export default function Users() {
  const { data: users = [], isLoading, refetch } = useUsers();
  const { data: roles = [] } = useRoles();
  const saveUser = useSaveUser();
  const revokeSessions = useRevokeUserSessions();

  const online = useOnlineStatus();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Partial<AppUser> | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [position, setPosition] = useState('');
  const [roleId, setRoleId] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [isSaving, setIsSaving] = useState(false);

  const isUserSuperAdmin = (u: Partial<AppUser> | null) => {
    if (!u) return false;
    if (u.id === 'USR-SUPERADMIN') return true;
    const userRole = roles.find(r => r.id === u.role_id);
    return isRoleSuperAdmin(userRole);
  };

  const isEditingSuperAdmin = isUserSuperAdmin(editingUser);

  const openNew = () => {
    setEditingUser(null);
    setName(''); setEmail(''); setPhone(''); setPassword(''); setPosition(''); setRoleId(''); setStatus('Active');
    setIsModalOpen(true);
  };

  const openEdit = (user: AppUser) => {
    const superAdmin = isUserSuperAdmin(user);
    setEditingUser(user);
    setName(user.name);
    setEmail(user.email);
    setPhone(normalizeIndonesianPhoneDigits(user.phone));
    setPassword('');
    setPosition(user.position || '');
    setRoleId(user.role_id);
    setStatus(superAdmin ? 'Active' : (user.status === 'Inactive' ? 'Inactive' : 'Active'));
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !email.trim() || !roleId) {
      toast.error('Nama, email, dan role wajib diisi');
      return;
    }
    // Email dipakai sebagai kredensial login, jadi formatnya harus valid.
    if (!isValidEmail(email.trim())) {
      toast.error('Format email tidak valid (contoh: nama@perusahaan.com)');
      return;
    }
    const normalizedPhone = normalizeIndonesianPhoneDigits(phone);
    if (normalizedPhone && !isValidIndonesianPhone(normalizedPhone)) {
      toast.error('Format No HP Indonesia tidak valid (contoh: 081234567890 atau +62 812-3456-7890)');
      return;
    }
    if (!editingUser?.id && !password.trim()) {
      toast.error('Password wajib diisi untuk pegawai baru');
      return;
    }
    if (password.trim() && password.trim().length < 6) {
      toast.error('Password minimal 6 karakter');
      return;
    }

    const selectedRole = roles.find(r => r.id === roleId);
    if (!isEditingSuperAdmin) {
      if (isRoleSuperAdmin(selectedRole)) {
        toast.error('Role Super Admin tidak dapat dipilih');
        return;
      }
      if (selectedRole?.status === 'Inactive') {
        toast.error('Role yang dipilih sedang Inactive dan tidak bisa dipakai');
        return;
      }
    }

    setIsSaving(true);
    try {
      const payload: Partial<AppUser> = {
        ...(editingUser?.id ? { id: editingUser.id } : { id: generateId('USR'), created_date: new Date().toISOString() }),
        name: name.trim(),
        email: email.trim(),
        phone: toIndonesianPhoneStorage(normalizedPhone),
        position: position.trim(),
        role_id: isEditingSuperAdmin ? (editingUser?.role_id || 'ROLE-SUPERADMIN') : roleId,
        role_name: selectedRole?.role_name || editingUser?.role_name || '',
        status: isEditingSuperAdmin ? 'Active' : status,
      };
      if (password.trim()) {
        payload.password = password.trim();
      }
      await saveUser.mutateAsync(payload);
      setIsModalOpen(false);
      toast.success(editingUser ? 'Pegawai berhasil diperbarui' : 'Pegawai berhasil ditambahkan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan pegawai');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRevokeSessions = async (user: AppUser) => {
    if (!confirm(`Keluarkan "${user.name}" dari semua perangkat? Pengguna harus login ulang.`)) return;
    try {
      await revokeSessions.mutateAsync(user.id);
      toast.success('Semua sesi pengguna telah dicabut. Pengguna harus login ulang.');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mencabut sesi pengguna.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Pegawai"
        subtitle={`${users.length} pegawai terdaftar`}
        action={
          <Button onClick={openNew} requiresConnection className="gap-2">
            <Plus className="w-4 h-4" />
            Tambah Pegawai
          </Button>
        }
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {isLoading ? (
          online ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            </div>
          ) : (
            <OfflineState onRetry={refetch} />
          )
        ) : users.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-gray-500">
            Belum ada pegawai
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 font-medium border-b border-gray-200">
              <tr>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Nama</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Email</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">No. HP</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Jabatan</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Role</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Status</th>
                <th className="px-6 py-4 text-right text-xs uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map(user => {
                const userRole = roles.find(r => r.id === user.role_id);
                const superAdmin = isUserSuperAdmin(user);
                const displayStatus = superAdmin ? 'Active' : (user.status || 'Active');
                const isRoleInactive = !superAdmin && userRole?.status === 'Inactive';
                return (
                  <tr key={user.id} className="hover:bg-gray-50/50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <UserCircle className="w-5 h-5 text-gray-400" />
                        <span className="font-medium text-gray-900">{user.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-600">{user.email}</td>
                    <td className="px-6 py-4 text-gray-600 whitespace-nowrap font-mono text-xs">{formatIndonesianPhone(user.phone)}</td>
                    <td className="px-6 py-4 text-gray-700">{user.position || '-'}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                          {userRole?.role_name || user.role_name || user.role_id}
                        </span>
                        {isRoleInactive && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-100 text-red-700">
                            Role Inactive
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${displayStatus === 'Active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                        {displayStatus}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleRevokeSessions(user)}
                          disabled={revokeSessions.isPending}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded disabled:opacity-50"
                          title="Keluarkan dari semua perangkat"
                        >
                          <ShieldOff className="w-4 h-4" />
                        </button>
                        <button onClick={() => openEdit(user)} className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded" title="Edit Pegawai">
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md flex flex-col max-h-[90vh]">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-base font-semibold text-gray-900">{editingUser ? 'Edit Pegawai' : 'Tambah Pegawai'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 hover:bg-gray-100 rounded-full">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Nama Lengkap</label>
                <input value={name} onChange={e => setName(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" placeholder="contoh: Ahmad Santoso" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Email (untuk login)</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" placeholder="ahmad@example.com" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">No. HP (Format Indonesia)</label>
                <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-400">
                  <span className="px-3 py-2 bg-gray-50 text-gray-600 text-sm font-medium border-r border-gray-200 select-none">
                    +62
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={e => setPhone(normalizeIndonesianPhoneDigits(e.target.value))}
                    className="w-full px-3 py-2 text-sm focus:outline-none"
                    placeholder="81234567890"
                    maxLength={13}
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Masukkan nomor setelah +62 (cth: 81234567890 atau tempel 0812...).</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Jabatan</label>
                <input type="text" value={position} onChange={e => setPosition(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" placeholder="contoh: Direktur, Finance, Purchasing" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">
                  Password {editingUser ? <span className="text-gray-400 font-normal">(Kosongkan jika tidak diubah)</span> : <span className="text-red-500">*</span>}
                </label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" placeholder="Minimal 6 karakter" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Role</label>
                <select
                  value={roleId}
                  onChange={e => setRoleId(e.target.value)}
                  disabled={isEditingSuperAdmin}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400 bg-white disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
                >
                  <option value="">-- Pilih Role --</option>
                  {roles.map(r => {
                    const superRole = isRoleSuperAdmin(r);
                    if (superRole && !isEditingSuperAdmin) {
                      return (
                        <option key={r.id} value={r.id} disabled>
                          {r.role_name} (Khusus akun setup)
                        </option>
                      );
                    }
                    const isInactive = r.status === 'Inactive';
                    const isPimpinan = r.role_name?.toLowerCase() === 'pimpinan';
                    const isTaken = isPimpinan && users.some(u => u.role_id === r.id && u.id !== editingUser?.id);
                    const isDisabled = (!isEditingSuperAdmin && isInactive) || isTaken;
                    const suffix = isInactive ? ' (Inactive)' : isTaken ? ' (Sudah dipakai)' : '';
                    return (
                      <option key={r.id} value={r.id} disabled={isDisabled}>
                        {r.role_name}{suffix}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">
                  Status {isEditingSuperAdmin && <span className="text-gray-400 font-normal">(Super Admin selalu Active)</span>}
                </label>
                <select
                  value={isEditingSuperAdmin ? 'Active' : status}
                  onChange={e => setStatus(e.target.value as 'Active' | 'Inactive')}
                  disabled={isEditingSuperAdmin}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400 bg-white disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setIsModalOpen(false)}>Batal</Button>
              <Button onClick={handleSave} requiresConnection disabled={isSaving}>
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Simpan
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
