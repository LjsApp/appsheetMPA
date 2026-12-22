import { useCallback, useEffect, useRef, useState } from 'react';

// ─── Draft form lokal ────────────────────────────────────────────────────────
// Menyimpan isian form dokumen ke localStorage secara otomatis (di-debounce),
// sehingga isian tidak hilang bila koneksi putus, halaman di-refresh, atau app
// ditutup. Dipulihkan kembali saat form dibuka lagi.
const DRAFT_PREFIX = 'sapp_form_draft_';
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // draft lebih tua dari 7 hari dibuang
const DRAFT_DEBOUNCE_MS = 600;

interface StoredDraft<T> {
  values: T;
  savedAt: number;
}

export interface FormDraft<T> {
  /** Baca draft yang tersimpan (mis. saat modal dibuka). Mengembalikan null bila tidak ada. */
  load: () => T | null;
  /** Simpan draft (di-debounce otomatis agar tidak menulis tiap ketukan). */
  save: (values: T) => void;
  /** Hapus draft; panggil setelah form berhasil disimpan. */
  clear: () => void;
  /** Waktu (epoch ms) penyimpanan terakhir di sesi ini; null bila belum ada. */
  savedAt: number | null;
  /** True bila draft lama berhasil dipulihkan (sampai di-clear). */
  restored: boolean;
}

function readDraft_<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(DRAFT_PREFIX + key);
      return null;
    }
    return parsed.values ?? null;
  } catch {
    return null;
  }
}

/** Hapus semua draft form (mis. saat logout agar data tidak tertinggal). */
export function clearAllFormDrafts(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(DRAFT_PREFIX) === 0) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* localStorage tidak tersedia */
  }
}

/**
 * @param key Kunci draft unik per form + konteks (mis. `po-in`). Berikan null untuk menonaktifkan.
 * @param options.enabled Bila false, penyimpanan diabaikan (mis. saat modal tertutup).
 */
export function useFormDraft<T>(key: string | null, options?: { enabled?: boolean }): FormDraft<T> {
  const enabled = Boolean(key) && (options?.enabled ?? true);

  const [restored, setRestored] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  // Isian terakhir yang belum sempat ditulis (masih menunggu debounce).
  const pendingRef = useRef<{ key: string; values: T } | null>(null);

  const load = useCallback((): T | null => {
    if (!key) return null;
    const values = readDraft_<T>(key);
    setRestored(values !== null);
    return values;
  }, [key]);

  const save = useCallback((values: T) => {
    if (!key || !enabled) return;
    pendingRef.current = { key, values };
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      try {
        const now = Date.now();
        const payload: StoredDraft<T> = { values, savedAt: now };
        localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(payload));
        setSavedAt(now);
      } catch {
        /* kuota penuh / mode privat — abaikan */
      } finally {
        pendingRef.current = null;
      }
    }, DRAFT_DEBOUNCE_MS);
  }, [key, enabled]);

  const clear = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    pendingRef.current = null;
    if (key) {
      try { localStorage.removeItem(DRAFT_PREFIX + key); } catch { /* ignore */ }
    }
    setSavedAt(null);
    setRestored(false);
  }, [key]);

  // Saat komponen dilepas (modal ditutup / pindah halaman), tulis segera draft yang
  // masih menunggu debounce supaya ketikan terakhir tidak hilang.
  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const pending = pendingRef.current;
    if (pending) {
      try {
        localStorage.setItem(DRAFT_PREFIX + pending.key, JSON.stringify({ values: pending.values, savedAt: Date.now() } as StoredDraft<T>));
      } catch { /* ignore */ }
    }
  }, []);

  return { load, save, clear, savedAt, restored };
}
