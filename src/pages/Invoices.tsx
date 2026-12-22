import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Receipt, Plus, X, Trash2, Printer, Pencil, SendHorizonal, BadgeCheck, HandCoins, FileText } from 'lucide-react';
import { PageHeader, Button } from '@/components/ui';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import TableToolbar from '@/components/TableToolbar';
import { useInvoicesPaged, useInvoicePoInIds, useSaveInvoice, useDeleteInvoice, usePoIns, useCustomers, useCompany, fetchApi, useSaveNotification, useUsers, useUploadFile, useInquiries, useSaveInquiry, useNeracas, useNeracaQuotations, useDocumentSettings } from '@/hooks/useData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { formatDate, getDriveImageUrl, generateId } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { buildInitialVerificationState, resetVerificationOnRequest } from '@/lib/documentSettings';
import { VerificationVerifierList } from '@/components/VerificationStatusPanel';
import SearchableSelect from '@/components/SearchableSelect';
import { toast } from '@/store/toastStore';
import { generateAndUploadPdf } from '@/lib/pdfGenerator';
import DraftIndicator from '@/components/DraftIndicator';
import OfflineState from '@/components/OfflineState';
import { useFormDraft } from '@/hooks/useFormDraft';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

// Helper di scope modul agar pemanggilan impure tidak dilakukan di dalam scope komponen
function makeInvoiceId(): string {
  return generateId('INV');
}

function makeTimestampId(): string {
  return generateId('ROW');
}

// Bentuk isian yang disimpan sebagai draft lokal (anti-putus koneksi).
interface InvoiceCreateDraft {
  selectedPoId: string;
  invoiceNumber: string;
  invoiceDate: string;
  deliveryAddress: string;
}

interface InvoicePaymentDraft {
  paymentDate: string;
  paymentNote: string;
}

