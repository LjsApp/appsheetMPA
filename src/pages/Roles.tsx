import { useState } from 'react';
import { PageHeader, Button } from '@/components/ui';
import { useRoles, useSaveRole } from '@/hooks/useData';
import { Loader2, Plus, Pencil, Shield, X, CheckSquare, Square } from 'lucide-react';
import type { Role } from '@/types';
import { toast } from '@/store/toastStore';
import { generateId } from '@/lib/utils';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

const ALL_PAGES = [
  { label: 'Dashboard Umum', path: '/' },
  { label: 'Customers', path: '/customers' },
  { label: 'Vendors', path: '/vendors' },
  { label: 'Products', path: '/products' },
  { label: 'Inquiries', path: '/inquiries' },
  { label: 'Neraca', path: '/neraca' },
  { label: 'Quotation', path: '/quotations' },
  { label: 'PO In', path: '/po-in' },
  { label: 'PO Out', path: '/po' },
  { label: 'Internal Letter', path: '/internal-letters' },
  { label: 'Surat Jalan', path: '/surat-jalan' },
  { label: 'Invoice', path: '/invoices' },
  { label: 'Belanja Dapur', path: '/belanja-dapur' },
  { label: 'Belanja Proyek', path: '/belanja-proyek' },
  { label: 'Manajemen Perusahaan', path: '/settings/company' },
  { label: 'Manajemen Pegawai', path: '/settings/users' },
  { label: 'Hak Akses / Role', path: '/settings/roles' },
  { label: 'Pengaturan Dokumen', path: '/settings/documents' },
];

const SUPER_ADMIN_ONLY_PATHS = ['/settings/users', '/settings/roles', '/settings/documents'];
const SELECTABLE_PAGES = ALL_PAGES.filter(p => !SUPER_ADMIN_ONLY_PATHS.includes(p.path));

const isTruthyFlag = (val: unknown) => val === true || val === 'TRUE' || val === 'true';
const isRoleSuperAdmin = (role?: Partial<Role> | null) =>
  Boolean(role && (role.id === 'ROLE-SUPERADMIN' || isTruthyFlag(role.is_super_admin)));

