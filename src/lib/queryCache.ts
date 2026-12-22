/**
 * Penyimpanan cache React Query di localStorage.
 *
 * Tujuannya: data terakhir yang berhasil dimuat tetap tampil setelah halaman
 * di-refresh dalam keadaan offline, alih-alih berubah menjadi spinner tanpa akhir.
 */

/** Kunci tunggal penyimpanan cache React Query. */
export const QUERY_CACHE_KEY = 'sapp_query_cache';

/** Cache tersimpan kedaluwarsa setelah 24 jam. */
export const QUERY_CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24;

/**
 * Hapus cache tersimpan (mis. saat logout) agar data bisnis tidak tertinggal
 * di perangkat bersama.
 */
export function clearPersistedQueryCache() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(QUERY_CACHE_KEY);
  } catch {
    // localStorage bisa tidak tersedia (mode privat / kapasitas penuh) — abaikan.
  }
}
