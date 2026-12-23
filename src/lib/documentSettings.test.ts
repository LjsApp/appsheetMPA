import { describe, it, expect } from 'vitest';
import {
  parseDocumentSettings,
  getDocVerifiers,
  isUserVerifierFor,
  isUserAnyVerifier,
  parseVerifications,
  getDocVerificationSummary,
  buildInitialVerificationState,
  applyVerifierApproval,
  applyVerifierRejection,
  resetVerificationOnRequest,
  resolveSigner,
  resolveQuotationCreator,
  resolveWhatsAppBarcodePhone,
  buildWhatsAppQrUrl,
} from '@/lib/documentSettings';
import type { ParsedDocumentSettings } from '@/lib/documentSettings';
import type { AppUser, DocumentSettingRow, VerifiableDocType } from '@/types';

const makeUser = (id: string, name: string, extra: Partial<AppUser> = {}): AppUser => ({
  id,
  name,
  email: `${id}@example.com`,
  role_id: 'r1',
  status: 'Active',
  ...extra,
});

const USERS: AppUser[] = [
  makeUser('u1', 'Andi', { position: 'Manager' }),
  makeUser('u2', 'Budi', { position: 'Direktur', phone: '081234567890' }),
  makeUser('u3', 'Cici', { status: 'Inactive' }),
];

const settingsWithVerifiers = (docType: VerifiableDocType, ids: string[]): ParsedDocumentSettings => {
  const s = parseDocumentSettings([]);
  s.verification[docType] = ids;
  return s;
};

describe('getDocVerifiers', () => {
  it('mengembalikan verifikator aktif sesuai urutan pengaturan', () => {
    const settings = settingsWithVerifiers('po_out', ['u2', 'u1']);
    expect(getDocVerifiers('po_out', settings, USERS).map((u) => u.name)).toEqual(['Budi', 'Andi']);
  });

  it('menyaring user non-aktif dan id yang tidak ditemukan', () => {
    const settings = settingsWithVerifiers('invoice', ['u3', 'u1', 'ghost']);
    expect(getDocVerifiers('invoice', settings, USERS).map((u) => u.id)).toEqual(['u1']);
  });

  it('mengembalikan array kosong bila tidak ada verifikator', () => {
    expect(getDocVerifiers('internal_letter', parseDocumentSettings([]), USERS)).toEqual([]);
  });
});

describe('isUserVerifierFor / isUserAnyVerifier', () => {
  const settings = settingsWithVerifiers('po_out', ['u1']);

  it('mendeteksi verifikator per jenis dokumen', () => {
    expect(isUserVerifierFor('u1', 'po_out', settings)).toBe(true);
    expect(isUserVerifierFor('u2', 'po_out', settings)).toBe(false);
  });

  it('mengembalikan false untuk id kosong', () => {
    expect(isUserVerifierFor(undefined, 'po_out', settings)).toBe(false);
    expect(isUserVerifierFor(null, 'po_out', settings)).toBe(false);
  });

  it('isUserAnyVerifier mencakup semua jenis dokumen', () => {
    expect(isUserAnyVerifier('u1', settings)).toBe(true);
    expect(isUserAnyVerifier('u2', settings)).toBe(false);
  });
});

describe('parseVerifications', () => {
  it('mem-parse array JSON yang valid', () => {
    const raw = JSON.stringify([{ user_id: 'u1', user_name: 'Andi', status: 'Terverifikasi' }]);
    expect(parseVerifications(raw)).toHaveLength(1);
  });

  it('mengembalikan array kosong untuk input tidak valid', () => {
    expect(parseVerifications(undefined)).toEqual([]);
    expect(parseVerifications('')).toEqual([]);
    expect(parseVerifications('bukan json')).toEqual([]);
    expect(parseVerifications('{"a":1}')).toEqual([]);
  });
});

