import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { ENV } from '@/config/env';
import { fetchApi } from '@/hooks/useData';

export default function ProtectedRoute() {
  const { isAuthenticated, apiBaseUrl, logout } = useAuthStore();
  const isDatabaseChanged = isAuthenticated && apiBaseUrl !== ENV.API_BASE_URL;
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    if (isDatabaseChanged) {
      logout();
      return;
    }
    if (!isAuthenticated) return;

    let cancelled = false;
    fetchApi('checkSetup', 'GET', {})
      .then((res) => {
        if (!cancelled && res && !res.isSetupComplete) {
          logout();
          setNeedsSetup(true);
        }
      })
      .catch(() => {
        // Ignore transient network errors for already logged-in users
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isDatabaseChanged, logout]);

  if (needsSetup) {
    return <Navigate to="/setup" replace />;
  }

  if (isDatabaseChanged) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
