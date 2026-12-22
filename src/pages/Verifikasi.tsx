import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { usePurchaseOrders, useInvoices, useInternalLetters, useSavePurchaseOrder, useSaveInvoice, useSaveInternalLetter, useSaveNotification, usePoIns, useUsers, useVendors, useUploadFile, useNotifications, useDocumentSettings } from '@/hooks/useData';
import { useAuthStore } from '@/store/authStore';
import { PageHeader } from '@/components/ui';
import CameraUploadControls from '@/components/CameraUploadControls';
import { VerificationVerifierList } from '@/components/VerificationStatusPanel';
import { prepareUploadPayload } from '@/lib/mobile';
import { applyVerifierApproval, applyVerifierRejection, getDocVerificationSummary, isUserVerifierFor } from '@/lib/documentSettings';
import { Loader2, Check, X, FileText, ShoppingCart, Receipt, Mail, Banknote } from 'lucide-react';
import { formatDate, formatCurrency, generateId } from '@/lib/utils';
import type { PurchaseOrder, Invoice, InternalLetter } from '@/types';
import { generateAndUploadPdf } from '@/lib/pdfGenerator';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

/** Keterangan tooltip untuk tombol aksi tulis yang dinonaktifkan saat offline. */
const OFFLINE_HINT = 'Tidak ada koneksi internet';