export default function Invoices() {
  const online = useOnlineStatus();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('Semua');
  const debouncedSearch = useDebouncedValue(searchTerm, 300);
  const { data: invoicesData, isLoading: loadingInv, refetch: refetchInv } = useInvoicesPaged({
    search: debouncedSearch || undefined,
    paymentStatus: paymentStatusFilter === 'Semua' ? undefined : paymentStatusFilter,
    limit: rowsPerPage,
    offset: (currentPage - 1) * rowsPerPage,
  });
  const invoices = useMemo(() => invoicesData?.items ?? [], [invoicesData]);
  const total = invoicesData?.total ?? 0;
  const { data: invoicePoInIds = [] } = useInvoicePoInIds();
  const usedPoInIds = useMemo(
    () => new Set(invoicePoInIds.map(i => i.po_in_id).filter(Boolean) as string[]),
    [invoicePoInIds]
  );
  const { data: poIns = [], isLoading: loadingPo, refetch: refetchPoIns } = usePoIns();
  const { data: customers = [] } = useCustomers();
  const { data: company } = useCompany();
  const { data: users = [] } = useUsers();
  const { settings: docSettings } = useDocumentSettings();
  const saveInvoice = useSaveInvoice();
  const deleteInvoice = useDeleteInvoice();
  const saveNotification = useSaveNotification();
  const uploadFile = useUploadFile();
  const user = useAuthStore(state => state.user);

  const { data: inquiries = [] } = useInquiries();
  const saveInquiry = useSaveInquiry();
  const { data: neracas = [] } = useNeracas();
  const { data: quotations = [] } = useNeracaQuotations();

  const [showModal, setShowModal] = useState(false);
  const [editModal, setEditModal] = useState<{ isOpen: boolean; invoice: typeof invoices[0] | null }>({ isOpen: false, invoice: null });
  
  // Payment Modal States
  const [paymentModal, setPaymentModal] = useState<{ isOpen: boolean; invoice: any }>({ isOpen: false, invoice: null });
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentFile, setPaymentFile] = useState<File | null>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [selectedPoId, setSelectedPoId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [addressOptions, setAddressOptions] = useState<{ label: string; value: string }[]>([]);
  const [addressChoice, setAddressChoice] = useState<string>('');
  const [isCreating, setIsCreating] = useState(false);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null; title: string }>({ isOpen: false, id: null, title: '' });

  const isLoading = loadingInv || loadingPo;
  const refetchAll = () => { void refetchInv(); void refetchPoIns(); };
  const [requestingVerificationId, setRequestingVerificationId] = useState<string | null>(null);

  // ── Draft autosave lokal (anti-putus koneksi) ──────────────────────────────
  const { load: loadInvDraft, save: saveInvDraft, clear: clearInvDraft, savedAt: invSavedAt, restored: invRestored } =
    useFormDraft<InvoiceCreateDraft>('invoice-new', { enabled: showModal });
  const { load: loadPayDraft, save: savePayDraft, clear: clearPayDraft, savedAt: paySavedAt, restored: payRestored } =
    useFormDraft<InvoicePaymentDraft>(
      paymentModal.invoice ? `invoice-pay:${paymentModal.invoice.id}` : null,
      { enabled: paymentModal.isOpen }
    );

  // Pulihkan draft saat modal Buat Invoice dibuka.
  const [prevShowModal, setPrevShowModal] = useState(showModal);
  if (showModal !== prevShowModal) {
    setPrevShowModal(showModal);
    if (showModal) {
      const d = loadInvDraft();
      if (d) {
        setSelectedPoId(d.selectedPoId ?? '');
        setInvoiceNumber(d.invoiceNumber ?? '');
        if (d.invoiceDate) setInvoiceDate(d.invoiceDate);
        setDeliveryAddress(d.deliveryAddress ?? '');
        const po = poIns.find(p => p.id === (d.selectedPoId ?? ''));
        const cust = po
          ? customers.find(c => (po.customer_id && c.id === po.customer_id) || (po.customer_name && c.company_name === po.customer_name))
          : undefined;
        const opts: { label: string; value: string }[] = [];
        if (cust?.office_address) opts.push({ label: 'Alamat Kantor', value: cust.office_address });
        if (cust?.warehouse_address) opts.push({ label: 'Alamat Gudang', value: cust.warehouse_address });
        setAddressOptions(opts);
        setAddressChoice(d.deliveryAddress && opts.some(o => o.value === d.deliveryAddress) ? d.deliveryAddress : '');
      }
    }
  }

  // Pulihkan draft saat modal pembayaran dibuka (per invoice).
  const [prevPayOpen, setPrevPayOpen] = useState(paymentModal.isOpen);
  if (paymentModal.isOpen !== prevPayOpen) {
    setPrevPayOpen(paymentModal.isOpen);
    if (paymentModal.isOpen) {
      const d = loadPayDraft();
      if (d) {
        if (d.paymentDate) setPaymentDate(d.paymentDate);
        setPaymentNote(d.paymentNote ?? '');
      }
    }
  }

  // Simpan draft otomatis saat isian berubah.
  useEffect(() => {
    if (!showModal) return;
    saveInvDraft({ selectedPoId, invoiceNumber, invoiceDate, deliveryAddress });
  }, [showModal, saveInvDraft, selectedPoId, invoiceNumber, invoiceDate, deliveryAddress]);

  useEffect(() => {
    if (!paymentModal.isOpen || !paymentModal.invoice) return;
    savePayDraft({ paymentDate, paymentNote });
  }, [paymentModal.isOpen, paymentModal.invoice, savePayDraft, paymentDate, paymentNote]);

  const toInputDate = (d?: string): string => {
    if (!d) return new Date().toISOString().split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    const parsed = new Date(d);
    if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
    return new Date().toISOString().split('T')[0];
  };

  // auto-fill address when PO In selected
  const handlePoSelect = async (poId: string) => {
    setSelectedPoId(poId);
    if (!poId) { setDeliveryAddress(''); setAddressOptions([]); setAddressChoice(''); return; }
    const po = poIns.find(p => p.id === poId);
    if (po) {
      const cust = customers.find(c => 
        (po.customer_id && c.id === po.customer_id) ||
        (po.customer_name && c.company_name === po.customer_name)
      );
      const opts: { label: string; value: string }[] = [];
      if (cust?.office_address) opts.push({ label: 'Alamat Kantor', value: cust.office_address });
      if (cust?.warehouse_address) opts.push({ label: 'Alamat Gudang', value: cust.warehouse_address });
      setAddressOptions(opts);
      const firstAddr = opts[0]?.value || '';
      setAddressChoice(firstAddr);
      setDeliveryAddress(firstAddr);
    }
    // generate invoice number
    try {
      const nextNum = await fetchApi('getNextInvoiceNumber');
      setInvoiceNumber(nextNum);
    } catch {
      const now = new Date();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      const sn = company?.short_name || 'MPA';
      setInvoiceNumber(`1/INV/${sn}/${mm}.${yyyy}`);
    }
  };

  const handleCreate = async () => {
    if (!selectedPoId || !invoiceNumber) return;
    const po = poIns.find(p => p.id === selectedPoId);
    if (!po) return;
    setIsCreating(true);
    try {
      const initVerif = buildInitialVerificationState('invoice', user, docSettings, users);
      const data = {
        id: makeInvoiceId(),
        po_in_id: po.id,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        customer_id: po.customer_id,
        delivery_address: deliveryAddress,
        created_by: user?.id || '',
        verification_status: initVerif.verification_status as any,
        verifications: initVerif.verifications,
        verified_by: initVerif.verified_by,
        verified_date: initVerif.verified_date,
        created_date: new Date().toISOString(),
        updated_date: new Date().toISOString(),
      };
      await saveInvoice.mutateAsync(data);

      if (initVerif.notifyUserIds.length > 0) {
        try {
          await saveNotification.mutateAsync({
            id: makeTimestampId(),
            from_user_id: user?.id || 'system',
            from_user_name: user?.name || 'System',
            to_user_id: initVerif.notifyUserIds.join(','),
            type: 'verification_request',
            ref_type: 'invoice',
            ref_id: data.id,
            ref_number: invoiceNumber,
            message: `${user?.name || 'Verifikator'} membuat Invoice ${invoiceNumber} dan menunggu verifikasi lanjutan`,
            is_read: false,
            created_date: new Date().toISOString()
          });
        } catch { /* ignore */ }
      }

      // Generate PDF in background (non-blocking)
      const cCode = customers.find(c => c.id === po.customer_id)?.code || '';
      const safeNum = String(invoiceNumber).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${cCode}.pdf`;
      generateAndUploadPdf({
        type: 'invoice',
        id: data.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Invoice',
        entityName: po.customer_name || '',
        docReference: data.id,
      }).then(pdfUrl => {
        saveInvoice.mutate({ ...data, dokumen: pdfUrl });
      }).catch(e => console.warn('Invoice PDF generation failed:', e));

      const qt = quotations.find(q => q.id === po.quotation_id);
      const neraca = neracas.find(n => n.id === qt?.neraca_id);
      const inquiry = inquiries.find(i => i.id === neraca?.inquiry_id);
      
      if (inquiry && inquiry.status !== 'Invoice' && inquiry.status !== 'Selesai') {
        saveInquiry.mutate({ ...inquiry, status: 'Invoice', updated_date: new Date().toISOString() });
      }

      clearInvDraft();
      setShowModal(false);
      resetModal();
      toast.success('Invoice berhasil dibuat');
    } catch {
      toast.error('Gagal membuat Invoice');
    } finally {
      setIsCreating(false);
    }
  };


  const handlePaymentSubmit = async () => {
    if (!paymentModal.invoice) return;
    setIsCreating(true);
    try {
      let fileUrl = '';
      if (paymentFile) {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.readAsDataURL(paymentFile);
        });
        const res = await uploadFile.mutateAsync({ 
          filename: paymentFile.name, 
          mimeType: paymentFile.type, 
          base64,
          module: 'Invoice',
          entityName: paymentModal.invoice.customer_name || paymentModal.invoice.customer_id || '',
          docReference: paymentModal.invoice.invoice_number || paymentModal.invoice.id
        });
        fileUrl = typeof res === 'string' ? res : (res as any)?.url || '';
      }

      const updatedInvoice = {
        ...paymentModal.invoice,
        payment_status: 'Lunas',
        payment_date: paymentDate,
        payment_proof_url: fileUrl || paymentModal.invoice.payment_proof_url,
        payment_note: paymentNote,
        updated_date: new Date().toISOString(),
      };
      await saveInvoice.mutateAsync(updatedInvoice);

      // Generate updated PDF in background including the payment proof page
      const po = poIns.find(p => p.id === paymentModal.invoice?.po_in_id);
      const cCode = customers.find(c => c.id === paymentModal.invoice?.customer_id)?.code || '';
      const safeNum = String(paymentModal.invoice?.invoice_number).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${cCode}.pdf`;
      generateAndUploadPdf({
        type: 'invoice',
        id: paymentModal.invoice.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Invoice',
        entityName: po?.customer_name || '',
        docReference: paymentModal.invoice.id,
      }).then(pdfUrl => {
        saveInvoice.mutate({ ...updatedInvoice, dokumen: pdfUrl });
      }).catch(e => console.warn('Invoice PDF generation failed after payment:', e));

      const qt = quotations.find(q => q.id === po?.quotation_id);
      const neraca = neracas.find(n => n.id === qt?.neraca_id);
      const inquiry = inquiries.find(i => i.id === neraca?.inquiry_id);
      if (inquiry && inquiry.status !== 'Selesai') {
        saveInquiry.mutate({ ...inquiry, status: 'Selesai', updated_date: new Date().toISOString() });
      }

      clearPayDraft();
      setPaymentModal({ isOpen: false, invoice: null });
      setPaymentFile(null);
      setPaymentNote('');
      toast.success('Invoice berhasil ditandai Lunas');
    } catch {
      toast.error('Gagal menandai lunas');
    } finally {
      setIsCreating(false);
    }
  };

  const handleEdit = async () => {
    if (!editModal.invoice) return;
    const inv = editModal.invoice;
    setIsCreating(true);
    try {
      const updatedInvoice = {
        ...inv,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        delivery_address: deliveryAddress,
        updated_date: new Date().toISOString(),
      };
      await saveInvoice.mutateAsync(updatedInvoice);

      // Generate updated PDF in background (replaces existing file by name)
      const po = poIns.find(p => p.id === inv.po_in_id);
      const cCode = customers.find(c => c.id === inv.customer_id)?.code || '';
      const safeNum = String(invoiceNumber).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${cCode}.pdf`;
      generateAndUploadPdf({
        type: 'invoice',
        id: inv.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Invoice',
        entityName: po?.customer_name || '',
        docReference: inv.id,
      }).then(pdfUrl => {
        saveInvoice.mutate({ ...updatedInvoice, dokumen: pdfUrl });
      }).catch(e => console.warn('Invoice PDF generation failed:', e));

      setEditModal({ isOpen: false, invoice: null });
      resetModal();
      toast.success('Invoice berhasil diperbarui');
    } catch {
      toast.error('Gagal mengupdate Invoice');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRequestVerification = async (invoice: typeof invoices[0]) => {
    if (!window.confirm(`Minta verifikasi untuk Invoice: ${invoice.invoice_number}?`)) return;
    setRequestingVerificationId(invoice.id);
    const reqState = resetVerificationOnRequest('invoice', user, docSettings, users);
    try {
      await saveInvoice.mutateAsync({
        ...invoice,
        verification_status: reqState.verification_status as any,
        verifications: reqState.verifications,
        verification_note: reqState.verification_note,
        ...(reqState.verified_by ? { verified_by: reqState.verified_by, verified_date: reqState.verified_date } : {}),
        updated_date: new Date().toISOString()
      });
    } catch {
      alert('Gagal mengubah status Invoice');
      setRequestingVerificationId(null);
      return;
    }

    if (reqState.notifyUserIds.length > 0) {
      try {
        await saveNotification.mutateAsync({
          id: makeTimestampId(),
          from_user_id: user?.id || 'system',
          from_user_name: user?.name || 'System',
          to_user_id: reqState.notifyUserIds.join(','),
          type: 'verification_request',
          ref_type: 'invoice',
          ref_id: invoice.id,
          ref_number: invoice.invoice_number,
          message: `User ${user?.name} meminta verifikasi Invoice: ${invoice.invoice_number}`,
          is_read: false,
          created_date: new Date().toISOString()
        });
      } catch (e) {
        console.warn('Notifikasi gagal dikirim, tapi status Invoice sudah diubah:', e);
      }
    }
    setRequestingVerificationId(null);
  };

  const openEdit = (inv: typeof invoices[0]) => {
    setInvoiceNumber(inv.invoice_number);
    setInvoiceDate(inv.invoice_date ? new Date(inv.invoice_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setDeliveryAddress(inv.delivery_address || '');
    // Rebuild address options from customer
    const po = poIns.find(p => p.id === inv.po_in_id);
    const cust = customers.find(c => c.id === po?.customer_id || c.company_name === po?.customer_name);
    const opts: { label: string; value: string }[] = [];
    if (cust?.office_address) opts.push({ label: 'Alamat Kantor', value: cust.office_address });
    if (cust?.warehouse_address) opts.push({ label: 'Alamat Gudang', value: cust.warehouse_address });
    setAddressOptions(opts);
    // match saved address to option
    const matched = opts.find(o => o.value === inv.delivery_address);
    setAddressChoice(matched ? matched.value : inv.delivery_address || '');
    setEditModal({ isOpen: true, invoice: inv });
  };

  const resetModal = () => {
    setSelectedPoId('');
    setInvoiceNumber('');
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    setDeliveryAddress('');
    setAddressOptions([]);
    setAddressChoice('');
  };

  const dataWithDetails = useMemo(() => {
    return invoices.map(inv => {
      const po = poIns.find(p => p.id === inv.po_in_id);
      return {
        ...inv,
        customer_name: po?.customer_name || '-',
        no_po: po?.po_in_number || '-',
        judul_po: po?.judul || '-',
      };
    });
  }, [invoices, poIns]);

  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));

  const selectedPo = poIns.find(p => p.id === selectedPoId);

  const renderModal = (isEdit: boolean) => (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[92vh] overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">{isEdit ? 'Edit Invoice' : 'Tambah Invoice'}</h2>
          <button onClick={() => { if (isEdit) { setEditModal({ isOpen: false, invoice: null }); } else { setShowModal(false); } resetModal(); }} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          {!isEdit && <DraftIndicator savedAt={invSavedAt} restored={invRestored} onClear={clearInvDraft} />}
          {!isEdit && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">Pilih PO In</label>
              <SearchableSelect
                options={poIns.map(po => {
                  const isUsed = usedPoInIds.has(po.id);
                  return {
                    value: po.id,
                    label: `${po.po_in_number || po.id} — ${po.customer_name}${isUsed ? ' (Sudah dibuat)' : ''}`,
                    disabled: isUsed,
                  };
                })}
                value={selectedPoId}
                onChange={handlePoSelect}
                placeholder="-- Pilih PO In --"
              />
            </div>
          )}

          {(isEdit || selectedPoId) && (
            <>
              {!isEdit && selectedPo && (
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-800">
                  <div><span className="font-medium">Customer:</span> {selectedPo.customer_name}</div>
                  <div><span className="font-medium">Judul:</span> {selectedPo.judul}</div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Nomor Invoice</label>
                <input
                  value={invoiceNumber}
                  onChange={e => setInvoiceNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="1/INV/MPA/08.2026"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Tanggal Invoice</label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={e => setInvoiceDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Alamat Pengiriman Invoice</label>
                {addressOptions.length > 0 ? (
                  <div className="space-y-2">
                    {addressOptions.map(opt => (
                      <label
                        key={opt.value}
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          addressChoice === opt.value
                            ? 'border-blue-400 bg-blue-50'
                            : 'border-gray-200 hover:border-blue-200 hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="address_choice"
                          value={opt.value}
                          checked={addressChoice === opt.value}
                          onChange={() => { setAddressChoice(opt.value); setDeliveryAddress(opt.value); }}
                          className="mt-0.5 accent-blue-600 shrink-0"
                        />
                        <div>
                          <div className="text-xs font-semibold text-gray-800">{opt.label}</div>
                          <div className="text-xs text-gray-500 mt-0.5">{opt.value}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    value={deliveryAddress}
                    onChange={e => setDeliveryAddress(e.target.value)}
                    rows={3}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                    placeholder="Alamat pengiriman..."
                  />
                )}
              </div>
            </>
          )}
        </div>
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 flex justify-end gap-3 shrink-0">
          <Button variant="secondary" onClick={() => { if (isEdit) { setEditModal({ isOpen: false, invoice: null }); } else { setShowModal(false); } resetModal(); }}>Batal</Button>
          <Button
            variant="primary"
            requiresConnection
            onClick={isEdit ? handleEdit : handleCreate}
            disabled={(!isEdit && !selectedPoId) || !invoiceNumber || isCreating}
          >
            {isCreating ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            {isEdit ? 'Simpan' : 'Buat Invoice'}
          </Button>
        </div>
      </div>
    </div>
  );


  const renderPaymentModal = () => {
    const inv = paymentModal.invoice;
    const isAlreadyLunas = inv?.payment_status === 'Lunas' || !!inv?.payment_proof_url;
    const po = poIns.find(p => p.id === inv?.po_in_id);
    const cust = customers.find(c => c.id === inv?.customer_id);
    const custName = inv?.customer_name || cust?.company_name || po?.customer_name || '-';

    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 p-2 sm:p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh]">
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 shrink-0">
            <h2 className="text-base font-semibold text-gray-900 truncate pr-2">
              {isAlreadyLunas ? 'Edit Bukti / Pembayaran Invoice' : 'Tandai Invoice Lunas'}
            </h2>
            <button onClick={() => { setPaymentModal({ isOpen: false, invoice: null }); setPaymentFile(null); setPaymentNote(''); }} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors shrink-0">
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>
          <div className="p-4 sm:p-6 overflow-y-auto">
            <DraftIndicator savedAt={paySavedAt} restored={payRestored} onClear={clearPayDraft} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Kolom Kiri: Info & Input Tanggal/Catatan */}
              <div className="space-y-4">
                <div className="bg-green-50 border border-green-100 rounded-xl p-3.5 text-sm text-green-900 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-green-700 font-medium">No. Invoice:</span>
                    <span className="font-semibold text-green-950">{inv?.invoice_number}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-green-700 font-medium">Customer:</span>
                    <span className="font-semibold text-green-950 truncate max-w-[200px]" title={custName}>{custName}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Tanggal Pembayaran</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={e => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Catatan Pembayaran (opsional)</label>
                  <textarea
                    value={paymentNote}
                    onChange={e => setPaymentNote(e.target.value)}
                    rows={4}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                    placeholder="Catatan pembayaran / keterangan..."
                  />
                </div>
              </div>

              {/* Kolom Kanan: Bukti Transfer & Upload File */}
              <div className="flex flex-col">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Bukti Transfer {isAlreadyLunas ? '(Ganti File)' : '(opsional)'}
                </label>

                {inv?.payment_proof_url ? (
                  <div className="mb-3 p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0 text-emerald-700">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-emerald-950">Bukti Transfer Saat Ini</p>
                            <a
                              href={inv.payment_proof_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-emerald-700 font-medium hover:underline inline-flex items-center gap-1"
                            >
                              Lihat File ↗
                            </a>
                          </div>
                        </div>
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full shrink-0">
                          Terupload
                        </span>
                      </div>

                      <div className="bg-white border border-emerald-100 rounded-lg p-2 flex items-center justify-center overflow-hidden max-h-40">
                        <img
                          src={getDriveImageUrl(inv.payment_proof_url)}
                          alt="Bukti Transfer Sebelumnya"
                          referrerPolicy="no-referrer"
                          className="max-h-36 max-w-full object-contain rounded"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    </div>
                    <p className="text-[10.5px] text-gray-500 mt-2">
                      Pilih file di bawah hanya jika ingin mengganti bukti transfer di atas.
                    </p>
                  </div>
                ) : (
                  <div className="mb-3 p-4 bg-gray-50 border border-gray-200 rounded-xl text-center flex-1 flex flex-col items-center justify-center text-gray-400">
                    <FileText className="w-8 h-8 mb-1 text-gray-300" />
                    <span className="text-xs">Belum ada bukti transfer terupload</span>
                  </div>
                )}

                <div>
                  <input
                    type="file"
                    onChange={e => setPaymentFile(e.target.files?.[0] || null)}
                    className="w-full px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 file:mr-3 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    accept="image/*,.pdf"
                  />
                  {paymentFile && (
                    <p className="text-xs text-blue-600 mt-1 font-medium truncate">File baru: {paymentFile.name}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50/50 shrink-0">
            <Button variant="secondary" onClick={() => { setPaymentModal({ isOpen: false, invoice: null }); setPaymentFile(null); setPaymentNote(''); }}>Batal</Button>
            <Button
              variant="primary"
              requiresConnection
              onClick={handlePaymentSubmit}
              disabled={isCreating}
            >
              {isCreating ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Simpan Pembayaran
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoice"
        subtitle={`${total} Invoice`}
        action={
          <Button variant="primary" requiresConnection onClick={() => { resetModal(); setShowModal(true); }}>
            <Plus className="w-4 h-4" />
            Tambah Invoice
          </Button>
        }
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <TableToolbar
          search={searchTerm}
          onSearchChange={v => { setSearchTerm(v); setCurrentPage(1); }}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={v => { setRowsPerPage(v); setCurrentPage(1); }}
          totalRows={total}
          searchPlaceholder="Cari No Invoice, Customer..."
        >
          <select
            value={paymentStatusFilter}
            onChange={(e) => { setPaymentStatusFilter(e.target.value); setCurrentPage(1); }}
            className="w-full sm:w-auto px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white font-medium text-gray-700"
          >
            <option value="Semua">Semua Status Bayar</option>
            <option value="Belum Dibayar">Belum Dibayar</option>
            <option value="Lunas">Lunas</option>
          </select>
        </TableToolbar>

        {isLoading ? (
          online ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-500" /></div>
          ) : (
            <OfflineState onRetry={refetchAll} />
          )
        ) : dataWithDetails.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-gray-500">
            <Receipt className="w-12 h-12 text-gray-300 mb-3" />
            <p>Belum ada data Invoice.</p>
            <p className="text-sm mt-1">Klik tombol "Tambah Invoice" untuk membuat Invoice baru.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm divide-y divide-gray-100">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Customer</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">No. Invoice</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Alamat Pengiriman</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status Verifikasi</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status Bayar</th>
                  {user?.is_super_admin && <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Dikerjakan Oleh</th>}
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase min-w-[200px]">Bukti Transfer</th>
                  <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {dataWithDetails.map(item => (
                  <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-4 align-top border-r border-gray-100">
                      <div className="font-semibold text-gray-900">{item.customer_name}</div>
                      <div className="font-mono text-xs text-gray-500 mt-0.5">{item.no_po}</div>
                    </td>
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-blue-700">
                      <div>{item.invoice_number}</div>
                      <div className="text-[11px] text-gray-400 font-sans mt-0.5">{formatDate(item.invoice_date)}</div>
                    </td>
                    <td className="px-5 py-4 align-middle max-w-[200px] truncate text-gray-900" title={item.delivery_address}>{item.delivery_address || '-'}</td>
                    <td className="px-5 py-4 align-middle">
                      <VerificationVerifierList doc={item} docType="invoice" compact />
                    </td>
                    <td className="px-5 py-4 align-middle">
                      {item.payment_status === 'Lunas' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20">
                          <BadgeCheck className="w-3 h-3" />
                          Lunas
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20 whitespace-nowrap">
                          Belum Dibayar
                        </span>
                      )}
                    </td>
                    {user?.is_super_admin && <td className="px-5 py-4 align-top italic text-gray-500">{users.find(u => u.id === item.created_by)?.name || item.created_by || '-'}</td>}
                    <td className="px-5 py-4 align-top">
                      {item.payment_status === 'Lunas' && (
                        <div className="space-y-1.5">
                          {item.payment_date && <div className="text-[11px] text-gray-600">Tgl: <span className="font-medium text-gray-900">{formatDate(item.payment_date)}</span></div>}
                          {item.payment_proof_url && (
                            <a href={item.payment_proof_url} target="_blank" rel="noreferrer"
                               className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors">
                              <FileText className="w-3 h-3 mr-1" />
                              Dokumen Bukti
                            </a>
                          )}
                          {item.payment_note && <div className="text-[11px] text-gray-500 italic max-w-[200px]">"{item.payment_note}"</div>}
                          <div className="pt-1">
                            <button
                              onClick={() => {
                                setPaymentDate(toInputDate(item.payment_date));
                                setPaymentNote(item.payment_note || '');
                                setPaymentModal({ isOpen: true, invoice: item });
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-500 hover:text-blue-600 transition-colors"
                              title="Edit Bukti Transfer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit Bukti TF
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                        {item.verification_status === 'Terverifikasi' && item.payment_status !== 'Lunas' && (
                          <button
                            onClick={() => {
                              setPaymentDate(toInputDate());
                              setPaymentNote('');
                              setPaymentModal({ isOpen: true, invoice: item });
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-md transition-colors whitespace-nowrap"
                            title="Tandai Lunas"
                          >
                            <HandCoins className="w-3 h-3" />
                            Tandai Lunas
                          </button>
                        )}
                        {(item.verification_status === 'Perlu Verifikasi' || item.verification_status === 'Ditolak') && (
                          <button
                            onClick={() => handleRequestVerification(item)}
                            disabled={requestingVerificationId === item.id}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap"
                            title="Minta Verifikasi"
                          >
                            {requestingVerificationId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <SendHorizonal className="w-3 h-3" />}
                            Minta Verifikasi
                          </button>
                        )}
                        <button
                          onClick={() => navigate(`/invoices/${item.id}`)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Cetak / Detail Invoice"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEdit(item)}
                          className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
                          title="Edit Invoice"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteModal({ isOpen: true, id: item.id, title: `Hapus Invoice ${item.invoice_number}` })}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Hapus Invoice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 text-sm">
            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">←</button>
            <span className="text-gray-500">Hal {currentPage} / {totalPages}</span>
            <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">→</button>
          </div>
        )}
      </div>

      {showModal && renderModal(false)}
      {editModal.isOpen && renderModal(true)}
      {paymentModal.isOpen && renderPaymentModal()}

      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={() => {
          if (deleteModal.id) deleteInvoice.mutate(deleteModal.id, { onSuccess: () => setDeleteModal(prev => ({ ...prev, isOpen: false })) });
        }}
        title={deleteModal.title}
        description="Yakin ingin menghapus Invoice ini? Aksi ini tidak dapat dibatalkan."
        isLoading={deleteInvoice.isPending}
      />
    </div>
  );
}
