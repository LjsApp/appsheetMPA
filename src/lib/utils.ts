import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, currency = 'IDR'): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr || dateStr === '-' || dateStr === 'undefined' || dateStr === 'null') return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function formatDeliveryTime(val: string | undefined | null): string {
  if (!val) return '';
  if (val.match(/^\d{4}-\d{2}-\d{2}T/)) {
    try {
      const d = new Date(val);
      if (!isNaN(d.getTime())) {
        return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
      }
    } catch {}
  }
  return val;
}

export function generateId(prefix: string): string {
  // Gunakan UUID kriptografis bila tersedia agar tidak ada risiko tabrakan.
  const unique =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${unique}`;
}

export function getDriveImageUrl(url: string | undefined | null): string {
  if (!url) return '';
  const match = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1200`;
  }
  return url;
}

export function normalizeIndonesianPhoneDigits(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits.slice(2);
  if (digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function formatIndonesianPhone(raw: unknown): string {
  const d = normalizeIndonesianPhoneDigits(raw);
  if (!d) return '-';
  if (d.length <= 3) return `+62 ${d}`;
  if (d.length <= 7) return `+62 ${d.slice(0, 3)}-${d.slice(3)}`;
  return `+62 ${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

export function toIndonesianPhoneStorage(raw: unknown): string {
  const d = normalizeIndonesianPhoneDigits(raw);
  return d ? `+62${d}` : '';
}

export function toWhatsAppDigits(raw: unknown): string {
  const d = normalizeIndonesianPhoneDigits(raw);
  return d ? `62${d}` : '';
}

export function isValidIndonesianPhone(raw: unknown): boolean {
  const d = normalizeIndonesianPhoneDigits(raw);
  if (!d) return true;
  return /^8[1-9][0-9]{7,11}$/.test(d);
}

/** Validasi format email sederhana (dipakai untuk kredensial login). */
export function isValidEmail(raw: unknown): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw ?? '').trim());
}
