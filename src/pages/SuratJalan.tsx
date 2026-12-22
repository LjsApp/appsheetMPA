import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, FileText, Plus, X, Trash2, Printer, Edit2 } from 'lucide-react';
import { PageHeader, Button } from '@/components/ui';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import TableToolbar from '@/components/TableToolbar';
import DraftIndicator from '@/components/DraftIndicator';
import OfflineState from '@/components/OfflineState';
import { useFormDraft } from '@/hooks/useFormDraft';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useSuratJalanPaged, useSuratJalanPoInIds, useSaveSuratJalan, usePoIns, useDeleteSuratJalan, fetchApi, useUploadFile, useCustomers } from '@/hooks/useData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { POIn } from '@/types';
import { useAuthStore } from '@/store/authStore';
import { generateAndUploadPdf } from '@/lib/pdfGenerator';
import SearchableSelect from '@/components/SearchableSelect';
import CameraUploadControls from '@/components/CameraUploadControls';
import { prepareUploadPayload } from '@/lib/mobile';
import { toast } from '@/store/toastStore';
import { generateId } from '@/lib/utils';

interface SjNewDraft {
  selectedPoId: string;
}

interface SjEditDraft {
  editSjNumber: string;
  editCreatedDate: string;
  editEkspedisi: string;
  editDeliveryAddress: string;
}

