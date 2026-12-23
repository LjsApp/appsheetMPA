import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, Loader2, ShieldCheck, Mail, Lock, User, ShieldAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { fetchApi } from '@/hooks/useData';

export default function Setup() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'checking' | 'ready' | 'error'>('checking');
  const [error, setError] = useState('');
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const checkSetupStatus = useCallback(async () => {
    setStatus('checking');
    setError('');
    try {
      const res = await fetchApi('checkSetup', 'GET', {});
      if (res?.isSetupComplete) {
        // Sistem sudah diatur → halaman Setup tidak boleh diakses lagi.
        navigate(isAuthenticated ? '/' : '/login', { replace: true });
        return;
      }
      setStatus('ready');
    } catch (err: any) {
      // Jangan asumsikan sistem belum di-setup hanya karena pemeriksaan gagal.
      // Bila server tak terjangkau, tampilkan error (bukan form setup).
      setError(err?.message || 'Tidak dapat memverifikasi status sistem. Periksa koneksi internet Anda lalu coba lagi.');
      setStatus('error');
    }
  }, [navigate, isAuthenticated]);

  useEffect(() => {
    // Ditunda ke microtask agar pemanggilan setState tidak dianggap sinkron di dalam effect.
    void (async () => {
      await Promise.resolve();
      await checkSetupStatus();
    })();
  }, [checkSetupStatus]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    
    try {
      // API call to setup system
      const res = await fetchApi('setupSystem', 'POST', { name, email, password });
      // Langsung login sebagai super admin
      login(res.user, res.token);
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Setup gagal. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  if (status === 'checking') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto w-full sm:max-w-md">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100">
                <ShieldAlert className="h-5 w-5 text-amber-600" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-amber-900">Tidak dapat memverifikasi status sistem</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">{error}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void checkSetupStatus()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
              >
                Ke Halaman Login
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="mx-auto w-16 h-16 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-blue-200">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h2 className="text-3xl font-extrabold text-gray-900 tracking-tight">
          Setup Superadmin
        </h2>
        <p className="mt-2 text-sm text-gray-600 max-w-sm mx-auto">
          Silakan buat akun <strong>Super Admin</strong> pertama untuk mengelola MPA System ini.
        </p>
      </div>

      <div className="mt-8 mx-auto w-full sm:max-w-md">
        <div className="bg-white py-8 px-5 shadow-xl rounded-2xl sm:px-10 border border-gray-100">
          <form className="space-y-5" onSubmit={handleSetup}>
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Nama Lengkap
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <User className="h-5 w-5 text-gray-400" />
                </div>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="block w-full pl-10 sm:text-sm border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 py-2.5 border"
                  placeholder="Administrator Utama"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Email
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-5 w-5 text-gray-400" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-10 sm:text-sm border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 py-2.5 border"
                  placeholder="admin@perusahaan.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Password
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-5 w-5 text-gray-400" />
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-10 sm:text-sm border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 py-2.5 border"
                  placeholder="Minimal 6 karakter"
                />
              </div>
            </div>

            {error && (
              <div className="text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-100">
                {error}
              </div>
            )}

            <div className="pt-2">
              <Button
                type="submit"
                className="w-full flex justify-center py-2.5 gap-2 text-base"
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <UserPlus className="w-5 h-5" />
                )}
                Buat Akun Super Admin
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