describe('buildInitialVerificationState', () => {
  const creator = { id: 'u1', name: 'Andi', email: 'a@x.com', role_id: 'r1', status: 'Active' };

  it('otomatis terverifikasi bila tidak ada verifikator', () => {
    const res = buildInitialVerificationState('po_out', creator, parseDocumentSettings([]), USERS);
    expect(res.verification_status).toBe('Terverifikasi');
    expect(res.autoVerifiedByCreator).toBe(true);
    expect(res.notifyUserIds).toEqual([]);
  });

  it('pembuat yang juga verifikator otomatis menyetujui dirinya sendiri', () => {
    const settings = settingsWithVerifiers('po_out', ['u1', 'u2']);
    const res = buildInitialVerificationState('po_out', creator, settings, USERS);
    expect(res.verification_status).toBe('Menunggu Verifikasi');
    expect(res.notifyUserIds).toEqual(['u2']);
    expect(res.autoVerifiedByCreator).toBe(true);
    const entries = JSON.parse(res.verifications);
    expect(entries.find((e: { user_id: string }) => e.user_id === 'u1').status).toBe('Terverifikasi');
    expect(entries.find((e: { user_id: string }) => e.user_id === 'u2').status).toBe('Menunggu');
  });

  it('pembuat satu-satunya verifikator langsung terverifikasi penuh', () => {
    const settings = settingsWithVerifiers('po_out', ['u1']);
    const res = buildInitialVerificationState('po_out', creator, settings, USERS);
    expect(res.verification_status).toBe('Terverifikasi');
    expect(res.notifyUserIds).toEqual([]);
  });

  it('pembuat bukan verifikator menandai perlu verifikasi', () => {
    const settings = settingsWithVerifiers('po_out', ['u2', 'u3']);
    const res = buildInitialVerificationState('po_out', { ...creator, id: 'u9' }, settings, USERS);
    expect(res.verification_status).toBe('Perlu Verifikasi');
    expect(res.notifyUserIds).toEqual([]);
    const entries = JSON.parse(res.verifications);
    expect(entries.every((e: { status: string }) => e.status === 'Menunggu')).toBe(true);
  });

  it('IL/Invoice tanpa verifikator tetap Perlu Verifikasi (tidak auto terverifikasi)', () => {
    const il = buildInitialVerificationState('internal_letter', creator, parseDocumentSettings([]), USERS);
    expect(il.verification_status).toBe('Perlu Verifikasi');
    expect(il.autoVerifiedByCreator).toBe(false);
    expect(il.notifyUserIds).toEqual([]);

    const inv = buildInitialVerificationState('invoice', creator, parseDocumentSettings([]), USERS);
    expect(inv.verification_status).toBe('Perlu Verifikasi');
    expect(inv.autoVerifiedByCreator).toBe(false);
  });
});

describe('applyVerifierApproval', () => {
  const settings = settingsWithVerifiers('po_out', ['u1', 'u2']);

  it('belum terverifikasi penuh bila baru satu verifikator menyetujui', () => {
    const res = applyVerifierApproval({ verifications: '[]' }, 'po_out', USERS[0], settings, USERS);
    expect(res.verification_status).toBe('Menunggu Verifikasi');
    expect(res.isFullyVerified).toBe(false);
    const entries = JSON.parse(res.verifications);
    expect(entries.find((e: { user_id: string }) => e.user_id === 'u1').status).toBe('Terverifikasi');
    expect(entries.find((e: { user_id: string }) => e.user_id === 'u2').status).toBe('Menunggu');
  });

  it('terverifikasi penuh bila semua verifikator menyetujui', () => {
    const first = applyVerifierApproval({ verifications: '[]' }, 'po_out', USERS[0], settings, USERS);
    const second = applyVerifierApproval({ verifications: first.verifications }, 'po_out', USERS[1], settings, USERS);
    expect(second.verification_status).toBe('Terverifikasi');
    expect(second.isFullyVerified).toBe(true);
    expect(second.verified_by).toContain('Andi');
    expect(second.verified_by).toContain('Budi');
  });
});

