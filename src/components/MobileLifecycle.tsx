import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { initMobileShell, isNativeMobile } from '@/lib/mobile';

export default function MobileLifecycle() {
  const navigate = useNavigate();
  const location = useLocation();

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

  return null;
}
