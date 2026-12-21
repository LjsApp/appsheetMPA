import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { toast } from '@/store/toastStore';

// Batas tidak ada aktivitas sebelum sesi ditutup otomatis (keamanan perangkat bersama).
const IDLE_LIMIT_MS = 30 * 60 * 1000; // 30 menit
// Peringatan ditampilkan sesaat sebelum keluar.
const WARN_BEFORE_MS = 2 * 60 * 1000; // 2 menit
// Interval pengecekan (hemat, tidak me-reset timer tiap kali ada input).
const CHECK_INTERVAL_MS = 30 * 1000; // 30 detik

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

/** Menutup sesi otomatis setelah sekian lama tidak ada aktivitas pengguna. */
export function useIdleLogout() {
  const lastActivityRef = useRef(0);
  const warnedRef = useRef(false);

  useEffect(() => {
    lastActivityRef.current = Date.now();

    const markActivity = () => {
      lastActivityRef.current = Date.now();
      warnedRef.current = false;
    };
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, markActivity, { passive: true }));

    const timer = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;

      if (idleMs >= IDLE_LIMIT_MS) {
        toast.warning('Sesi ditutup otomatis karena tidak ada aktivitas. Silakan masuk kembali.');
        // logout() juga membersihkan draft form di perangkat ini.
        useAuthStore.getState().logout();
        return;
      }

      if (!warnedRef.current && idleMs >= IDLE_LIMIT_MS - WARN_BEFORE_MS) {
        warnedRef.current = true;
        toast.warning('Anda akan keluar otomatis dalam 2 menit karena tidak ada aktivitas.');
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, markActivity));
      window.clearInterval(timer);
    };
  }, []);
}