export default function Roles() {
  const { data: roles = [], isLoading, refetch } = useRoles();
  const saveRole = useSaveRole();

  const online = useOnlineStatus();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Partial<Role> | null>(null);
  const [roleName, setRoleName] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const isEditingSuperAdmin = isRoleSuperAdmin(editingRole);

  const openNew = () => {
    setEditingRole(null);
    setRoleName('');
    setStatus('Active');
    setSelectedPaths([]);
    setIsModalOpen(true);
  };

  const openEdit = (role: Role) => {
    const superAdmin = isRoleSuperAdmin(role);
    setEditingRole(role);
    setRoleName(role.role_name);
    setStatus(superAdmin ? 'Active' : (role.status === 'Inactive' ? 'Inactive' : 'Active'));
    if (superAdmin) {
      setSelectedPaths(ALL_PAGES.map(p => p.path));
    } else {
      try {
        const parsed = JSON.parse(role.permissions || '[]');
        setSelectedPaths(
          Array.isArray(parsed)
            ? parsed.filter((p: string) => !SUPER_ADMIN_ONLY_PATHS.includes(p))
            : []
        );
      } catch {
        setSelectedPaths([]);
      }
    }
    setIsModalOpen(true);
  };

  const togglePath = (path: string) => {
    if (isEditingSuperAdmin) return;
    setSelectedPaths(prev =>
      prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]
    );
  };

  const handleSave = async () => {
    if (!roleName.trim()) {
      toast.error('Nama role wajib diisi');
      return;
    }
    setIsSaving(true);
    try {
      const cleanPaths = selectedPaths.filter(p => !SUPER_ADMIN_ONLY_PATHS.includes(p));
      const payload: Partial<Role> = {
        ...(editingRole?.id ? { id: editingRole.id } : { id: generateId('ROLE'), created_date: new Date().toISOString() }),
        role_name: roleName.trim(),
        is_super_admin: isEditingSuperAdmin,
        status: isEditingSuperAdmin ? 'Active' : status,
        permissions: isEditingSuperAdmin
          ? JSON.stringify(ALL_PAGES.map(p => p.path))
          : JSON.stringify(cleanPaths),
      };
      await saveRole.mutateAsync(payload);
      setIsModalOpen(false);
      toast.success(editingRole ? 'Role berhasil diperbarui' : 'Role berhasil ditambahkan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan role');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Role & Hak Akses"
        subtitle={`${roles.length} role terdaftar`}
        action={
          <Button onClick={openNew} requiresConnection className="gap-2">
            <Plus className="w-4 h-4" />
            Tambah Role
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
        ) : roles.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-gray-500">
            Belum ada role
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 font-medium border-b border-gray-200">
              <tr>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Nama Role</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Tipe</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Status</th>
                <th className="px-6 py-4 text-xs uppercase tracking-wide">Hak Akses</th>
                <th className="px-6 py-4 text-right text-xs uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {roles.map(role => {
                const superAdmin = isRoleSuperAdmin(role);
                const displayStatus = superAdmin ? 'Active' : (role.status || 'Active');
                let perms: string[] = [];
                try { perms = JSON.parse(role.permissions || '[]'); } catch {}
                const visiblePerms = perms.filter(p => !SUPER_ADMIN_ONLY_PATHS.includes(p));
                return (
                  <tr key={role.id} className="hover:bg-gray-50/50">
                    <td className="px-6 py-4 font-semibold text-gray-900">
                      <div className="flex items-center gap-2">
                        <Shield className="w-4 h-4 text-blue-500 shrink-0" />
                        <span>{role.role_name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {superAdmin ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">Super Admin</span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">Terbatas</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${displayStatus === 'Active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                        {displayStatus}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {superAdmin ? (
                        <span className="text-xs text-gray-500 italic">Semua halaman</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {visiblePerms.map(p => {
                            const page = SELECTABLE_PAGES.find(pg => pg.path === p);
                            return (
                              <span key={p} className="px-1.5 py-0.5 bg-gray-100 text-gray-600 text-xs rounded">
                                {page?.label || p}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEdit(role)} className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded" title="Edit Role">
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
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg flex flex-col max-h-[90vh]">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-base font-semibold text-gray-900">{editingRole ? 'Edit Role' : 'Tambah Role'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 hover:bg-gray-100 rounded-full">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Nama Role</label>
                <input
                  value={roleName}
                  onChange={e => setRoleName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
                  placeholder="contoh: Purchasing, Admin Gudang"
                />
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

              {isEditingSuperAdmin && (
                <div>
                  <label className="flex items-center gap-3 p-3 border rounded-lg bg-gray-50 cursor-not-allowed opacity-75">
                    <input
                      type="checkbox"
                      checked
                      disabled
                      className="w-4 h-4 text-amber-600 rounded cursor-not-allowed"
                    />
                    <div>
                      <div className="text-sm font-medium text-gray-900">Super Admin (akses penuh)</div>
                      <div className="text-xs text-gray-500">Dapat mengakses semua halaman tanpa pembatasan</div>
                    </div>
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  {isEditingSuperAdmin ? 'Hak Akses Halaman (Penuh - Terkunci)' : 'Pilih Akses Halaman'}
                </label>
                <div className={`space-y-1 border border-gray-200 rounded-lg p-3 max-h-64 overflow-y-auto ${isEditingSuperAdmin ? 'bg-gray-50 opacity-75' : ''}`}>
                  {(isEditingSuperAdmin ? ALL_PAGES : SELECTABLE_PAGES).map(page => {
                    const checked = isEditingSuperAdmin ? true : selectedPaths.includes(page.path);
                    return (
                      <label
                        key={page.path}
                        className={`flex items-center gap-3 py-1.5 px-2 rounded ${isEditingSuperAdmin ? 'cursor-not-allowed' : 'hover:bg-gray-50 cursor-pointer'}`}
                      >
                        {checked ? (
                          <CheckSquare className={`w-4 h-4 flex-shrink-0 ${isEditingSuperAdmin ? 'text-blue-400' : 'text-blue-600'}`} />
                        ) : (
                          <Square className="w-4 h-4 text-gray-300 flex-shrink-0" />
                        )}
                        <input
                          type="checkbox"
                          className="hidden"
                          checked={checked}
                          disabled={isEditingSuperAdmin}
                          onChange={() => togglePath(page.path)}
                        />
                        <span className="text-sm text-gray-700">{page.label}</span>
                      </label>
                    );
                  })}
                </div>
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
