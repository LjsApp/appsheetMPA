import { describe, it, expect } from 'vitest';
import {
  normalizeIndonesianPhoneDigits,
  formatIndonesianPhone,
  toIndonesianPhoneStorage,
  toWhatsAppDigits,
  isValidIndonesianPhone,
  isValidEmail,
  getDriveImageUrl,
  formatCurrency,
  formatDate,
  generateId,
} from '@/lib/utils';

describe('normalizeIndonesianPhoneDigits', () => {
  it('membersihkan karakter non-digit', () => {
    expect(normalizeIndonesianPhoneDigits('+62 812-3456-7890')).toBe('81234567890');
  });
  it('membuang prefix 0', () => {
    expect(normalizeIndonesianPhoneDigits('081234567890')).toBe('81234567890');
  });
  it('membuang prefix 62', () => {
    expect(normalizeIndonesianPhoneDigits('6281234567890')).toBe('81234567890');
  });
  it('mengembalikan string kosong untuk input kosong', () => {
    expect(normalizeIndonesianPhoneDigits(null)).toBe('');
  });
});

describe('formatIndonesianPhone', () => {
  it('memformat nomor panjang', () => {
    expect(formatIndonesianPhone('081234567890')).toBe('+62 812-3456-7890');
  });
  it('mengembalikan "-" untuk kosong', () => {
    expect(formatIndonesianPhone('')).toBe('-');
  });
});

describe('toIndonesianPhoneStorage / toWhatsAppDigits', () => {
  it('menyimpan dengan prefix +62', () => {
    expect(toIndonesianPhoneStorage('081234567890')).toBe('+6281234567890');
  });
  it('menghasilkan format wa 62', () => {
    expect(toWhatsAppDigits('081234567890')).toBe('6281234567890');
  });
});

describe('isValidIndonesianPhone', () => {
  it('true untuk nomor valid', () => {
    expect(isValidIndonesianPhone('0812345678')).toBe(true);
  });
  it('true untuk kosong (opsional)', () => {
    expect(isValidIndonesianPhone('')).toBe(true);
  });
  it('false untuk nomor tidak valid', () => {
    expect(isValidIndonesianPhone('12345')).toBe(false);
  });
});

describe('isValidEmail', () => {
  it('true untuk email valid', () => {
    expect(isValidEmail('nama@perusahaan.com')).toBe(true);
  });
  it('false untuk email tanpa @ / domain', () => {
    expect(isValidEmail('yunila123')).toBe(false);
    expect(isValidEmail('nama@perusahaan')).toBe(false);
  });
});

describe('getDriveImageUrl', () => {
  it('mengubah link file menjadi thumbnail', () => {
    expect(getDriveImageUrl('https://drive.google.com/file/d/ABC123/view')).toBe(
      'https://drive.google.com/thumbnail?id=ABC123&sz=w1200'
    );
  });
  it('mengembalikan input bila bukan link drive', () => {
    expect(getDriveImageUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
  });
  it('mengembalikan string kosong untuk null', () => {
    expect(getDriveImageUrl(null)).toBe('');
  });
});

describe('formatCurrency', () => {
  it('memformat angka ke rupiah', () => {
    expect(formatCurrency(1500000)).toContain('1.500.000');
  });
});

describe('formatDate', () => {
  it('memformat tanggal valid', () => {
    expect(formatDate('2024-01-15')).toContain('2024');
  });
  it('mengembalikan "-" untuk nilai tidak valid', () => {
    expect(formatDate('bukan-tanggal')).toBe('-');
    expect(formatDate(null)).toBe('-');
  });
});

describe('generateId', () => {
  it('mengawali id dengan prefix yang diberikan', () => {
    expect(generateId('PO').startsWith('PO-')).toBe(true);
  });

  it('tidak menghasilkan id yang sama untuk pemanggilan beruntun', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => generateId('INV')));
    expect(ids.size).toBe(1000);
  });
});
