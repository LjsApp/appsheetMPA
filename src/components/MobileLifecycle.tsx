import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { App as CapacitorApp } from '@capacitor/app';
import { initAndroidPushNotifications, initMobileShell, isNativeMobile } from '@/lib/mobile';
import { useAuthStore } from '@/store/authStore';
import { toast } from '@/store/toastStore';

export default function MobileLifecycle() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    void initMobileShell();
  }, []);

  useEffect(() => {
    if (!isNativeMobile()) return;

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const atRoot = location.pathname === '/' || location.pathname === '/login' || location.pathname === '/setup';
      if (canGoBack && !atRoot) {
        navigate(-1);
      } else {
        void CapacitorApp.exitApp();
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (!user || !isNativeMobile()) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;
    let resumeHandle: { remove: () => Promise<void> } | undefined;

    const setupPush = () => {
      cleanup?.();
      cleanup = undefined;
      void initAndroidPushNotifications({
        user,
        onNavigate: (path) => navigate(path),
        onNotificationReceived: (title, body) => {
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          toast.info(body ? `${title}: ${body}` : title);
        },
      }).then((fn) => {
        if (disposed) {
          fn();
        } else {
          cleanup = fn;
        }
      });
    };

    setupPush();

    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive && !disposed) {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        setupPush();
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        resumeHandle = handle;
      }
    });

    return () => {
      disposed = true;
      cleanup?.();
      void resumeHandle?.remove();
    };
  }, [user, navigate, queryClient]);

  return null;
}
