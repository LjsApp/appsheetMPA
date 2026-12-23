import { useState, useMemo, useRef } from 'react';
import { Loader2, Upload, X, FileText } from 'lucide-react';
import Modal from '@/components/Modal';
import { Button } from '@/components/ui';
import {
  useNeracaItems, useVendorDiscounts, useGetNextPoNumber,
  useSavePurchaseOrder, useSavePoIn, useUploadFile, useVendors,
  useDocumentSettings, useUsers, useSaveNotification, usePurchaseOrders
} from '@/hooks/useData';
import { generateAndUploadPdf } from '@/lib/pdfGenerator';
import { buildInitialVerificationState } from '@/lib/documentSettings';
import { useAuthStore } from '@/store/authStore';
import type { NeracaQuotation, PurchaseOrder } from '@/types';
import { generateId, cn } from '@/lib/utils';

interface GeneratePoModalProps {
  quotation: NeracaQuotation | null;
  onClose: () => void;
  onSuccess: (quotation: NeracaQuotation) => void;
  skipPoInForm?: boolean;
}

export default function GeneratePoModal({ quotation, onClose, onSuccess, skipPoInForm }: GeneratePoModalProps) {
  const { data: items = [], isLoading: loadingItems } = useNeracaItems(quotation?.neraca_id || '');
  const { data: vds = [], isLoading: loadingVds } = useVendorDiscounts(quotation?.neraca_id || '');

  const getNextPoNumber = useGetNextPoNumber();
  const savePurchaseOrder = useSavePurchaseOrder();
  const savePoIn = useSavePoIn();
  const uploadFile = useUploadFile();
  const saveNotification = useSaveNotification();
  const { data: vendors = [] } = useVendors();
  const { data: users = [] } = useUsers();
  const { data: purchaseOrders = [] } = usePurchaseOrders();
  const { settings: docSettings } = useDocumentSettings();

  const user = useAuthStore(state => state.user);

  // ID dokumen di-generate sekali per quotation lalu dipakai ulang saat retry,
  // sehingga kirim ulang setelah koneksi putus tidak membuat PO ganda.
  // Memo di-reset saat quotation berubah (lihat dependency) supaya PO baru dapat ID baru.
  const docIds = useMemo(() => {
    const poByVendor = new Map<string, string>();
    return {
      quotationId: quotation?.id ?? null,
      poInId: generateId('POIN'),
      poIdFor: (vendorId: string): string => {
        let id = poByVendor.get(vendorId);
        if (!id) {
          id = generateId('PO');
          poByVendor.set(vendorId, id);
        }
        return id;
      },
    };
  }, [quotation?.id]);

  const [isGenerating, setIsGenerating] = useState(false);

  // PO In form fields
  const [poInNumber, setPoInNumber] = useState('');
  const [judul, setJudul] = useState('');
  const [tanggal, setTanggal] = useState(new Date().toISOString().split('T')[0]);
  const [tanggalBatas, setTanggalBatas] = useState('');
  const [poInFiles, setPoInFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);





  const uniqueVendors = useMemo(() => {
    if (!quotation) return [];
    const vendorMap = new Map<string, { id: string, name: string }>();
    items.forEach(item => {
      if (item.vendor_id && item.vendor_name) {
        vendorMap.set(item.vendor_id, { id: item.vendor_id, name: item.vendor_name });
      }
    });
    return Array.from(vendorMap.values());
  }, [items, quotation]);

  // Tipe dokumen yang AKAN dibuat per vendor: DP + Sisa bila vendor punya DP, selain itu Full.
  const vendorDocTypes = useMemo(() => {
    const map = new Map<string, ('DP' | 'Sisa' | 'Full')[]>();
    uniqueVendors.forEach((v) => {
      const vItems = items.filter((i) => i.vendor_id === v.id);
      const vd = vds.find((d) => d.vendor_id === v.id);
      let totalBeli = 0;
      vItems.forEach((item) => {
        totalBeli += (Number(item.harga_beli) || 0) * (Number(item.qty) || 1);
      });
      let totalDisc = 0;
      if (vd) {
        if ((vd.discount_pct || 0) > 0) totalDisc = totalBeli * ((vd.discount_pct || 0) / 100);
        else if ((vd.discount_cash || 0) > 0) totalDisc = vd.discount_cash || 0;
      }
      const totalNilai = totalBeli - totalDisc;
      let dpVal = 0;
      if (vd) {
        if (vd.dp_pct && vd.dp_pct > 0) dpVal = totalNilai * (vd.dp_pct / 100);
        else if (vd.dp_nominal && vd.dp_nominal > 0) dpVal = vd.dp_nominal;
      }
      map.set(v.id, dpVal > 0 ? ['DP', 'Sisa'] : ['Full']);
    });
    return map;
  }, [uniqueVendors, items, vds]);

  // Tipe PO Out yang sudah ada per vendor pada quotation ini.
  const existingTypesByVendor = useMemo(() => {
    const map = new Map<string, Set<string>>();
    if (!quotation) return map;
    purchaseOrders
      .filter((po) => po.quotation_id === quotation.id && po.vendor_id)
      .forEach((po) => {
        const set = map.get(po.vendor_id as string) || new Set<string>();
        set.add(po.type || 'Full');
        map.set(po.vendor_id as string, set);
      });
    return map;
  }, [purchaseOrders, quotation]);

  type PoLeaf = { key: string; vendorId: string; vendorName: string; type: 'DP' | 'Sisa' | 'Full' };

  // Dokumen (anak) yang masih bisa dipilih — dokumen yang sudah dibuat tidak muncul sebagai pilihan.
  const allLeaves = useMemo(() => {
    const leaves: PoLeaf[] = [];
    uniqueVendors.forEach((v) => {
      const types = vendorDocTypes.get(v.id) || [];
      const existing = existingTypesByVendor.get(v.id) || new Set<string>();
      types
        .filter((t) => !existing.has(t))
        .forEach((t) => leaves.push({ key: `${v.id}::${t}`, vendorId: v.id, vendorName: v.name, type: t }));
    });
    return leaves;
  }, [uniqueVendors, vendorDocTypes, existingTypesByVendor]);

  const leavesByVendor = useMemo(() => {
    const map = new Map<string, PoLeaf[]>();
    allLeaves.forEach((l) => {
      const arr = map.get(l.vendorId) || [];
      arr.push(l);
      map.set(l.vendorId, arr);
    });
    return map;
  }, [allLeaves]);

  // Vendor yang masih punya minimal satu dokumen belum dibuat.
  const selectableVendors = useMemo(
    () => uniqueVendors.filter((v) => (leavesByVendor.get(v.id)?.length || 0) > 0),
    [uniqueVendors, leavesByVendor]
  );
  const doneVendors = useMemo(
    () => uniqueVendors.filter((v) => (vendorDocTypes.get(v.id)?.length || 0) > 0 && (leavesByVendor.get(v.id)?.length || 0) === 0),
    [uniqueVendors, vendorDocTypes, leavesByVendor]
  );

  // null = semua dokumen yang tersedia terpilih secara default.
  const [selectedKeys, setSelectedKeys] = useState<string[] | null>(null);
  const [prevQtId, setPrevQtId] = useState<string | null>(null);
  if ((quotation?.id ?? null) !== prevQtId) {
    setPrevQtId(quotation?.id ?? null);
    setSelectedKeys(null);
  }

  const currentKeys = () => selectedKeys ?? allLeaves.map((l) => l.key);

  const toggleLeaf = (key: string) => {
    const current = currentKeys();
    setSelectedKeys(current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);
  };

  const toggleVendor = (vendorId: string) => {
    const vendorLeafKeys = (leavesByVendor.get(vendorId) || []).map((l) => l.key);
    const current = currentKeys();
    const allOn = vendorLeafKeys.length > 0 && vendorLeafKeys.every((k) => current.includes(k));
    setSelectedKeys(allOn
      ? current.filter((k) => !vendorLeafKeys.includes(k))
      : Array.from(new Set([...current, ...vendorLeafKeys])));
  };

  const allSelectableSelected =
    allLeaves.length > 0 && allLeaves.every((l) => selectedKeys === null || selectedKeys.includes(l.key));

  const toggleAllVendors = () => {
    setSelectedKeys(allSelectableSelected ? [] : allLeaves.map((l) => l.key));
  };

  const selectedLeaves = useMemo(
    () => allLeaves.filter((l) => selectedKeys === null || selectedKeys.includes(l.key)),
    [allLeaves, selectedKeys]
  );

  const vendorsToCreate = useMemo(() => {
    const ids = new Set(selectedLeaves.map((l) => l.vendorId));
    return selectableVendors.filter((v) => ids.has(v.id));
  }, [selectableVendors, selectedLeaves]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setPoInFiles(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeFile = (idx: number) => {
    setPoInFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const handleGenerate = async () => {
    if (!quotation) return;
    if (!skipPoInForm && (!poInNumber.trim() || !judul.trim() || !tanggalBatas)) {
      alert('Harap lengkapi semua field yang wajib diisi (Nomor PO Customer, Judul PO, dan Batas Waktu Pengerjaan).');
      return;
    }
    if (selectedLeaves.length === 0) {
      alert('Pilih minimal satu dokumen PO Out untuk dibuat.');
      return;
    }

    setIsGenerating(true);

    try {
      if (!skipPoInForm) {
        // 1. Upload PO In documents
        const poInId = docIds.poInId;
        const uploadedDocs: { name: string; url: string }[] = [];
        for (const file of poInFiles) {
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(',')[1]);
            reader.readAsDataURL(file);
          });
          const res = await uploadFile.mutateAsync({ 
            filename: file.name, 
            mimeType: file.type, 
            base64,
            module: 'PO In',
            entityName: quotation.customer_name || quotation.customer_id || '',
            docReference: poInId
          });
          const fileUrl = typeof res === 'string' ? res : res?.url;
          if (fileUrl) uploadedDocs.push({ name: file.name, url: fileUrl });
        }

        // 2. Save PO In record
        await savePoIn.mutateAsync({
          id: poInId,
          quotation_id: quotation.id,
          neraca_id: quotation.neraca_id,
          customer_id: quotation.customer_id,
          customer_name: quotation.customer_name,
          po_in_number: poInNumber,
          judul,
          tanggal,

          tanggal_batas: tanggalBatas,
          dokumen: JSON.stringify(uploadedDocs),
          created_date: new Date().toISOString(),
          updated_date: new Date().toISOString(),
        });
      }

      // 3. Create PO Out records (hanya dokumen yang dicentang, per vendor)
      const nextNumRes = await getNextPoNumber.mutateAsync();
      const parts = String(nextNumRes).split('/');
      let currentCounter = parseInt(parts[0], 10);
      const prefix = parts.slice(1).join('/');

      for (const vendor of vendorsToCreate) {
        const selectedTypes = new Set(
          selectedLeaves.filter((l) => l.vendorId === vendor.id).map((l) => l.type)
        );
        if (selectedTypes.size === 0) continue;

        const poNumber = `${currentCounter}/${prefix}`;
        currentCounter++;

        const vItems = items.filter(i => i.vendor_id === vendor.id);
        const vd = vds.find(d => d.vendor_id === vendor.id);

        const jumlahItem = vItems.length;
        let totalBeli = 0;
        let totalDiscVal = 0;

        vItems.forEach(item => {
          const hb = Number(item.harga_beli) || 0;
          const qty = Number(item.qty) || 1;
          totalBeli += hb * qty;
        });

        if (vd) {
          if (vd.discount_pct > 0) totalDiscVal = totalBeli * (vd.discount_pct / 100);
          else if (vd.discount_cash > 0) totalDiscVal = vd.discount_cash;
        }

        const total_nilai = totalBeli - totalDiscVal;

        const docs: any[] = [];

        let dpVal = 0;
        if (vd) {
          if (vd.dp_pct && vd.dp_pct > 0) dpVal = total_nilai * (vd.dp_pct / 100);
          else if (vd.dp_nominal && vd.dp_nominal > 0) dpVal = vd.dp_nominal;
        }

        const basePoId = docIds.poIdFor(vendor.id);
        const initVerif = buildInitialVerificationState('po_out', user, docSettings, users);

        // Sisa mengacu ke DP yang dibuat pada batch ini, atau ke DP yang sudah ada sebelumnya.
        const existingDpId = purchaseOrders.find(
          (po) => po.quotation_id === quotation.id && po.vendor_id === vendor.id && po.type === 'DP'
        )?.id;
        const dpRefId = selectedTypes.has('DP') ? basePoId + '-DP' : existingDpId;
        const hasDp = !!dpRefId;

        const makePayload = (
          id: string,
          type: 'DP' | 'Sisa' | 'Full',
          nilai: number,
          extra: Partial<PurchaseOrder> = {}
        ): Partial<PurchaseOrder> => ({
          id,
          po_number: type === 'DP' ? poNumber + ' (DP)' : poNumber,
          neraca_id: quotation.neraca_id,
          quotation_id: quotation.id,
          vendor_id: vendor.id,
          vendor_name: vendor.name,
          jumlah_item: jumlahItem,
          total_nilai: nilai,
          dokumen: JSON.stringify(docs),
          status: 'Active',
          type,
          verification_status: initVerif.verification_status,
          verifications: initVerif.verifications,
          verified_by: initVerif.verified_by,
          verified_date: initVerif.verified_date,
          created_by: user?.name,
          created_date: new Date().toISOString(),
          updated_date: new Date().toISOString(),
          ...extra,
        });

        const notifyRefs: string[] = [];

        // PO DP
        if (selectedTypes.has('DP')) {
          await savePurchaseOrder.mutateAsync(makePayload(basePoId + '-DP', 'DP', dpVal));
          notifyRefs.push(basePoId + '-DP');
        }

        // PO Sisa
        if (selectedTypes.has('Sisa')) {
          await savePurchaseOrder.mutateAsync(makePayload(
            basePoId + '-SISA',
            'Sisa',
            total_nilai - (hasDp ? dpVal : 0),
            dpRefId ? { dp_reference_id: dpRefId } : {}
          ));
          notifyRefs.push(basePoId + '-SISA');
        }

        // PO Full
        if (selectedTypes.has('Full')) {
          const poData = makePayload(basePoId, 'Full', total_nilai);
          await savePurchaseOrder.mutateAsync(poData);
          notifyRefs.push(basePoId);

          // Generate PDF in background
          const vCode = vendors.find(v2 => v2.id === vendor.id)?.code || '';
          const pdfFilename = `PT MPA_${poNumber}_${vCode}.pdf`;
          generateAndUploadPdf({
            type: 'po_out',
            id: basePoId,
            filename: pdfFilename,
            uploadFileMutateAsync: uploadFile.mutateAsync,
            module: 'PO Out',
            entityName: vendor.name || '',
            docReference: basePoId,
          }).then(pdfUrl => {
            savePurchaseOrder.mutate({ ...poData, pdf_url: pdfUrl });
          }).catch(e => console.warn('PDF generation failed:', e));
        }

        if (initVerif.notifyUserIds.length > 0 && notifyRefs.length > 0) {
          try {
            await saveNotification.mutateAsync({
              id: generateId('NOTIF'),
              from_user_id: user?.id || 'system',
              from_user_name: user?.name || 'System',
              to_user_id: initVerif.notifyUserIds.join(','),
              type: 'verification_request',
              ref_type: 'po',
              ref_id: notifyRefs[0],
              ref_number: poNumber,
              message: `${user?.name || 'Verifikator'} membuat PO Out ${poNumber} dan menunggu verifikasi lanjutan`,
              is_read: false,
              created_date: new Date().toISOString(),
            });
          } catch { /* ignore */ }
        }
      }

      onSuccess(quotation);
      onClose();
    } catch (e) {
      console.error(e);
      alert('Terjadi kesalahan saat membuat PO');
    } finally {
      setIsGenerating(false);
    }
  };

  const isLoading = loadingItems || loadingVds;

  return (
    <Modal isOpen={!!quotation} onClose={onClose} title="Buat PO Out" size="lg">
      <div className="space-y-5">
        {isLoading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-500" /></div>
        ) : (
          <>
            {/* Vendor Selection (bertingkat: vendor → DP / Sisa / Full) */}
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-4">
              {uniqueVendors.length === 0 ? (
                <p className="text-sm text-amber-600">⚠ Tidak ada vendor yang ditemukan pada neraca ini.</p>
              ) : selectableVendors.length === 0 ? (
                <p className="text-sm text-blue-800">Semua dokumen PO Out pada neraca ini sudah dibuat.</p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <p className="text-sm font-semibold text-blue-800">
                      Pilih dokumen PO Out yang akan dibuat ({selectedLeaves.length}/{allLeaves.length} dokumen)
                    </p>
                    <button
                      type="button"
                      onClick={toggleAllVendors}
                      className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2 shrink-0"
                    >
                      {allSelectableSelected ? 'Batal pilih semua' : 'Pilih semua'}
                    </button>
                  </div>
                  <div className="space-y-1">
                    {selectableVendors.map((v) => {
                      const vLeaves = leavesByVendor.get(v.id) || [];
                      const checkedCount = vLeaves.filter((l) => selectedKeys === null || selectedKeys.includes(l.key)).length;
                      const allOn = vLeaves.length > 0 && checkedCount === vLeaves.length;
                      const someOn = checkedCount > 0 && !allOn;
                      return (
                        <div key={v.id} className="rounded-lg bg-white/60 px-2.5 py-2">
                          <label className="flex items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                              checked={allOn}
                              ref={(el) => { if (el) el.indeterminate = someOn; }}
                              onChange={() => toggleVendor(v.id)}
                            />
                            <span className="text-sm font-medium text-blue-900">{v.name}</span>
                          </label>
                          <div className="mt-1 ml-6 space-y-0.5">
                            {vLeaves.map((l) => {
                              const checked = selectedKeys === null || selectedKeys.includes(l.key);
                              return (
                                <label
                                  key={l.key}
                                  className={cn(
                                    'flex items-center gap-2 px-2 py-1 rounded-md cursor-pointer transition-colors',
                                    checked ? 'bg-blue-50' : 'hover:bg-blue-50/60'
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                                    checked={checked}
                                    onChange={() => toggleLeaf(l.key)}
                                  />
                                  <span className="text-xs text-blue-800">
                                    {l.type === 'Full' ? 'Pembayaran Penuh (Full)' : l.type === 'DP' ? 'DP (Uang Muka)' : 'Lunas / Sisa'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {doneVendors.map((v) => (
                      <div key={v.id} className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg opacity-60">
                        <input type="checkbox" className="w-4 h-4 rounded border-gray-300" checked disabled />
                        <span className="text-sm text-gray-500 line-through">{v.name}</span>
                        <span className="text-[11px] font-medium text-emerald-600">✓ Sudah dibuat semua</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* PO In Form */}
            {!skipPoInForm && (
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
                <h3 className="text-sm font-semibold text-gray-800">Data PO In (dari Customer)</h3>
                <p className="text-xs text-gray-500 mt-0.5">Quotation: <strong>{quotation?.quotation_number}</strong> — Customer: <strong>{quotation?.customer_name}</strong></p>
              </div>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* No PO Customer */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Nomor PO Customer <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={poInNumber}
                      onChange={e => setPoInNumber(e.target.value)}
                      placeholder="mis. PO/CUST/0001/VIII/2026"
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                  </div>
                  {/* Judul PO */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Judul PO <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={judul}
                      onChange={e => setJudul(e.target.value)}
                      placeholder="mis. Pengadaan Peralatan Lab"
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Tanggal */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Tanggal PO</label>
                    <input
                      type="date"
                      value={tanggal}
                      onChange={e => setTanggal(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                  </div>
                  {/* Batas Pengerjaan */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Batas Waktu Pengerjaan <span className="text-red-500">*</span></label>
                    <input
                      type="date"
                      value={tanggalBatas}
                      onChange={e => setTanggalBatas(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                  </div>
                </div>



                {/* Upload Dokumen */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Dokumen PO In</label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-gray-200 rounded-lg p-3 text-center cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
                  >
                    <Upload className="w-5 h-5 text-gray-400 mx-auto mb-1" />
                    <p className="text-xs text-gray-500">Klik untuk unggah (bisa lebih dari satu)</p>
                    <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange} />
                  </div>
                  {poInFiles.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {poInFiles.map((f, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs text-gray-700 bg-gray-50 rounded px-2 py-1.5">
                          <FileText className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                          <span className="flex-1 truncate">{f.name}</span>
                          <button onClick={() => removeFile(i)} className="text-gray-400 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <Button variant="secondary" onClick={onClose} disabled={isGenerating}>Batal</Button>
              <Button onClick={handleGenerate} loading={isGenerating} disabled={selectedLeaves.length === 0}>
                {skipPoInForm ? `Buat ${selectedLeaves.length} PO Out` : `Buat PO In + ${selectedLeaves.length} PO Out`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
