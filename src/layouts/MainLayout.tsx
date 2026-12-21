import { useState, useMemo, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Users, 
  Building2, 
  Package, 
  FileText,
  FileCheck2,
  Scale,
  Menu,
  ChevronDown,
  FolderOpen,
  ShoppingCart,
  Download,
  Send,
  Receipt,
  LogOut,
  Shield,
  UserCircle,
  ShoppingBag,
  CookingPot,
  DatabaseZap,
  SlidersHorizontal,
  ScrollText,
  X
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { useRoles, useUsers, useNotifications, useDocumentSettings, fetchApi, useLogoutAllDevices } from '@/hooks/useData';
import { isUserAnyVerifier } from '@/lib/documentSettings';
import { unregisterAndroidPushToken } from '@/lib/mobile';
import { toast } from '@/store/toastStore';
import NotificationBell from '@/components/NotificationBell';
import Toaster from '@/components/Toaster';
import ConnectionBanner from '@/components/ConnectionBanner';
import { useIdleLogout } from '@/hooks/useIdleLogout';

// ─── Menu Structure ───────────────────────────────────────────────────────────
type SubItem = { label: string; icon: React.ElementType; path: string };
type GroupItem = { label: string; icon: React.ElementType; children: SubItem[] };
type MenuItem =
  | { label: string; icon: React.ElementType; path: string; group?: never; submenus?: never }
  | { label: string; icon: React.ElementType; path?: never; group?: never; submenus: (SubItem | GroupItem)[] };

const MENU_ITEMS: MenuItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/' },
  { label: 'Customers',  icon: Users,           path: '/customers' },
  { label: 'Vendors',    icon: Building2,        path: '/vendors' },
  { label: 'Products',   icon: Package,          path: '/products' },
  { label: 'Inquiries',  icon: FileText,         path: '/inquiries' },
  { label: 'Neraca',     icon: Scale,            path: '/neraca' },
  { label: 'Verifikasi', icon: FileCheck2,       path: '/verifikasi' },
  {
    label: 'Dokumen',
    icon: FolderOpen,
    submenus: [
      { label: 'Quotation', icon: FileCheck2, path: '/quotations' },
      {
        label: 'Purchase',
        icon: ShoppingCart,
        children: [
          { label: 'PO In', icon: Download, path: '/po-in' },
          { label: 'PO Out',             icon: Send,    path: '/po'    },
        ],
      },
      { label: 'Internal Letter', icon: FileText, path: '/internal-letters' },
      { label: 'Surat Jalan', icon: FileText, path: '/surat-jalan' },
      { label: 'Invoice', icon: Receipt, path: '/invoices' },
    ],
  },
  {
    label: 'Belanja',
    icon: ShoppingBag,
    submenus: [
      { label: 'Belanja Dapur',  icon: CookingPot, path: '/belanja-dapur'  },
      { label: 'Belanja Proyek', icon: ShoppingBag, path: '/belanja-proyek' },
    ],
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function isGroup(item: SubItem | GroupItem): item is GroupItem {
  return 'children' in item;
}

export default function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { data: roles = [] } = useRoles();
  const { data: users = [] } = useUsers();
  const { data: notifications = [] } = useNotifications();
  const { settings: docSettings, isLoading: loadingDocSettings } = useDocumentSettings();
  const logoutAllDevices = useLogoutAllDevices();
  const [initLoading, setInitLoading] = useState(false);

  // Tutup sesi otomatis bila tidak ada aktivitas (keamanan perangkat bersama).
  useIdleLogout();

  const isSuperAdmin = useMemo(() => {
    if (!user) return false;
    if (user.id === 'USR-SUPERADMIN') return true;
    const role = roles.find(r => r.id === user.role_id);
    if (!role) return !!user.is_super_admin;
    return role.id === 'ROLE-SUPERADMIN' || role.is_super_admin === true || role.is_super_admin === 'TRUE' || role.is_super_admin === 'true';
  }, [user, roles]);

  const isVerifier = useMemo(
    () => isUserAnyVerifier(user?.id, docSettings),
    [user?.id, docSettings]
  );

  // Force logout if current user or their role is Inactive
  useEffect(() => {
    if (!user || isSuperAdmin) return;
    const currentUserRecord = users.find(u => u.id === user.id);
    if (currentUserRecord && String(currentUserRecord.status || 'Active').toLowerCase() === 'inactive') {
      void unregisterAndroidPushToken();
      logout();
      toast.error('Akun Anda tidak aktif.');
      navigate('/login', { replace: true });
      return;
    }
    const currentRole = roles.find(r => r.id === (currentUserRecord?.role_id || user.role_id));
    if (currentRole && String(currentRole.status || 'Active').toLowerCase() === 'inactive') {
      void unregisterAndroidPushToken();
      logout();
      toast.error('Role Anda sedang tidak aktif.');
      navigate('/login', { replace: true });
    }
  }, [user, users, roles, isSuperAdmin, logout, navigate]);

  const unreadVerifCount = useMemo(() => {
    if (!isVerifier) return 0;
    return notifications.filter((n) => {
      const isUnread = n.is_read === false || n.is_read === 'FALSE' || n.is_read === 'false';
      if (!isUnread || n.type !== 'verification_request') return false;
      if (n.to_user_id === 'pimpinan') return false;
      const targets = String(n.to_user_id || '').split(',').map(s => s.trim());
      return Boolean(user?.id && targets.includes(user.id));
    }).length;
  }, [notifications, user, isVerifier]);

  // Compute allowed paths for current user
  const allowedPaths = useMemo(() => {
    if (!user) return [];
    if (isSuperAdmin) return null; // null = all allowed
    const role = roles.find(r => r.id === user.role_id);
    if (!role) return [];
    try {
      const parsed = JSON.parse(role.permissions || '[]') as string[];
      return parsed.filter(p => p !== '/settings/users' && p !== '/settings/roles' && p !== '/settings/documents');
    } catch {
      return [];
    }
  }, [user, roles, isSuperAdmin]);

  const canAccess = (path: string) => {
    if (!user) return false;
    if (path === '/verifikasi') return isVerifier;
    if (path === '/settings/users' || path === '/settings/roles' || path === '/settings/documents' || path === '/settings/audit-logs') return isSuperAdmin;
    if (isSuperAdmin) return true; // super admin
    if (allowedPaths === null || allowedPaths.includes(path)) return true;
    return false;
  };

  const handleLogout = () => {
    void unregisterAndroidPushToken();
    logout();
    navigate('/login', { replace: true });
  };

  const handleLogoutAllDevices = async () => {
    if (!confirm('Keluar dari semua perangkat lain? Perangkat lain yang masih login akan dipaksa keluar. Perangkat ini tetap login.')) return;
    try {
      const res = await logoutAllDevices.mutateAsync();
      if (res?.token && user) {
        // Simpan token baru agar perangkat ini tetap terautentikasi.
        useAuthStore.getState().login(user, res.token);
      }
      toast.success('Semua perangkat lain telah dikeluarkan.');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengakhiri sesi perangkat lain.');
    }
  };

  // Enforce path access
  useEffect(() => {
    if (loadingDocSettings) return;
    if (location.pathname === '/verifikasi' || location.pathname.startsWith('/verifikasi/')) {
      if (!isVerifier) {
        navigate(allowedPaths && allowedPaths.length > 0 ? allowedPaths[0] : '/', { replace: true });
      }
      return;
    }

    if (allowedPaths === null || roles.length === 0) return; // Still loading or super admin
    
    // Protect Super Admin-only settings pages
    const isAdminOnlyPage =
      location.pathname.startsWith('/settings/users') ||
      location.pathname.startsWith('/settings/roles') ||
      location.pathname.startsWith('/settings/documents') ||
      location.pathname.startsWith('/settings/audit-logs');
    if (isAdminOnlyPage && !isSuperAdmin) {
      navigate(allowedPaths[0] || '/', { replace: true });
      return;
    }

    // Determine base path (e.g., /neraca/123 -> /neraca)
    const segments = location.pathname.split('/');
    const basePath = segments[1] ? '/' + segments[1] : '/';
    
    // Allow if base path is in allowed paths, or if the exact path is allowed
    if (!allowedPaths.includes(basePath) && !allowedPaths.includes(location.pathname)) {
      if (allowedPaths.length > 0) {
        navigate(allowedPaths[0], { replace: true });
      } else {
        // If they have no permissions, just kick to dashboard/login (handled mostly by setup, but fallback to dashboard)
        if (location.pathname !== '/') navigate('/', { replace: true });
      }
    }
  }, [location.pathname, allowedPaths, roles, isSuperAdmin, isVerifier, loadingDocSettings, navigate]);

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  // Drawer mobile menyimpan pathname saat dibuka sehingga otomatis tertutup ketika
  // rute berubah, tanpa perlu useEffect + setState.
  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null);
  const isMobileOpen = mobileOpenPath === location.pathname;
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    'Dokumen': true,
    'Purchase': true,
    'Settings': true,
  });

  const showLabels = isSidebarOpen || isMobileOpen;

  const toggle = (label: string) =>
    setOpenMenus(prev => ({ ...prev, [label]: !prev[label] }));

  // ── helpers ──
  const isPathActive = (path: string) =>
    location.pathname === path || (path !== '/' && location.pathname.startsWith(path + '/'));

  const isGroupActive = (children: SubItem[]) =>
    children.some(c => isPathActive(c.path));

  const isTopActive = (item: MenuItem) => {
    if ('path' in item && item.path) return isPathActive(item.path);
    if ('submenus' in item && item.submenus) {
      return item.submenus.some(sub =>
        isGroup(sub) ? isGroupActive(sub.children) : isPathActive(sub.path)
      );
    }
    return false;
  };

  return (
    <>
    <div className="flex h-[100dvh] bg-gray-50 text-gray-900 font-sans overflow-hidden">
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-[140] md:hidden print:hidden"
          onClick={() => setMobileOpenPath(null)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-[150] md:static md:z-auto bg-white border-r border-gray-200 flex flex-col transition-all duration-300 ease-in-out print:hidden shrink-0",
        isMobileOpen ? "translate-x-0 w-64 shadow-xl" : "-translate-x-full md:translate-x-0",
        showLabels ? "md:w-64" : "md:w-[72px]"
      )}>
        <div className={cn("h-14 sm:h-16 flex items-center justify-between border-b border-gray-200 transition-all shrink-0", showLabels ? "px-5" : "px-0 justify-center")}>
          <div className={cn("flex items-center", showLabels ? "gap-2.5" : "justify-center")}>
            <img src="/logo.png" alt="SAPP" className="w-8 h-8 object-contain shrink-0" />
            {showLabels && (
              <span className="text-xl font-extrabold text-blue-700 tracking-tight">SAPP</span>
            )}
          </div>
          {isMobileOpen && (
            <button
              onClick={() => setMobileOpenPath(null)}
              className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-md md:hidden"
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto py-4">
          <ul className="space-y-1 px-3">
            {MENU_ITEMS.map((item) => {
              // ── Flat link ──
              if ('path' in item && item.path) {
                if (!canAccess(item.path)) return null;
                const active = isPathActive(item.path);
                return (
                  <li key={item.path}>
                    <Link
                      to={item.path}
                      className={cn(
                        "flex items-center rounded-md text-sm font-medium transition-colors",
                        showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                        active ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                      )}
                      title={showLabels ? undefined : item.label}
                    >
                      <item.icon className={cn("w-5 h-5 flex-shrink-0", active ? "text-blue-600" : "text-gray-400")} />
                      {showLabels && <span>{item.label}</span>}
                    </Link>
                  </li>
                );
              }

              // ── 2-level expandable ──
              if ('submenus' in item && item.submenus) {
                // Filter submenus based on access
                const filteredSubmenus = item.submenus.map(sub => {
                  if (isGroup(sub)) {
                    const filteredChildren = sub.children.filter(child => canAccess(child.path));
                    return { ...sub, children: filteredChildren };
                  }
                  return canAccess(sub.path) ? sub : null;
                }).filter(sub => sub !== null && (!isGroup(sub) || sub.children.length > 0)) as typeof item.submenus;

                if (filteredSubmenus.length === 0) return null;

                const topActive = isTopActive(item);
                const isOpen = openMenus[item.label];

                return (
                  <li key={item.label} className="flex flex-col">
                    {/* Level-1 button */}
                    <button
                      onClick={() => {
                        if (!showLabels) setIsSidebarOpen(true);
                        toggle(item.label);
                      }}
                      className={cn(
                        "flex items-center justify-between rounded-md text-sm font-medium transition-colors w-full",
                        showLabels ? "px-3 py-2" : "p-2.5 justify-center",
                        topActive ? "bg-blue-50/50 text-blue-700" : "text-gray-700 hover:bg-gray-100"
                      )}
                      title={showLabels ? undefined : item.label}
                    >
                      <div className="flex items-center gap-3">
                        <item.icon className={cn("w-5 h-5 flex-shrink-0", topActive ? "text-blue-600" : "text-gray-400")} />
                        {showLabels && <span>{item.label}</span>}
                      </div>
                      {showLabels && (
                        <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", isOpen ? "" : "-rotate-90")} />
                      )}
                    </button>

                    {/* Level-2 items */}
                    {showLabels && isOpen && (
                      <ul className="mt-1 space-y-0.5 ml-9 border-l border-gray-200 pl-3">
                        {filteredSubmenus.map(sub => {
                          // ── Level-2 group (e.g. Purchase) ──
                          if (isGroup(sub)) {
                            const grpActive = isGroupActive(sub.children);
                            const grpOpen = openMenus[sub.label];
                            return (
                              <li key={sub.label} className="flex flex-col">
                                <button
                                  onClick={() => toggle(sub.label)}
                                  className={cn(
                                    "flex items-center justify-between w-full rounded-md text-sm font-medium transition-colors px-3 py-2 gap-3",
                                    grpActive ? "text-blue-700 bg-blue-50/40" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                  )}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <sub.icon className={cn("w-4 h-4 flex-shrink-0", grpActive ? "text-blue-600" : "text-gray-400")} />
                                    <span>{sub.label}</span>
                                  </div>
                                  <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", grpOpen ? "" : "-rotate-90")} />
                                </button>

                                {/* Level-3 links */}
                                {grpOpen && (
                                  <ul className="mt-0.5 space-y-0.5 ml-6 border-l border-gray-100 pl-3">
                                    {sub.children.map(child => {
                                      const childActive = isPathActive(child.path);
                                      return (
                                        <li key={child.path}>
                                          <Link
                                            to={child.path}
                                            className={cn(
                                              "flex items-center gap-2.5 rounded-md text-sm font-medium transition-colors px-3 py-1.5",
                                              childActive ? "bg-blue-50 text-blue-700" : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                                            )}
                                          >
                                            <child.icon className={cn("w-3.5 h-3.5 flex-shrink-0", childActive ? "text-blue-600" : "text-gray-400")} />
                                            <span>{child.label}</span>
                                          </Link>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </li>
                            );
                          }

                          // ── Level-2 link ──
                          const subActive = isPathActive(sub.path);
                          return (
                            <li key={sub.path}>
                              <Link
                                to={sub.path}
                                className={cn(
                                  "flex items-center gap-3 rounded-md text-sm font-medium transition-colors py-2 px-3",
                                  subActive ? "bg-blue-50 text-blue-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                )}
                              >
                                <sub.icon className={cn("w-4 h-4 flex-shrink-0", subActive ? "text-blue-600" : "text-gray-400")} />
                                <span>{sub.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              }

              return null;
            })}
          </ul>
        </nav>

        <div className="p-4 border-t border-gray-200 space-y-1">
          {/* Settings Links */}
          {canAccess('/settings/company') && (
            <Link
              to="/settings/company"
              className={cn(
                "flex items-center rounded-md text-sm font-medium transition-colors w-full",
                showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                location.pathname === '/settings/company'
                  ? "bg-blue-50 text-blue-700"
                  : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
              )}
              title={showLabels ? undefined : "Perusahaan"}
            >
              <Building2 className={cn("w-5 h-5 flex-shrink-0", location.pathname === '/settings/company' ? "text-blue-600" : "text-gray-400")} />
              {showLabels && <span>Perusahaan</span>}
            </Link>
          )}
          {isSuperAdmin && (
            <>
              <Link
                to="/settings/users"
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-colors w-full",
                  showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                  location.pathname === '/settings/users' ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                )}
                title={showLabels ? undefined : "Pegawai"}
              >
                <UserCircle className={cn("w-5 h-5 flex-shrink-0", location.pathname === '/settings/users' ? "text-blue-600" : "text-gray-400")} />
                {showLabels && <span>Pegawai</span>}
              </Link>
              <Link
                to="/settings/roles"
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-colors w-full",
                  showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                  location.pathname === '/settings/roles' ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                )}
                title={showLabels ? undefined : "Role & Akses"}
              >
                <Shield className={cn("w-5 h-5 flex-shrink-0", location.pathname === '/settings/roles' ? "text-blue-600" : "text-gray-400")} />
                {showLabels && <span>Role & Akses</span>}
              </Link>
              <Link
                to="/settings/documents"
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-colors w-full",
                  showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                  location.pathname === '/settings/documents' ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                )}
                title={showLabels ? undefined : "Pengaturan Dokumen"}
              >
                <SlidersHorizontal className={cn("w-5 h-5 flex-shrink-0", location.pathname === '/settings/documents' ? "text-blue-600" : "text-gray-400")} />
                {showLabels && <span>Pengaturan Dokumen</span>}
              </Link>
              <Link
                to="/settings/audit-logs"
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-colors w-full",
                  showLabels ? "gap-3 px-3 py-2" : "justify-center p-2.5",
                  location.pathname === '/settings/audit-logs' ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                )}
                title={showLabels ? undefined : "Audit Log"}
              >
                <ScrollText className={cn("w-5 h-5 flex-shrink-0", location.pathname === '/settings/audit-logs' ? "text-blue-600" : "text-gray-400")} />
                {showLabels && <span>Audit Log</span>}
              </Link>
            </>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="min-h-14 sm:min-h-16 pt-safe bg-white border-b border-gray-200 flex items-center justify-between px-3 sm:px-6 shadow-sm z-[100] relative transition-all print:hidden shrink-0 gap-2">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              onClick={() => setMobileOpenPath(location.pathname)}
              className="p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 rounded-md transition-colors md:hidden shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 rounded-md transition-colors hidden md:inline-flex shrink-0"
              aria-label="Toggle sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link to="/" className="flex items-center gap-2 md:hidden shrink-0">
              <img src="/logo.png" alt="SAPP" className="w-6 h-6 object-contain" />
              <span className="font-extrabold text-blue-700 text-base tracking-tight">SAPP</span>
            </Link>
            {isSuperAdmin && (
              <button
                onClick={async () => {
                  if (confirm('Apakah Anda yakin ingin inisialisasi Database dan Drive? Ini akan membuat struktur folder Master di Google Drive Anda dan tabel yang kurang.')) {
                    setInitLoading(true);
                    try {
                      const res = await fetchApi('initDatabaseAndDrive', 'POST', {});
                      alert(res.message);
                    } catch (e: any) {
                      alert('Gagal inisialisasi: ' + e.message);
                    } finally {
                      setInitLoading(false);
                    }
                  }
                }}
                disabled={initLoading}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md text-xs sm:text-sm font-medium transition-colors shrink-0"
                title="Init DB & Drive"
              >
                <DatabaseZap className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{initLoading ? 'Inisialisasi...' : 'Init DB & Drive'}</span>
                <span className="sm:hidden">{initLoading ? '...' : 'Init DB'}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-blue-700 font-bold text-sm shrink-0">
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </div>
            <span className="text-sm font-medium text-gray-800 hidden sm:inline max-w-[140px] truncate">{user?.name || 'User'}</span>
            <NotificationBell />
            <button
              onClick={handleLogoutAllDevices}
              disabled={logoutAllDevices.isPending}
              className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors disabled:opacity-50"
              title="Keluar dari semua perangkat lain"
            >
              <Shield className="w-4 h-4" />
            </button>
            <button
              onClick={handleLogout}
              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors sm:ml-1"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <ConnectionBanner />

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 pb-24 md:pb-6 print:p-0 bg-gray-50/50 print:bg-white">
          <Outlet />
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Navigasi Mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-[120] bg-white/95 backdrop-blur border-t border-gray-200 pb-safe print:hidden"
        >
          <div className="grid grid-flow-col auto-cols-fr h-15">
            {canAccess('/') && (
              <Link
                to="/"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <LayoutDashboard className="w-5 h-5" />
                <span>Dashboard</span>
              </Link>
            )}
            {canAccess('/verifikasi') ? (
              <Link
                to="/verifikasi"
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/verifikasi') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <div className="relative">
                  <FileCheck2 className="w-5 h-5" />
                  {unreadVerifCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadVerifCount > 9 ? '9+' : unreadVerifCount}
                    </span>
                  )}
                </div>
                <span>Verifikasi</span>
              </Link>
            ) : canAccess('/inquiries') ? (
              <Link
                to="/inquiries"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/inquiries') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <FileText className="w-5 h-5" />
                <span>Inquiries</span>
              </Link>
            ) : null}
            {canAccess('/belanja-proyek') ? (
              <Link
                to="/belanja-proyek"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/belanja-proyek') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <ShoppingBag className="w-5 h-5" />
                <span>Belanja</span>
              </Link>
            ) : canAccess('/belanja-dapur') ? (
              <Link
                to="/belanja-dapur"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/belanja-dapur') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <CookingPot className="w-5 h-5" />
                <span>Dapur</span>
              </Link>
            ) : null}
            {canAccess('/surat-jalan') ? (
              <Link
                to="/surat-jalan"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/surat-jalan') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <FileText className="w-5 h-5" />
                <span>Surat Jalan</span>
              </Link>
            ) : canAccess('/quotations') ? (
              <Link
                to="/quotations"
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  isPathActive('/quotations') ? 'text-blue-600' : 'text-gray-500'
                )}
              >
                <FileCheck2 className="w-5 h-5" />
                <span>Quotation</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => setMobileOpenPath(location.pathname)}
              className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-gray-500 active:text-blue-600"
            >
              <Menu className="w-5 h-5" />
              <span>Menu</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
    <Toaster />
    </>
  );
}