export default function Verifikasi() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: purchaseOrders = [], isLoading: poLoading, refetch: refetchPO } = usePurchaseOrders();
  const { data: invoices = [], isLoading: invLoading, refetch: refetchInv } = useInvoices();
  const { data: letters = [], isLoading: ilLoading, refetch: refetchIL } = useInternalLetters();
  const savePO = useSavePurchaseOrder();
  const saveInvoice = useSaveInvoice();
  const saveIL = useSaveInternalLetter();
  const saveNotification = useSaveNotification();
  const uploadFile = useUploadFile();
  const { data: poIns = [] } = usePoIns();
  const { data: users = [] } = useUsers();
  const { data: vendors = [] } = useVendors();
  const { data: notifications = [] } = useNotifications();
  const { settings: docSettings } = useDocumentSettings();

  const online = useOnlineStatus();

  const refetchAll = () => { void refetchPO(); void refetchInv(); void refetchIL(); };

  const canVerifyPO = isUserVerifierFor(user?.id, 'po_out', docSettings);
  const canVerifyInvoice = isUserVerifierFor(user?.id, 'invoice', docSettings);
  const canVerifyIL = isUserVerifierFor(user?.id, 'internal_letter', docSettings);

  const initialTab = (searchParams.get('tab') as 'po' | 'invoice' | 'il') || 'po';
  const [activeTab, setActiveTab] = useState<'po' | 'invoice' | 'il'>(initialTab);

  const allowedTabs = useMemo(() => {
    const allowed: ('po' | 'invoice' | 'il')[] = [];
    if (canVerifyPO) allowed.push('po');
    if (canVerifyInvoice) allowed.push('invoice');
    if (canVerifyIL) allowed.push('il');
    return allowed;
  }, [canVerifyPO, canVerifyInvoice, canVerifyIL]);

  // Tab efektif: jika tab aktif tidak diizinkan, fallback ke tab pertama yang diizinkan.
  const effectiveTab = allowedTabs.length > 0 && !allowedTabs.includes(activeTab) ? allowedTabs[0] : activeTab;

  const [rejectModal, setRejectModal] = useState<{ isOpen: boolean, type: 'po' | 'invoice', id: string, docNumber: string }>({ isOpen: false, type: 'po', id: '', docNumber: '' });
  const [rejectReason, setRejectReason] = useState('');

  // IL approve modal state
  const [ilApproveModal, setIlApproveModal] = useState<{ isOpen: boolean; letter: InternalLetter | null }>({ isOpen: false, letter: null });
  const [ilRejectModal, setIlRejectModal] = useState<{ isOpen: boolean; letter: InternalLetter | null }>({ isOpen: false, letter: null });
  const [ilRejectReason, setIlRejectReason] = useState('');
  const [ilVerifNote, setIlVerifNote] = useState('');
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [buktiUrl, setBuktiUrl] = useState<string | null>(null);
  const [isUploadingBukti, setIsUploadingBukti] = useState(false);
  const [isProcessingIL, setIsProcessingIL] = useState(false);

  // Pending items that require THIS user's verification
  const pendingPOs = useMemo(
    () => (canVerifyPO
      ? purchaseOrders
          .filter(p => getDocVerificationSummary(p, 'po_out', docSettings, users).canUserVerifyNow(user?.id))
          .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
      : []),
    [canVerifyPO, purchaseOrders, docSettings, users, user?.id]
  );
  const pendingInvoices = canVerifyInvoice
    ? invoices
        .filter(i => getDocVerificationSummary(i, 'invoice', docSettings, users).canUserVerifyNow(user?.id))
        .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
    : [];
  const pendingILs = canVerifyIL
    ? letters
        .filter(l => getDocVerificationSummary(l, 'internal_letter', docSettings, users).canUserVerifyNow(user?.id))
        .sort((a, b) => new Date(b.created_date || '').getTime() - new Date(a.created_date || '').getTime())
    : [];

  const groupedPOs = React.useMemo(() => {
    const groups = new Map<string, PurchaseOrder[]>();
    pendingPOs.forEach(po => {
      const key = po.quotation_id || po.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(po);
    });
    return Array.from(groups.values());
  }, [pendingPOs]);

  const getCreatorName = (created_by?: string) => {
    if (!created_by) return '-';
    if (created_by.startsWith('USR-')) {
      const u = users.find(u => u.id === created_by);
      if (u) return u.name;
    }
    return created_by;
  };

  const handleApprove = async (type: 'po' | 'invoice', item: PurchaseOrder | Invoice) => {
    if (!window.confirm(`Setujui ${type === 'po' ? 'PO' : 'Invoice'} ${type === 'po' ? (item as PurchaseOrder).po_number : (item as Invoice).invoice_number}?`)) return;
    
    try {
      const docNum = type === 'po' ? (item as PurchaseOrder).po_number : (item as Invoice).invoice_number;
      const docType = type === 'po' ? 'po_out' : 'invoice';
      const approval = applyVerifierApproval(item, docType, user, docSettings, users);
      
      if (type === 'po') {
        await savePO.mutateAsync({
          ...item,
          verification_status: approval.verification_status,
          verifications: approval.verifications,
          verified_by: approval.verified_by,
          verified_date: approval.verified_date
        });
      } else {
        await saveInvoice.mutateAsync({
          ...item,
          verification_status: approval.verification_status,
          verifications: approval.verifications,
          verified_by: approval.verified_by,
          verified_date: approval.verified_date
        });
      }

      // Find target user ID
      let targetUserId = 'staff';
      const reqNotifs = notifications.filter(n => n.ref_id === item.id && n.type === 'verification_request');
      if (reqNotifs.length > 0) {
        reqNotifs.sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
        targetUserId = reqNotifs[0].from_user_id;
      } else if (item.created_by) {
        const creator = users.find(u => u.name === item.created_by || u.id === item.created_by);
        if (creator) targetUserId = creator.id;
      }

      await saveNotification.mutateAsync({
        id: generateId('NOTIF'),
        from_user_id: user?.id || 'system',
        from_user_name: user?.name || 'System',
        to_user_id: targetUserId,
        type: 'verification_result',
        ref_type: type,
        ref_id: item.id,
        ref_number: docNum,
        message: approval.isFullyVerified
          ? `✅ ${type === 'po' ? 'PO' : 'Invoice'} ${docNum} telah terverifikasi penuh (${approval.verified_by}).`
          : `✅ ${type === 'po' ? 'PO' : 'Invoice'} ${docNum} diverifikasi oleh ${user?.name || 'Verifikator'} (menunggu verifikator lain).`,
        is_read: false,
        created_date: new Date().toISOString()
      });
    } catch (e) {
      console.error('Error approving document:', e);
      alert('Gagal menyetujui dokumen.');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectReason.trim()) { alert('Alasan penolakan harus diisi!'); return; }
    
    try {
      const type = rejectModal.type;
      const id = rejectModal.id;
      const docNum = rejectModal.docNumber;
      
      // Find target user ID
      let targetUserId = 'staff';
      const reqNotifs = notifications.filter(n => n.ref_id === id && n.type === 'verification_request');
      if (reqNotifs.length > 0) {
        reqNotifs.sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
        targetUserId = reqNotifs[0].from_user_id;
      }

      if (type === 'po') {
        const po = purchaseOrders.find(p => p.id === id);
        if (po) {
          if (targetUserId === 'staff' && po.created_by) {
            const creator = users.find(u => u.name === po.created_by || u.id === po.created_by);
            if (creator) targetUserId = creator.id;
          }
          const rej = applyVerifierRejection(po, 'po_out', user, rejectReason, docSettings, users);
          await savePO.mutateAsync({ ...po, ...rej });
          await saveNotification.mutateAsync({ id: generateId('NOTIF'), from_user_id: user?.id || 'system', from_user_name: user?.name || 'System', to_user_id: targetUserId, type: 'verification_result', ref_type: 'po', ref_id: id, ref_number: docNum, message: `❌ PO ${docNum} ditolak oleh ${user?.name || 'Verifikator'}. Catatan: ${rejectReason}`, is_read: false, created_date: new Date().toISOString() });
        }
      } else {
        const inv = invoices.find(i => i.id === id);
        if (inv) {
          if (targetUserId === 'staff' && inv.created_by) {
            const creator = users.find(u => u.name === inv.created_by || u.id === inv.created_by);
            if (creator) targetUserId = creator.id;
          }
          const rej = applyVerifierRejection(inv, 'invoice', user, rejectReason, docSettings, users);
          await saveInvoice.mutateAsync({ ...inv, ...rej });
          await saveNotification.mutateAsync({ id: generateId('NOTIF'), from_user_id: user?.id || 'system', from_user_name: user?.name || 'System', to_user_id: targetUserId, type: 'verification_result', ref_type: 'invoice', ref_id: id, ref_number: docNum, message: `❌ Invoice ${docNum} ditolak oleh ${user?.name || 'Verifikator'}. Catatan: ${rejectReason}`, is_read: false, created_date: new Date().toISOString() });
        }
      }
      
      setRejectModal({ isOpen: false, type: 'po', id: '', docNumber: '' });
      setRejectReason('');
    } catch (e) {
      console.error('Error rejecting document:', e);
      alert('Gagal menolak dokumen.');
    }
  };

  const handleBuktiUpload = async (file: File) => {
    setIsUploadingBukti(true);
    try {
      const payload = await prepareUploadPayload(file);
      const url = await uploadFile.mutateAsync(payload);
      setBuktiUrl(typeof url === 'string' ? url : (url as any)?.url);
    } catch { alert('Gagal mengupload bukti transfer'); }
    finally { setIsUploadingBukti(false); }
  };

  const handleILApprove = async () => {
    const letter = ilApproveModal.letter;
    if (!letter || !buktiUrl) return;
    setIsProcessingIL(true);
    try {
      // Find target user ID
      let targetUserId = 'staff';
      const reqNotifs = notifications.filter(n => n.ref_id === letter.id && n.type === 'verification_request');
      if (reqNotifs.length > 0) {
        reqNotifs.sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
        targetUserId = reqNotifs[0].from_user_id;
      } else if (letter.created_by) {
        const creator = users.find(u => u.name === letter.created_by || u.id === letter.created_by);
        if (creator) targetUserId = creator.id;
      }

      const approval = applyVerifierApproval(letter, 'internal_letter', user, docSettings, users, ilVerifNote);
      const updatedLetter = {
        ...letter,
        verification_status: approval.verification_status,
        verifications: approval.verifications,
        verification_note: ilVerifNote,
        verified_by: approval.verified_by,
        verified_date: approval.verified_date,
        bukti_tf_url: buktiUrl,
        updated_date: new Date().toISOString()
      };
      await saveIL.mutateAsync(updatedLetter);

      // Generate updated PDF in background (includes new bukti transfer page)
      const typeSuffix = letter.type && letter.type !== 'Full' ? ` (${letter.type.toUpperCase()})` : '';
      const safeNum = String(letter.internal_letter_number + typeSuffix).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${(letter.vendor_name || '').replace(/\s+/g, '_')}.pdf`;
      generateAndUploadPdf({
        type: 'internal_letter',
        id: letter.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Internal Letter',
        entityName: letter.vendor_name || '',
        docReference: letter.id,
      }).then(url => {
        saveIL.mutate({ ...updatedLetter, dokumen: url });
      }).catch(e => console.warn('PDF generation failed:', e));
      try {
        await saveNotification.mutateAsync({
          id: generateId('NOTIF'),
          from_user_id: user?.id || 'system',
          from_user_name: user?.name || 'System',
          to_user_id: targetUserId,
          type: 'verification_result',
          ref_type: 'internal_letter',
          ref_id: letter.id,
          ref_number: letter.internal_letter_number,
          message: approval.isFullyVerified
            ? `✅ Internal Letter ${letter.internal_letter_number} telah terverifikasi penuh (${approval.verified_by}).`
            : `✅ Internal Letter ${letter.internal_letter_number} diverifikasi oleh ${user?.name || 'Verifikator'} (menunggu verifikator lain).`,
          is_read: false,
          created_date: new Date().toISOString()
        });
      } catch { /* notifikasi opsional */ }
      setIlApproveModal({ isOpen: false, letter: null });
      setBuktiFile(null); setBuktiUrl(null); setIlVerifNote('');
    } catch { alert('Gagal menyimpan verifikasi IL'); }
    finally { setIsProcessingIL(false); }
  };

  const handleILReject = async (e: React.FormEvent) => {
    e.preventDefault();
    const letter = ilRejectModal.letter;
    if (!letter || !ilRejectReason.trim()) { alert('Alasan penolakan harus diisi!'); return; }
    setIsProcessingIL(true);
    try {
      // Find target user ID
      let targetUserId = 'staff';
      const reqNotifs = notifications.filter(n => n.ref_id === letter.id && n.type === 'verification_request');
      if (reqNotifs.length > 0) {
        reqNotifs.sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
        targetUserId = reqNotifs[0].from_user_id;
      } else if (letter.created_by) {
        const creator = users.find(u => u.name === letter.created_by || u.id === letter.created_by);
        if (creator) targetUserId = creator.id;
      }

      const rej = applyVerifierRejection(letter, 'internal_letter', user, ilRejectReason, docSettings, users);
      await saveIL.mutateAsync({
        ...letter,
        ...rej,
        updated_date: new Date().toISOString()
      });
      try {
        await saveNotification.mutateAsync({
          id: generateId('NOTIF'),
          from_user_id: user?.id || 'system',
          from_user_name: user?.name || 'System',
          to_user_id: targetUserId,
          type: 'verification_result',
          ref_type: 'internal_letter',
          ref_id: letter.id,
          ref_number: letter.internal_letter_number,
          message: `❌ Internal Letter ${letter.internal_letter_number} ditolak oleh ${user?.name || 'Pimpinan'}. Catatan: ${ilRejectReason}`,
          is_read: false,
          created_date: new Date().toISOString()
        });
      } catch { /* notifikasi opsional */ }
      setIlRejectModal({ isOpen: false, letter: null });
      setIlRejectReason('');
    } catch { alert('Gagal menolak IL'); }
    finally { setIsProcessingIL(false); }
  };

  const openDoc = (type: string, id: string) => { navigate(`/${type}/${id}`); };

  if (poLoading || invLoading || ilLoading) {
    return online
      ? <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
      : <div className="p-8 flex justify-center"><OfflineState onRetry={refetchAll} /></div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        title="Verifikasi Dokumen" 
        subtitle="Verifikasi PO Out, Invoice, dan Internal Letter yang menunggu persetujuan." 
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Tabs */}
        <div className="flex items-center border-b border-gray-100 overflow-x-auto">
          {canVerifyPO && (
            <button
              onClick={() => setActiveTab('po')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3 sm:py-4 font-medium text-sm whitespace-nowrap shrink-0 transition-colors relative ${effectiveTab === 'po' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
            >
              <ShoppingCart className="w-4 h-4" />
              PO Out
              {pendingPOs.length > 0 && <span className="bg-red-100 text-red-600 py-0.5 px-2 rounded-full text-xs ml-1">{pendingPOs.length}</span>}
              {effectiveTab === 'po' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />}
            </button>
          )}
          {canVerifyInvoice && (
            <button
              onClick={() => setActiveTab('invoice')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3 sm:py-4 font-medium text-sm whitespace-nowrap shrink-0 transition-colors relative ${effectiveTab === 'invoice' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
            >
              <Receipt className="w-4 h-4" />
              Invoice
              {pendingInvoices.length > 0 && <span className="bg-red-100 text-red-600 py-0.5 px-2 rounded-full text-xs ml-1">{pendingInvoices.length}</span>}
              {effectiveTab === 'invoice' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />}
            </button>
          )}
          {canVerifyIL && (
            <button
              onClick={() => setActiveTab('il')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3 sm:py-4 font-medium text-sm whitespace-nowrap shrink-0 transition-colors relative ${effectiveTab === 'il' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
            >
              <Mail className="w-4 h-4" />
              Internal Letter
              {pendingILs.length > 0 && <span className="bg-red-100 text-red-600 py-0.5 px-2 rounded-full text-xs ml-1">{pendingILs.length}</span>}
              {effectiveTab === 'il' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />}
            </button>
          )}
        </div>

        <div className="p-0 overflow-x-auto">
          {/* ─── PO Out Tab ─── */}
          {effectiveTab === 'po' && (
            <>
              <div className="md:hidden divide-y divide-gray-100">
                {groupedPOs.length === 0 ? (
                  <div className="px-4 py-10 text-center text-gray-400">
                    <Check className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">Tidak ada PO Out yang menunggu verifikasi.</p>
                  </div>
                ) : (
                  groupedPOs.flat().map((po) => {
                    const poIn = poIns.find(p => p.quotation_id === po.quotation_id);
                    return (
                      <div key={`m-po-${po.id}`} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold text-blue-700">{po.po_number}</span>
                              {po.type && po.type !== 'Full' && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${po.type === 'DP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>{po.type}</span>
                              )}
                            </div>
                            <p className="text-sm font-semibold text-gray-900 mt-0.5">{po.vendor_name}</p>
                            <p className="text-xs text-gray-500">{poIn?.customer_name || '—'} · {poIn?.po_in_number || '—'}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-gray-900">{formatCurrency(po.total_nilai)}</p>
                            <p className="text-[11px] text-gray-400">{formatDate(po.created_date)}</p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-xs text-gray-500">
                          <span>Dibuat: {getCreatorName(po.created_by)}</span>
                        </div>
                        <VerificationVerifierList doc={po} docType="po_out" compact />
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button onClick={() => openDoc('po', po.id)} className="py-2 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg flex items-center justify-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                          <button onClick={() => handleApprove('po', po)} disabled={savePO.isPending || !online} title={!online ? OFFLINE_HINT : undefined} className="py-2 text-xs font-medium bg-emerald-500 text-white rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><Check className="w-3.5 h-3.5" /> Setuju</button>
                          <button onClick={() => setRejectModal({ isOpen: true, type: 'po', id: po.id, docNumber: po.po_number })} className="py-2 text-xs font-medium bg-red-50 text-red-600 rounded-lg flex items-center justify-center gap-1"><X className="w-3.5 h-3.5" /> Tolak</button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <table className="hidden md:table w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">No. PO</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Vendor</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Nilai</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Dibuat Oleh</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Tanggal</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {groupedPOs.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-400"><Check className="w-8 h-8 mx-auto mb-2 text-gray-300" /><p>Tidak ada PO Out yang menunggu verifikasi.</p></td></tr>
                ) : (
                  groupedPOs.map((group) =>
                    group.map((po, index) => {
                      const poIn = poIns.find(p => p.quotation_id === po.quotation_id);
                      return (
                        <tr key={po.id} className="hover:bg-gray-50/50">
                          {index === 0 && (
                            <td rowSpan={group.length} className="px-5 py-4 align-top border-r border-gray-100 bg-white">
                              <div className="flex flex-col">
                                <span className="font-semibold text-gray-900">{poIn?.customer_name || '—'}</span>
                                <span className="text-xs text-gray-500 font-medium truncate max-w-[150px]" title={poIn?.judul}>{poIn?.judul || '—'}</span>
                                <span className="text-[11px] text-gray-400 font-mono mt-0.5">{poIn?.po_in_number || '—'}</span>
                              </div>
                            </td>
                          )}
                          <td className="px-5 py-4 text-sm font-semibold text-blue-700">
                            <div className="flex items-center gap-2">
                              <span>{po.po_number}</span>
                              {po.type && po.type !== 'Full' && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${po.type === 'DP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>{po.type}</span>
                              )}
                            </div>
                            <VerificationVerifierList doc={po} docType="po_out" compact />
                          </td>
                          <td className="px-5 py-4 text-sm text-gray-900">{po.vendor_name}</td>
                          <td className="px-5 py-4 text-sm font-medium text-gray-900">{formatCurrency(po.total_nilai)}</td>
                          <td className="px-5 py-4 text-sm text-gray-500 italic">{getCreatorName(po.created_by)}</td>
                          <td className="px-5 py-4 text-sm text-gray-500">{formatDate(po.created_date)}</td>
                          <td className="px-5 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => openDoc('po', po.id)} className="px-3 py-1.5 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                              <button onClick={() => handleApprove('po', po)} disabled={savePO.isPending || !online} title={!online ? OFFLINE_HINT : undefined} className="px-3 py-1.5 text-xs font-medium bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><Check className="w-3.5 h-3.5" /> Setuju</button>
                              <button onClick={() => setRejectModal({ isOpen: true, type: 'po', id: po.id, docNumber: po.po_number })} className="px-3 py-1.5 text-xs font-medium bg-red-50 text-red-600 rounded-lg hover:bg-red-100 flex items-center gap-1"><X className="w-3.5 h-3.5" /> Tolak</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )
                )}
              </tbody>
            </table>
            </>
          )}

          {/* ─── Invoice Tab ─── */}
          {effectiveTab === 'invoice' && (
            <>
              <div className="md:hidden divide-y divide-gray-100">
                {pendingInvoices.length === 0 ? (
                  <div className="px-4 py-10 text-center text-gray-400">
                    <Check className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">Tidak ada Invoice yang menunggu verifikasi.</p>
                  </div>
                ) : (
                  pendingInvoices.map((inv) => {
                    const poIn = poIns.find(p => p.id === inv.po_in_id);
                    const custName = poIn?.customer_name || inv.customer_id;
                    return (
                      <div key={`m-inv-${inv.id}`} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-violet-700">{inv.invoice_number}</p>
                            <p className="text-sm font-semibold text-gray-900 mt-0.5">{custName}</p>
                            <p className="text-xs text-gray-500">Dibuat: {getCreatorName(inv.created_by)}</p>
                            <VerificationVerifierList doc={inv} docType="invoice" compact />
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-medium text-gray-700">{formatDate(inv.invoice_date)}</p>
                            <p className="text-[11px] text-gray-400">{formatDate(inv.created_date)}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button onClick={() => openDoc('invoices', inv.id)} className="py-2 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg flex items-center justify-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                          <button onClick={() => handleApprove('invoice', inv)} disabled={saveInvoice.isPending || !online} title={!online ? OFFLINE_HINT : undefined} className="py-2 text-xs font-medium bg-emerald-500 text-white rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><Check className="w-3.5 h-3.5" /> Setuju</button>
                          <button onClick={() => setRejectModal({ isOpen: true, type: 'invoice', id: inv.id, docNumber: inv.invoice_number })} className="py-2 text-xs font-medium bg-red-50 text-red-600 rounded-lg flex items-center justify-center gap-1"><X className="w-3.5 h-3.5" /> Tolak</button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <table className="hidden md:table w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">No. Invoice</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Tanggal Inv</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Dibuat Oleh</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Dibuat Tgl</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pendingInvoices.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-400"><Check className="w-8 h-8 mx-auto mb-2 text-gray-300" /><p>Tidak ada Invoice yang menunggu verifikasi.</p></td></tr>
                ) : (
                  pendingInvoices.map(inv => {
                    const poIn = poIns.find(p => p.id === inv.po_in_id);
                    const custName = poIn?.customer_name || inv.customer_id;
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50/50">
                        <td className="px-5 py-4 text-sm font-semibold text-violet-700">
                          <div>{inv.invoice_number}</div>
                          <VerificationVerifierList doc={inv} docType="invoice" compact />
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-900">{custName}</td>
                        <td className="px-5 py-4 text-sm text-gray-900">{formatDate(inv.invoice_date)}</td>
                        <td className="px-5 py-4 text-sm text-gray-500 italic">{getCreatorName(inv.created_by)}</td>
                        <td className="px-5 py-4 text-sm text-gray-500">{formatDate(inv.created_date)}</td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => openDoc('invoices', inv.id)} className="px-3 py-1.5 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                            <button onClick={() => handleApprove('invoice', inv)} disabled={saveInvoice.isPending || !online} title={!online ? OFFLINE_HINT : undefined} className="px-3 py-1.5 text-xs font-medium bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><Check className="w-3.5 h-3.5" /> Setuju</button>
                            <button onClick={() => setRejectModal({ isOpen: true, type: 'invoice', id: inv.id, docNumber: inv.invoice_number })} className="px-3 py-1.5 text-xs font-medium bg-red-50 text-red-600 rounded-lg hover:bg-red-100 flex items-center gap-1"><X className="w-3.5 h-3.5" /> Tolak</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </>
          )}

          {/* ─── Internal Letter Tab ─── */}
          {effectiveTab === 'il' && (
            <>
              <div className="md:hidden divide-y divide-gray-100">
                {pendingILs.length === 0 ? (
                  <div className="px-4 py-10 text-center text-gray-400">
                    <Check className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">Tidak ada Internal Letter yang menunggu verifikasi.</p>
                  </div>
                ) : (
                  pendingILs.map((letter) => {
                    const vendor = vendors.find(v => v.id === letter.vendor_id);
                    return (
                      <div key={`m-il-${letter.id}`} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold text-violet-700">{letter.internal_letter_number}</span>
                              {letter.type && letter.type !== 'Full' && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${letter.type === 'DP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>{letter.type}</span>
                              )}
                            </div>
                            <p className="text-sm font-semibold text-gray-900 mt-0.5">{letter.vendor_name}</p>
                            <p className="text-xs text-gray-500">{letter.customer_name || '—'}{letter.perihal ? ` · ${letter.perihal}` : ''}</p>
                            {vendor?.bank_name && (
                              <p className="text-[11px] text-gray-400 mt-0.5">{vendor.bank_name} · {vendor.bank_account_number}</p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-gray-900">{formatCurrency(Number(letter.total_nilai))}</p>
                            <p className="text-[11px] text-gray-400">{letter.tanggal ? formatDate(letter.tanggal) : '—'}</p>
                          </div>
                        </div>
                        <div className="text-xs text-gray-500">Dibuat: {getCreatorName(letter.created_by)}</div>
                        <VerificationVerifierList doc={letter} docType="internal_letter" compact />
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button onClick={() => openDoc('internal-letters', letter.id)} className="py-2 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg flex items-center justify-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                          <button onClick={() => { setBuktiFile(null); setBuktiUrl(letter.bukti_tf_url || null); setIlVerifNote(''); setIlApproveModal({ isOpen: true, letter }); }} disabled={!online} title={!online ? OFFLINE_HINT : undefined} className="py-2 text-xs font-medium bg-emerald-500 text-white rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"><Check className="w-3.5 h-3.5" /> Setuju</button>
                          <button onClick={() => { setIlRejectReason(''); setIlRejectModal({ isOpen: true, letter }); }} className="py-2 text-xs font-medium bg-red-50 text-red-600 rounded-lg flex items-center justify-center gap-1"><X className="w-3.5 h-3.5" /> Tolak</button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <table className="hidden md:table w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">No. IL</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Vendor</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Nilai</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Dibuat Oleh</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Tanggal</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pendingILs.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-400"><Check className="w-8 h-8 mx-auto mb-2 text-gray-300" /><p>Tidak ada Internal Letter yang menunggu verifikasi.</p></td></tr>
                ) : (
                  pendingILs.map(letter => {
                    const vendor = vendors.find(v => v.id === letter.vendor_id);
                    return (
                      <tr key={letter.id} className="hover:bg-gray-50/50">
                        <td className="px-5 py-4 text-sm">
                          <div className="flex flex-col">
                            <span className="font-semibold text-gray-900">{letter.customer_name || '—'}</span>
                            <span className="text-[11px] text-gray-400 font-mono">{letter.perihal || ''}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm font-semibold text-violet-700">
                          <div className="flex items-center gap-1.5">
                            <span>{letter.internal_letter_number}</span>
                            {letter.type && letter.type !== 'Full' && (
                              <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${letter.type === 'DP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>{letter.type}</span>
                            )}
                          </div>
                          {letter.tanggal && <div className="text-[11px] text-gray-400 font-sans mt-0.5">{formatDate(letter.tanggal)}</div>}
                          <VerificationVerifierList doc={letter} docType="internal_letter" compact />
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-900">
                          <div className="flex flex-col">
                            <span>{letter.vendor_name}</span>
                            {vendor?.bank_name && <span className="text-[11px] text-gray-400">{vendor.bank_name} · {vendor.bank_account_number}</span>}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm font-medium text-gray-900">{formatCurrency(Number(letter.total_nilai))}</td>
                        <td className="px-5 py-4 text-sm text-gray-500 italic">{getCreatorName(letter.created_by)}</td>
                        <td className="px-5 py-4 text-sm text-gray-500">{letter.created_date ? formatDate(letter.created_date) : '—'}</td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => openDoc('internal-letters', letter.id)} className="px-3 py-1.5 text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Lihat</button>
                            <button
                              onClick={() => { setBuktiFile(null); setBuktiUrl(letter.bukti_tf_url || null); setIlVerifNote(''); setIlApproveModal({ isOpen: true, letter }); }}
                              disabled={!online}
                              title={!online ? OFFLINE_HINT : undefined}
                              className="px-3 py-1.5 text-xs font-medium bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <Check className="w-3.5 h-3.5" /> Setuju
                            </button>
                            <button
                              onClick={() => { setIlRejectReason(''); setIlRejectModal({ isOpen: true, letter }); }}
                              className="px-3 py-1.5 text-xs font-medium bg-red-50 text-red-600 rounded-lg hover:bg-red-100 flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Tolak
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </>
          )}
        </div>
      </div>

      {/* ─── PO/Invoice Reject Modal ─── */}
      {rejectModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-semibold text-gray-900">Tolak Dokumen</h2>
              <button onClick={() => setRejectModal({ isOpen: false, type: 'po', id: '', docNumber: '' })} className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleReject} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <p className="text-sm text-gray-600 mb-2">Anda menolak <span className="font-semibold">{rejectModal.docNumber}</span>. Berikan alasan penolakan:</p>
              <textarea required value={rejectReason} onChange={e => setRejectReason(e.target.value)} className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent min-h-[100px] resize-none" placeholder="Misal: Harga vendor salah, mohon revisi..." />
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setRejectModal({ isOpen: false, type: 'po', id: '', docNumber: '' })} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50">Batal</button>
                <button type="submit" disabled={savePO.isPending || saveInvoice.isPending || !online} title={!online ? OFFLINE_HINT : undefined} className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed">Tolak Dokumen</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── IL Approve Modal (dengan upload bukti transfer) ─── */}
      {ilApproveModal.isOpen && ilApproveModal.letter && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><Banknote className="w-5 h-5 text-emerald-600 shrink-0" /> Konfirmasi Persetujuan IL</h2>
              <button onClick={() => setIlApproveModal({ isOpen: false, letter: null })} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"><X className="w-4 h-4 text-gray-400" /></button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {/* Vendor bank info */}
              {(() => {
                const vendor = vendors.find(v => v.id === ilApproveModal.letter?.vendor_id);
                return vendor ? (
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                    <p className="text-xs font-semibold text-blue-700 mb-2 uppercase tracking-wide">Info Rekening Vendor</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 text-sm">
                      <div className="text-gray-500">Vendor</div><div className="font-medium text-gray-900">{vendor.vendor_name}</div>
                      <div className="text-gray-500">Bank</div><div className="font-medium text-gray-900">{vendor.bank_name || '-'}</div>
                      <div className="text-gray-500">No. Rekening</div><div className="font-medium text-gray-900 font-mono">{vendor.bank_account_number || '-'}</div>
                      <div className="text-gray-500">Atas Nama</div><div className="font-medium text-gray-900">{vendor.bank_account_name || '-'}</div>
                    </div>
                  </div>
                ) : null;
              })()}
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                <p className="text-xs text-amber-700 font-medium">Total yang ditransfer: <span className="text-base font-bold">{formatCurrency(Number(ilApproveModal.letter?.total_nilai))}</span></p>
              </div>
              {/* Upload bukti */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Bukti Transfer <span className="text-red-500">*</span></label>
                <CameraUploadControls
                  accept="image/*,application/pdf"
                  fileName={buktiFile?.name || null}
                  existingLabel={buktiUrl ? '✅ Bukti terupload' : undefined}
                  isUploading={isUploadingBukti}
                  onFileSelect={(file) => {
                    setBuktiFile(file);
                    void handleBuktiUpload(file);
                  }}
                  onClear={() => {
                    setBuktiFile(null);
                    setBuktiUrl(null);
                  }}
                />
              </div>
              {/* Optional note */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Catatan (opsional)</label>
                <textarea value={ilVerifNote} onChange={e => setIlVerifNote(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm resize-none" rows={2} placeholder="Tambahkan catatan jika ada..." />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-6 py-3 sm:py-4 bg-gray-50 border-t border-gray-100 shrink-0">
              <button onClick={() => setIlApproveModal({ isOpen: false, letter: null })} disabled={isProcessingIL || isUploadingBukti} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">Batal</button>
              <button onClick={handleILApprove} disabled={isProcessingIL || isUploadingBukti || !buktiUrl || !online} title={!online ? OFFLINE_HINT : undefined} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed">
                {isProcessingIL ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Konfirmasi & Setujui
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── IL Reject Modal ─── */}
      {ilRejectModal.isOpen && ilRejectModal.letter && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><X className="w-5 h-5 text-red-500" /> Tolak Internal Letter</h2>
              <button onClick={() => setIlRejectModal({ isOpen: false, letter: null })} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"><X className="w-4 h-4 text-gray-400" /></button>
            </div>
            <form onSubmit={handleILReject} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <p className="text-sm text-gray-600">Anda menolak <span className="font-semibold">{ilRejectModal.letter.internal_letter_number}</span>. Berikan alasan penolakan:</p>
              <textarea required value={ilRejectReason} onChange={e => setIlRejectReason(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-red-400 focus:border-transparent min-h-[100px] resize-none text-sm" placeholder="Misal: Harga tidak sesuai, mohon revisi..." />
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setIlRejectModal({ isOpen: false, letter: null })} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50">Batal</button>
                <button type="submit" disabled={isProcessingIL || !online} title={!online ? OFFLINE_HINT : undefined} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed">
                  {isProcessingIL ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Tolak IL
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