describe('applyVerifierRejection', () => {
  it('menandai dokumen ditolak beserta alasannya', () => {
    const settings = settingsWithVerifiers('invoice', ['u1', 'u2']);
    const res = applyVerifierRejection({ verifications: '[]' }, 'invoice', USERS[1], 'Harga salah', settings, USERS);
    expect(res.verification_status).toBe('Ditolak');
    expect(res.verification_note).toBe('Harga salah');
    const entries = JSON.parse(res.verifications);
    expect(entries.find((e: { user_id: string }) => e.user_id === 'u2').status).toBe('Ditolak');
  });
});

describe('resetVerificationOnRequest', () => {
  it('mengembalikan ke terverifikasi otomatis bila tanpa verifikator', () => {
    const res = resetVerificationOnRequest('po_out', USERS[0], parseDocumentSettings([]), USERS);
    expect(res.verification_status).toBe('Terverifikasi');
    expect(res.notifyUserIds).toEqual([]);
  });

  it('pemohon yang verifikator langsung dihitung menyetujui, sisanya menunggu', () => {
    const settings = settingsWithVerifiers('po_out', ['u1', 'u2']);
    const res = resetVerificationOnRequest('po_out', USERS[0], settings, USERS);
    expect(res.verification_status).toBe('Menunggu Verifikasi');
    expect(res.notifyUserIds).toEqual(['u2']);
    expect(res.verification_note).toBe('');
  });

  it('IL/Invoice tanpa verifikator tetap Perlu Verifikasi saat minta verifikasi', () => {
    const res = resetVerificationOnRequest('invoice', USERS[0], parseDocumentSettings([]), USERS);
    expect(res.verification_status).toBe('Perlu Verifikasi');
    expect(res.notifyUserIds).toEqual([]);
  });
});

describe('getDocVerificationSummary', () => {
  const settings = settingsWithVerifiers('po_out', ['u1', 'u2']);

  it('menandai terverifikasi penuh saat semua verifikator sudah menyetujui', () => {
    const verifications = JSON.stringify([
      { user_id: 'u1', user_name: 'Andi', status: 'Terverifikasi' },
      { user_id: 'u2', user_name: 'Budi', status: 'Terverifikasi' },
    ]);
    const summary = getDocVerificationSummary({ verification_status: 'Terverifikasi', verifications }, 'po_out', settings, USERS);
    expect(summary.isFullyVerified).toBe(true);
    expect(summary.pendingVerifiers).toHaveLength(0);
  });

  it('kompatibel mundur: status Terverifikasi tanpa entri dianggap semua menyetujui', () => {
    const summary = getDocVerificationSummary({ verification_status: 'Terverifikasi', verified_date: '2024-01-01' }, 'po_out', settings, USERS);
    expect(summary.isFullyVerified).toBe(true);
    expect(summary.entries.every((e) => e.status === 'Terverifikasi')).toBe(true);
  });

  it('mendeteksi penolakan', () => {
    const summary = getDocVerificationSummary({ verification_status: 'Ditolak' }, 'po_out', settings, USERS);
    expect(summary.hasRejected).toBe(true);
  });

  it('canUserVerifyNow hanya untuk verifikator pada status menunggu yang belum menyetujui', () => {
    const doc = { verification_status: 'Menunggu Verifikasi', verifications: '[]' };
    const summary = getDocVerificationSummary(doc, 'po_out', settings, USERS);
    expect(summary.canUserVerifyNow('u1')).toBe(true);
    expect(summary.canUserVerifyNow('u9')).toBe(false);
    expect(summary.canUserVerifyNow(undefined)).toBe(false);
  });

  it('canUserVerifyNow false bila user sudah menyetujui', () => {
    const verifications = JSON.stringify([{ user_id: 'u1', user_name: 'Andi', status: 'Terverifikasi' }]);
    const summary = getDocVerificationSummary({ verification_status: 'Menunggu Verifikasi', verifications }, 'po_out', settings, USERS);
    expect(summary.canUserVerifyNow('u1')).toBe(false);
    expect(summary.canUserVerifyNow('u2')).toBe(true);
  });
});