export default function SuratJalanList() {
  const online = useOnlineStatus();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const debouncedSearch = useDebouncedValue(searchTerm, 300);
  const { data: sjData, isLoading: loadingSJ, refetch: refetchSJ } = useSuratJalanPaged({
    search: debouncedSearch || undefined,
    limit: rowsPerPage,
    offset: (currentPage - 1) * rowsPerPage,
  });
  const suratJalanList = useMemo(() => sjData?.items ?? [], [sjData]);
  const total = sjData?.total ?? 0;
  const { data: suratJalanPoInIds = [] } = useSuratJalanPoInIds();
  const { data: poIns = [], isLoading: loadingPo, refetch: refetchPoIns } = usePoIns();
  const { data: customers = [] } = useCustomers();
  const saveSJ = useSaveSuratJalan();
  const uploadFile = useUploadFile();
  const deleteSJ = useDeleteSuratJalan();
  const user = useAuthStore(state => state.user);

  const [showModal, setShowModal] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null; title: string }>({ isOpen: false, id: null, title: '' });

  const [editSjId, setEditSjId] = useState<string | null>(null);
  const [editSjNumber, setEditSjNumber] = useState('');
  const [editCreatedDate, setEditCreatedDate] = useState('');
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('');
  const [addressOptions, setAddressOptions] = useState<{label: string, value: string}[]>([]);
  const [editResiList, setEditResiList] = useState<{id: string, no_resi: string, ekspedisi: string, url: string, file: File | null}[]>([]);
  const [editEkspedisi, setEditEkspedisi] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Draft autosave (anti putus koneksi) — form buat & edit Surat Jalan.
  const { load: loadSjNewDraft, save: saveSjNewDraft, clear: clearSjNewDraft, savedAt: sjNewSavedAt, restored: sjNewRestored } =
    useFormDraft<SjNewDraft>('surat-jalan-new', { enabled: showModal });
  const sjEditDraftKey = editSjId ? `surat-jalan-edit:${editSjId}` : null;
  const { load: loadSjEditDraft, save: saveSjEditDraft, clear: clearSjEditDraft, savedAt: sjEditSavedAt, restored: sjEditRestored } =
    useFormDraft<SjEditDraft>(sjEditDraftKey, { enabled: Boolean(editSjId) });

  const [prevShowModal, setPrevShowModal] = useState(false);
  if (prevShowModal !== showModal) {
    setPrevShowModal(showModal);
    if (showModal) {
      const d = loadSjNewDraft();
      if (d) setSelectedPoId(d.selectedPoId ?? '');
    }
  }

  const [prevEditSjId, setPrevEditSjId] = useState<string | null>(null);
  if (prevEditSjId !== editSjId) {
    setPrevEditSjId(editSjId);
    if (editSjId) {
      const d = loadSjEditDraft();
      if (d) {
        setEditSjNumber(d.editSjNumber ?? '');
        setEditCreatedDate(d.editCreatedDate ?? '');
        setEditEkspedisi(d.editEkspedisi ?? '');
        setEditDeliveryAddress(d.editDeliveryAddress ?? '');
      }
    }
  }

  useEffect(() => {
    if (!showModal) return;
    saveSjNewDraft({ selectedPoId });
  }, [showModal, saveSjNewDraft, selectedPoId]);

  useEffect(() => {
    if (!editSjId) return;
    saveSjEditDraft({ editSjNumber, editCreatedDate, editEkspedisi, editDeliveryAddress });
  }, [editSjId, saveSjEditDraft, editSjNumber, editCreatedDate, editEkspedisi, editDeliveryAddress]);

  const parseResiData = (sj: any) => {
    if (sj.resi_data) {
      try {
        return JSON.parse(sj.resi_data).map((r: any) => ({ ...r, id: r.id || '', file: null }));
      } catch { return []; }
    }
    if (sj.no_resi || sj.ekspedisi || sj.upload_resi) {
      return [{ id: '', no_resi: sj.no_resi || '', ekspedisi: sj.ekspedisi || '', url: sj.upload_resi || '', file: null }];
    }
    return [];
  };

  const isLoading = loadingSJ || loadingPo;
  const refetchAll = () => { void refetchSJ(); void refetchPoIns(); };

  const handleDelete = (id: string, sjNumber: string) => {
    setDeleteModal({ isOpen: true, id, title: `Hapus Surat Jalan ${sjNumber}` });
  };

  const executeDelete = () => {
    if (deleteModal.id) {
      deleteSJ.mutate(deleteModal.id, {
        onSuccess: () => {
          setDeleteModal(prev => ({ ...prev, isOpen: false }));
          toast.success('Surat Jalan berhasil dihapus');
        },
        onError: () => toast.error('Gagal menghapus Surat Jalan'),
      });
    }
  };

  // Set of PO In IDs that already have a surat jalan (dari endpoint ringan).
  const usedPoIds = useMemo(
    () => new Set(suratJalanPoInIds.map(sj => sj.po_in_id).filter(Boolean) as string[]),
    [suratJalanPoInIds]
  );

  const dataWithDetails = useMemo(() => {
    return suratJalanList.map(sj => {
      const po = poIns.find(p => p.id === sj.po_in_id);
      return {
        ...sj,
        customer_name: po?.customer_name || '-',
        judul_po: po?.judul || '-',
        no_po: po?.po_in_number || '-',
      };
    });
  }, [suratJalanList, poIns]);

  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));

  const handleCreateSJ = async () => {
    if (!selectedPoId) return;
    const poIn = poIns.find(p => p.id === selectedPoId) as POIn | undefined;
    if (!poIn) return;

    setIsCreating(true);
    try {
      const sjNumber = await fetchApi('getNextSuratJalanNumber');
      const cust = customers.find(c => c.id === poIn.customer_id || c.company_name === poIn.customer_name);
      const cCode = cust?.code || '';
      const safeNum = String(sjNumber).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}${cCode ? `_${cCode}` : ''}.pdf`;

      const data = {
        id: generateId('SJ'),
        po_in_id: poIn.id,
        customer_id: poIn.customer_id,
        customer_name: poIn.customer_name,
        sj_number: sjNumber,
        ekspedisi: '',
        created_by: user?.name || '',
        created_date: new Date().toISOString(),
        updated_date: new Date().toISOString(),
      };
      await saveSJ.mutateAsync(data);
      clearSjNewDraft();
      setShowModal(false);
      setSelectedPoId('');
      toast.success('Surat Jalan berhasil dibuat');

      // Generate PDF in background (non-blocking)
      generateAndUploadPdf({
        type: 'surat_jalan',
        id: data.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Surat Jalan',
        entityName: poIn.customer_name || cust?.company_name || '',
        docReference: data.id,
      }).then(pdfUrl => {
        saveSJ.mutate({ ...data, dokumen: pdfUrl });
        toast.success('PDF Surat Jalan berhasil disimpan di Google Drive');
      }).catch(e => console.warn('PDF generation failed:', e));
    } catch {
      toast.error('Gagal membuat Surat Jalan');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Surat Jalan"
        subtitle={`${total} Delivery Order`}
        action={
          <Button variant="primary" requiresConnection onClick={() => setShowModal(true)}>
            <Plus className="w-4 h-4" />
            Tambah SJ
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
          searchPlaceholder="Cari No SJ, Customer, PO..."
        />

        {isLoading ? (
          online ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-500" /></div>
          ) : (
            <OfflineState onRetry={refetchAll} />
          )
        ) : dataWithDetails.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-gray-500">
            <FileText className="w-12 h-12 text-gray-300 mb-3" />
            <p>Belum ada data Surat Jalan.</p>
            <p className="text-sm mt-1">Klik tombol "Tambah SJ" untuk membuat Surat Jalan baru.</p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-gray-100">
              {dataWithDetails.map((item) => {
                const resis = parseResiData(item);
                return (
                  <div key={`m-sj-${item.id}`} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-blue-700">{item.sj_number}</div>
                        <div className="text-sm font-semibold text-gray-900 truncate">{item.customer_name}</div>
                        <div className="text-xs text-gray-500 font-mono">{item.no_po}</div>
                      </div>
                      <span className="text-[11px] text-gray-400 shrink-0">
                        {new Date(item.created_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    {item.ekspedisi && (
                      <span className="inline-block font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px]">{item.ekspedisi}</span>
                    )}
                    {resis.length > 0 && (
                      <div className="space-y-1.5">
                        {resis.map((r: any, idx: number) => (
                          <div key={idx} className="bg-gray-50 px-2.5 py-1.5 rounded border border-gray-100 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <span className="font-semibold text-gray-700">{r.ekspedisi || 'Ekspedisi -'}</span>
                              <span className="text-gray-400 mx-1">·</span>
                              <span className="font-mono text-gray-500">{r.no_resi || '-'}</span>
                            </div>
                            {r.url && (
                              <a href={r.url} target="_blank" rel="noreferrer" className="text-blue-600 shrink-0">
                                <FileText className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => {
                          setEditSjId(item.id);
                          setEditSjNumber(item.sj_number || '');
                          setEditEkspedisi(item.ekspedisi || '');
                          setEditCreatedDate(item.created_date ? new Date(item.created_date).toISOString().split('T')[0] : '');
                          const po = poIns.find(p => p.id === item.po_in_id);
                          const cust = customers.find(c => c.id === po?.customer_id || c.company_name === po?.customer_name);
                          const opts: { label: string; value: string }[] = [];
                          if (cust?.office_address) opts.push({ label: 'Alamat Kantor', value: cust.office_address });
                          if (cust?.warehouse_address) opts.push({ label: 'Alamat Gudang', value: cust.warehouse_address });
                          setAddressOptions(opts);
                          setEditDeliveryAddress((item.delivery_address as any) || opts[0]?.value || '');
                          setEditResiList(parseResiData(item).map((r: any) => ({ ...r, id: r.id || generateId('RESI') })));
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-orange-600 bg-orange-50 rounded-lg flex items-center gap-1"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        onClick={() => navigate(`/surat-jalan/${item.id}`)}
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 rounded-lg flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" /> Detail
                      </button>
                      <button
                        onClick={() => handleDelete(item.id, item.sj_number || 'Tanpa Nomor')}
                        className="px-2.5 py-1.5 text-xs font-medium text-red-600 bg-red-50 rounded-lg flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm divide-y divide-gray-100">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Customer</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">No. Surat Jalan</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Pengiriman / Resi</th>
                  {user?.is_super_admin && <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Dikerjakan Oleh</th>}
                  <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {dataWithDetails.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-4 align-middle border-r border-gray-100 bg-white">
                      <div className="font-semibold text-gray-900">{item.customer_name}</div>
                      <div className="font-mono text-xs text-gray-500 mt-0.5">{item.no_po}</div>
                      <div className="text-xs text-gray-400 max-w-[160px] truncate mt-0.5" title={item.judul_po}>{item.judul_po}</div>
                    </td>
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-blue-700">
                      <div>{item.sj_number}</div>
                      <div className="text-[11px] text-gray-400 font-sans mt-0.5">{new Date(item.created_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                    </td>
                    <td className="px-5 py-4 text-xs">
                      {item.ekspedisi && (
                        <div className="mb-1.5 flex items-center gap-1">
                          <span className="font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px]">{item.ekspedisi}</span>
                        </div>
                      )}
                      {(() => {
                        const resis = parseResiData(item);
                        if (resis.length === 0 && !item.ekspedisi) return <span className="text-gray-400 italic">Belum ada info pengiriman</span>;
                        if (resis.length === 0) return null;
                        return (
                          <div className="space-y-2">
                            {resis.map((r: any, idx: number) => (
                              <div key={idx} className="bg-gray-50 p-2 rounded border border-gray-100 flex items-start justify-between gap-3">
                                <div>
                                  <div className="font-semibold text-gray-700">{r.ekspedisi || 'Ekspedisi -'}</div>
                                  <div className="text-gray-500 font-mono mt-0.5">{r.no_resi || 'No Resi -'}</div>
                                </div>
                                {r.url && (
                                  <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center justify-center shrink-0 w-8 h-8 rounded bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors" title="Lihat Foto Resi">
                                    <FileText className="w-4 h-4" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    {user?.is_super_admin && <td className="px-5 py-4 text-xs italic text-gray-500">{item.created_by || '-'}</td>}
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditSjId(item.id);
                            setEditSjNumber(item.sj_number || '');
                            setEditEkspedisi(item.ekspedisi || '');
                            setEditCreatedDate(item.created_date ? new Date(item.created_date).toISOString().split('T')[0] : '');
                            
                            // Find customer addresses
                            const po = poIns.find(p => p.id === item.po_in_id);
                            const cust = customers.find(c => c.id === po?.customer_id || c.company_name === po?.customer_name);
                            const opts: { label: string; value: string }[] = [];
                            if (cust?.office_address) opts.push({ label: 'Alamat Kantor', value: cust.office_address });
                            if (cust?.warehouse_address) opts.push({ label: 'Alamat Gudang', value: cust.warehouse_address });
                            setAddressOptions(opts);
                            
                            setEditDeliveryAddress((item.delivery_address as any) || opts[0]?.value || '');
                            setEditResiList(parseResiData(item).map((r: any) => ({ ...r, id: r.id || generateId('RESI') })));
                          }}
                          className="p-1.5 text-gray-400 hover:text-orange-600 hover:bg-orange-50 rounded transition-colors"
                          title="Edit Surat Jalan"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => navigate(`/surat-jalan/${item.id}`)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Cetak / Detail Surat Jalan"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item.id, item.sj_number || 'Tanpa Nomor')}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Hapus Surat Jalan"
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
          </>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 text-sm">
            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">←</button>
            <span className="text-gray-500">Hal {currentPage} / {totalPages}</span>
            <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">→</button>
          </div>
        )}
      </div>

      {/* Create SJ Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 shrink-0">
              <h2 className="text-base font-semibold text-gray-900">Tambah Surat Jalan</h2>
              <button onClick={() => { setShowModal(false); setSelectedPoId(''); }} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <DraftIndicator savedAt={sjNewSavedAt} restored={sjNewRestored} onClear={clearSjNewDraft} />
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Pilih PO In</label>
                <SearchableSelect
                  options={poIns.map(po => {
                    const isUsed = usedPoIds.has(po.id);
                    return {
                      value: po.id,
                      label: `${po.po_in_number || po.id} — ${po.customer_name} — ${po.judul}${isUsed ? ' (Sudah ada SJ)' : ''}`,
                      disabled: isUsed,
                    };
                  })}
                  value={selectedPoId}
                  onChange={setSelectedPoId}
                  placeholder="-- Pilih PO In --"
                />
              </div>
              {selectedPoId && (
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-800">
                  {(() => {
                    const po = poIns.find(p => p.id === selectedPoId);
                    return po ? (
                      <div className="space-y-0.5">
                        <div><span className="font-medium">Customer:</span> {po.customer_name}</div>
                        <div><span className="font-medium">Judul:</span> {po.judul}</div>
                      </div>
                    ) : null;
                  })()}
                </div>
              )}
            </div>
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 flex justify-end gap-3 shrink-0">
              <Button variant="secondary" onClick={() => { setShowModal(false); setSelectedPoId(''); }}>Batal</Button>
              <Button
                variant="primary"
                requiresConnection
                onClick={handleCreateSJ}
                disabled={!selectedPoId || isCreating}
              >
                {isCreating ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Buat Surat Jalan
              </Button>
            </div>
          </div>
        </div>
      )}

      {editSjId && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 shrink-0">
              <h2 className="text-base font-semibold text-gray-900">Edit Surat Jalan</h2>
              <button onClick={() => setEditSjId(null)} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto">
              {/* Left Column */}
              <div className="space-y-4">
                <DraftIndicator savedAt={sjEditSavedAt} restored={sjEditRestored} onClear={clearSjEditDraft} />
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">No Surat Jalan</label>
                  <input
                    type="text"
                    value={editSjNumber}
                    onChange={e => setEditSjNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                    placeholder="SJ-XXXX/YY/ZZ"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Tanggal</label>
                  <input
                    type="date"
                    value={editCreatedDate}
                    onChange={e => setEditCreatedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Ekspedisi</label>
                  <input
                    type="text"
                    value={editEkspedisi}
                    onChange={e => setEditEkspedisi(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                    placeholder="Contoh: JNE, J&T, Ekspedisi Sendiri..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Alamat Pengiriman</label>
                  {addressOptions.length > 0 ? (
                    <div className="space-y-2">
                      {addressOptions.map(opt => (
                        <label
                          key={opt.label}
                          className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                            editDeliveryAddress === opt.value
                              ? 'border-blue-400 bg-blue-50'
                              : 'border-gray-200 hover:border-blue-200 hover:bg-gray-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="sj_address_choice"
                            value={opt.value}
                            checked={editDeliveryAddress === opt.value}
                            onChange={() => setEditDeliveryAddress(opt.value)}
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
                    <p className="text-xs text-gray-400 italic">Tidak ada alamat tersedia untuk customer ini.</p>
                  )}
                </div>
              </div>

              {/* Right Column */}
              <div className="border-t md:border-t-0 md:border-l border-gray-100 pt-5 md:pt-0 md:pl-6">
                <div className="flex items-center justify-between mb-3">
                  <label className="block text-xs font-semibold text-gray-900">Informasi Pengiriman / Resi</label>
                  <Button variant="secondary" size="sm" onClick={() => setEditResiList([...editResiList, { id: generateId('RESI'), no_resi: '', ekspedisi: '', url: '', file: null }])}>
                    <Plus className="w-3 h-3 mr-1" /> Tambah
                  </Button>
                </div>
                {editResiList.length === 0 && (
                  <div className="text-xs text-gray-500 italic text-center py-4 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                    Belum ada data resi. Klik "Tambah" untuk memasukkan info ekspedisi.
                  </div>
                )}
                <div className="space-y-4 max-h-[300px] overflow-y-auto pr-1">
                  {editResiList.map((resi, idx) => (
                    <div key={resi.id} className="p-3 bg-gray-50 rounded-xl border border-gray-200 relative group">
                      <button 
                        onClick={() => setEditResiList(editResiList.filter(r => r.id !== resi.id))}
                        className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                        title="Hapus Resi ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <div className="space-y-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">Ekspedisi</label>
                          <select
                            value={resi.ekspedisi}
                            onChange={e => {
                              const newArr = [...editResiList];
                              newArr[idx].ekspedisi = e.target.value;
                              setEditResiList(newArr);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                          >
                            <option value="">-- Pilih Ekspedisi --</option>
                            <option value="JNE">JNE</option>
                            <option value="J&T">J&T</option>
                            <option value="Papandayan">Papandayan</option>
                            <option value="Lainnya">Lainnya...</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">No Resi</label>
                          <input
                            type="text"
                            value={resi.no_resi}
                            onChange={e => {
                              const newArr = [...editResiList];
                              newArr[idx].no_resi = e.target.value;
                              setEditResiList(newArr);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                            placeholder="Nomor resi pengiriman"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">Foto Resi</label>
                          <CameraUploadControls
                            compact
                            accept="image/*,.pdf"
                            fileName={resi.file?.name || null}
                            existingLabel={resi.url ? 'Foto resi tersimpan' : undefined}
                            onFileSelect={(file) => {
                              const newArr = [...editResiList];
                              newArr[idx].file = file;
                              setEditResiList(newArr);
                            }}
                            onClear={() => {
                              const newArr = [...editResiList];
                              newArr[idx].file = null;
                              setEditResiList(newArr);
                            }}
                          />
                          {resi.url && !resi.file && (
                            <a href={resi.url} target="_blank" rel="noreferrer" className="inline-block mt-1 text-[11px] text-blue-600 hover:underline">Lihat Foto Tersimpan</a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 flex justify-end gap-3 shrink-0">
              <Button variant="secondary" onClick={() => setEditSjId(null)}>Batal</Button>
              <Button
                variant="primary"
                requiresConnection
                disabled={isSavingEdit}
                onClick={async () => {
                  const existingSj = suratJalanList.find(s => s.id === editSjId);
                  if (existingSj) {
                    setIsSavingEdit(true);
                    try {
                      const finalResiList = [];
                      for (const resi of editResiList) {
                        let finalUrl = resi.url;
                        if (resi.file) {
                          const sjNum = existingSj.sj_number || '';
                          const cCode = customers.find(c => c.id === existingSj.customer_id)?.code || '';
                          const prepared = await prepareUploadPayload(resi.file);
                          const ext = prepared.filename.includes('.') ? prepared.filename.split('.').pop() : '';
                          const finalFilename = `PT MPA_${sjNum}_${cCode}${editResiList.length > 1 ? '_' + (editResiList.indexOf(resi) + 1) : ''}${ext ? '.' + ext : ''}`;
                          const res = await uploadFile.mutateAsync({ 
                            filename: finalFilename, 
                            mimeType: prepared.mimeType, 
                            base64: prepared.base64,
                            module: 'Surat Jalan',
                            entityName: existingSj.customer_name || existingSj.customer_id || '',
                            docReference: existingSj.sj_number || existingSj.id
                          });
                          finalUrl = typeof res === 'string' ? res : res?.url || '';
                        }
                        finalResiList.push({
                          id: resi.id,
                          no_resi: resi.no_resi,
                          ekspedisi: resi.ekspedisi,
                          url: finalUrl
                        });
                      }
                      
                      const poIn = poIns.find(p => p.id === existingSj.po_in_id);
                      const cust = customers.find(c => c.id === poIn?.customer_id || c.id === existingSj.customer_id || c.company_name === poIn?.customer_name);
                      const cCode = cust?.code || '';
                      const safeNum = String(editSjNumber).replace(/\//g, '_');
                      const pdfFilename = `PT MPA_${safeNum}${cCode ? `_${cCode}` : ''}.pdf`;
                      const entityName = existingSj.customer_name || poIn?.customer_name || cust?.company_name || '';

                      const updatedSj = {
                        ...existingSj,
                        customer_id: existingSj.customer_id || poIn?.customer_id || cust?.id || '',
                        customer_name: entityName,
                        sj_number: editSjNumber,
                        ekspedisi: editEkspedisi,
                        created_date: editCreatedDate ? new Date(editCreatedDate).toISOString() : existingSj.created_date,
                        resi_data: JSON.stringify(finalResiList),
                        delivery_address: editDeliveryAddress,
                        updated_date: new Date().toISOString()
                      };
                      await saveSJ.mutateAsync(updatedSj);

                      // Generate updated PDF in background (replaces existing file by name or replaceUrl)
                      generateAndUploadPdf({
                        type: 'surat_jalan',
                        id: existingSj.id,
                        filename: pdfFilename,
                        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({
                          ...vars,
                          replaceByName: true,
                          replaceUrl: existingSj.dokumen || undefined,
                        }),
                        module: 'Surat Jalan',
                        entityName: entityName,
                        docReference: existingSj.id,
                      }).then(pdfUrl => {
                        saveSJ.mutate({ ...updatedSj, dokumen: pdfUrl });
                        toast.success('PDF Surat Jalan berhasil diperbarui di Google Drive');
                      }).catch(e => console.warn('PDF generation failed:', e));

                      clearSjEditDraft();
                      setEditSjId(null);
                      toast.success('Surat Jalan berhasil diperbarui');
                    } catch {
                      toast.error('Gagal menyimpan Surat Jalan');
                    } finally {
                      setIsSavingEdit(false);
                    }
                  }
                }}
              >
                {isSavingEdit ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                Simpan
              </Button>
            </div>
          </div>
        </div>
      )}

      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={executeDelete}
        title={deleteModal.title}
        description="Yakin ingin menghapus Surat Jalan ini? Aksi ini tidak dapat dibatalkan."
        isLoading={deleteSJ.isPending}
      />
    </div>
  );
}