describe('resolveSigner / resolveQuotationCreator', () => {
  it('mengambil penandatangan dari pengaturan', () => {
    const settings = parseDocumentSettings([]);
    settings.signature.quotation = 'u2';
    expect(resolveSigner('quotation', settings, USERS)).toEqual({ name: 'Budi', position: 'Direktur' });
  });

  it('kembali ke default Admin/Direktur bila tidak diatur', () => {
    expect(resolveSigner('quotation', parseDocumentSettings([]), USERS)).toEqual({ name: 'Admin', position: 'Direktur' });
  });

  it('resolveQuotationCreator mencocokkan lewat id atau nama', () => {
    expect(resolveQuotationCreator({ created_by: 'u1' } as never, USERS).name).toBe('Andi');
    expect(resolveQuotationCreator({ created_by: 'Budi' } as never, USERS).name).toBe('Budi');
    expect(resolveQuotationCreator({ created_by: 'Tanpa Akun' } as never, USERS)).toEqual({ name: 'Tanpa Akun', position: '' });
    expect(resolveQuotationCreator(null, USERS)).toEqual({ name: '-', position: '' });
  });
});

describe('resolveWhatsAppBarcodePhone / buildWhatsAppQrUrl', () => {
  it('mengembalikan digit whatsapp dari user yang dipilih', () => {
    const settings = parseDocumentSettings([]);
    settings.whatsappBarcode.invoice = 'u2';
    expect(resolveWhatsAppBarcodePhone('invoice', settings, USERS)).toBe('6281234567890');
  });

  it('mengembalikan string kosong bila tidak ada nomor', () => {
    expect(resolveWhatsAppBarcodePhone('invoice', parseDocumentSettings([]), USERS)).toBe('');
    expect(buildWhatsAppQrUrl('invoice', 'Halo', parseDocumentSettings([]), USERS)).toBe('');
  });

  it('membangun URL QR yang menyematkan tautan wa.me', () => {
    const settings = parseDocumentSettings([]);
    settings.whatsappBarcode.invoice = 'u2';
    const url = buildWhatsAppQrUrl('invoice', 'Halo', settings, USERS, 200);
    expect(url).toContain('api.qrserver.com');
    expect(url).toContain('size=200x200');
    expect(decodeURIComponent(url)).toContain('https://wa.me/6281234567890?text=Halo');
  });
});

describe('parseDocumentSettings', () => {
  it('mem-parse baris verifikasi', () => {
    const rows: DocumentSettingRow[] = [
      { id: '1', setting_key: 'verifikasi_surat', setting_value: JSON.stringify({ po_out: ['u1'], internal_letter: ['u2'], invoice: [] }) },
    ];
    const parsed = parseDocumentSettings(rows);
    expect(parsed.verification.po_out).toEqual(['u1']);
    expect(parsed.verification.internal_letter).toEqual(['u2']);
  });

  it('mengabaikan JSON rusak tanpa error', () => {
    const rows: DocumentSettingRow[] = [{ id: '1', setting_key: 'verifikasi_surat', setting_value: '{rusak' }];
    expect(parseDocumentSettings(rows).verification.po_out).toEqual([]);
  });

  it('menggabungkan header_footer dengan nilai default', () => {
    const rows: DocumentSettingRow[] = [
      { id: '1', setting_key: 'header_footer', setting_value: JSON.stringify({ quotation: { top_width_px: 999 } }) },
    ];
    const parsed = parseDocumentSettings(rows);
    expect(parsed.headerFooter.quotation.top_width_px).toBe(999);
    expect(parsed.headerFooter.quotation.show_footer).toBe(true);
  });

  it('mengembalikan default saat input bukan array', () => {
    expect(parseDocumentSettings(null).verification.po_out).toEqual([]);
  });
});
