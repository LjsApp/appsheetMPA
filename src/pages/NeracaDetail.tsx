import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Loader2, Save, Edit2, Eye, Settings, Lock, AlertTriangle } from 'lucide-react';
import { Button, FormField } from '@/components/ui';
import SearchableSelect from '@/components/SearchableSelect';
import Modal from '@/components/Modal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import DraftIndicator from '@/components/DraftIndicator';
import { useFormDraft } from '@/hooks/useFormDraft';
import type { NeracaDetail as NeracaDetailType, NeracaItem } from '@/types';
import { useForm, Controller } from 'react-hook-form';
import {
  DEFAULT_DETAIL, calcBaseHargaJual,
  getOngkirVK, getOngkirKC, getDifficultyValue
} from '@/lib/neracaUtils';
import { formatDeliveryTime, generateId } from '@/lib/utils';
import {
  useNeracas, useNeracaDetail, useSaveNeracaDetail,
  useNeracaItems, useSaveNeracaItem, useDeleteNeracaItem,
  useVendors,
  useVendorDiscounts, useSaveVendorDiscount, useDeleteVendorDiscount,
  useNeracaQuotations, usePoIns, useInvoices,
  useInquiries, useCustomers, useSaveCustomer
} from '@/hooks/useData';
import { toast } from '@/store/toastStore';

// ==================== Constants ====================
const VK_GROUPS = ['A', 'B', 'C', 'D', 'E'] as const;
const KC_GROUPS = ['X', 'Y', 'Z'] as const;
const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Rare'] as const;
const DELIVERY_TIMES = [
  '1-2 Minggu', '2-3 Minggu', '3-4 Minggu', '4-5 Minggu', '5-6 Minggu',
  '6-7 Minggu', '7-8 Minggu', '8-9 Minggu', '9-10 Minggu', '10-11 Minggu',
  '11-12 Minggu', '12-13 Minggu', '13-14 Minggu', '14-15 Minggu', '15-16 Minggu', '16-17 Minggu',
];

// Kunci pengaturan yang dapat diedit pada panel Ongkir & Difficulty.
type DetailEditKey =
  | 'ongkir_a' | 'ongkir_b' | 'ongkir_c' | 'ongkir_d' | 'ongkir_e'
  | 'ongkir_x' | 'ongkir_y' | 'ongkir_z'
  | 'difficulty_easy' | 'difficulty_medium' | 'difficulty_hard' | 'difficulty_rare';

const DETAIL_EDIT_KEYS: DetailEditKey[] = [
  ...VK_GROUPS.map(g => `ongkir_${g.toLowerCase()}` as DetailEditKey),
  ...KC_GROUPS.map(g => `ongkir_${g.toLowerCase()}` as DetailEditKey),
  ...DIFFICULTIES.map(d => `difficulty_${d.toLowerCase()}` as DetailEditKey),
];

interface NeracaItemDraft {
  vendor_id?: string;
  category_vk?: string;
  category_kc?: string;
  item_customer?: string;
  item_vendor?: string;
  difficulty?: string;
  dt_kc?: string;
  dt_vk?: string;
  qty?: number;
  harga_beli?: number;
  berat?: number;
}

interface VendorDiscountDraft {
  pct: number | '';
  cash: number | '';
  dpPct: number | '';
  dpCash: number | '';
  ppnPct: number | '';
  vdFormType: 'pct' | 'cash';
  dpFormType: 'pct' | 'cash';
}

type DetailSettingsDraft = Partial<Record<DetailEditKey, number>>;

function fmt(n: number) {
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

// Helper di scope modul agar pembuatan nilai impure tidak dilakukan di dalam scope komponen
function makeItemId(): string {
  return generateId('ITM');
}

function ThousandInput({ value, onChange, className, placeholder, min = 0, isFloat = false, disabled = false }: { value: any, onChange: (v: number | '') => void, className?: string, placeholder?: string, min?: number, isFloat?: boolean, disabled?: boolean }) {
  const formatStr = useCallback((val: any) => {
    if (val === undefined || val === null || val === '') return '';
    return isFloat ? String(val) : new Intl.NumberFormat('id-ID').format(Number(val));
  }, [isFloat]);
  const [localVal, setLocalVal] = useState(() => formatStr(value));
  const [lastValue, setLastValue] = useState(value);

  // Sinkronkan tampilan saat nilai dari luar berubah, tanpa setState di dalam effect
  if (value !== lastValue) {
    setLastValue(value);
    setLocalVal(formatStr(value));
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isFloat) {
      let raw = e.target.value.replace(/[^0-9.]/g, '');
      setLocalVal(raw);
      onChange(raw === '' ? '' : parseFloat(raw));
      return;
    }
    const raw = e.target.value.replace(/\D/g, '');
    if (raw === '') {
      setLocalVal('');
      onChange('');
    } else {
      const num = parseInt(raw, 10);
      if (num < min) return;
      setLocalVal(new Intl.NumberFormat('id-ID').format(num));
      onChange(num);
    }
  };

  return <input type="text" value={localVal} onChange={handleChange} className={className} placeholder={placeholder} disabled={disabled} />;
}

// ==================== Component ====================
export default function NeracaDetail() {
  const { neracaId } = useParams<{ inquiryId: string; neracaId: string }>();
  const navigate = useNavigate();

  // --- Neraca name ---
  const { data: neracas = [] } = useNeracas();
  const neraca = neracas.find(n => n.id === neracaId);

  // --- Customer (untuk margin) ---
  const { data: inquiries = [] } = useInquiries();
  const { data: customers = [] } = useCustomers();
  const saveCustomer = useSaveCustomer();
  const neracaInquiry = inquiries.find(i => i.id === neraca?.inquiry_id);
  const neracaCustomer = customers.find(c => c.id === neracaInquiry?.customer_id);
  const customerMargin = Number(neracaCustomer?.margin) || 0;

  // --- Margin modal ---
  const [isMarginModalOpen, setIsMarginModalOpen] = useState(false);
  const [marginForm, setMarginForm] = useState<number | ''>('');

  const openMarginModal = () => {
    setMarginForm(neracaCustomer?.margin ?? '');
    setIsMarginModalOpen(true);
  };

  const handleSaveMargin = async () => {
    if (!neracaCustomer) {
      toast.error('Customer tidak ditemukan untuk neraca ini.');
      return;
    }
    const num = Number(marginForm) || 0;
    try {
      await saveCustomer.mutateAsync({
        ...neracaCustomer,
        margin: num,
        updated_date: new Date().toISOString().split('T')[0],
      });
      setIsMarginModalOpen(false);
      toast.success('Margin customer berhasil disimpan.');
    } catch {
      toast.error('Gagal menyimpan margin customer.');
    }
  };

  // --- Detail (ongkir settings) ---
  const { data: detailData, isLoading: isLoadingDetail } = useNeracaDetail(neracaId!);
  const saveDetail = useSaveNeracaDetail();
  const [detail, setDetail] = useState<Partial<NeracaDetailType>>(detailData ?? DEFAULT_DETAIL);
  const [detailDirty, setDetailDirty] = useState(false);
  const [syncedDetailData, setSyncedDetailData] = useState(detailData);

  // Draft lokal panel Ongkir & Difficulty (anti-putus koneksi), per neraca.
  const { load: loadDetailDraft, save: saveDetailDraft, clear: clearDetailDraft, savedAt: detailSavedAt, restored: detailRestored } =
    useFormDraft<DetailSettingsDraft>(`neraca-detail:${neracaId}`);

  // Sinkronkan detail saat data dari server berubah + pulihkan draft, tanpa setState di dalam effect
  if (detailData !== syncedDetailData) {
    setSyncedDetailData(detailData);
    const d = loadDetailDraft();
    if (d) {
      setDetail({ ...(detailData ?? DEFAULT_DETAIL), ...d });
      setDetailDirty(true);
    } else {
      setDetail(detailData ?? DEFAULT_DETAIL);
    }
  }

  const updateDetail = (key: keyof NeracaDetailType, val: number | '') => {
    setDetail(prev => ({ ...prev, [key]: val }));
    setDetailDirty(true);
  };

  const saveDetailHandler = () => {
    const payload: Partial<NeracaDetailType> = {
      ...detail,
      neraca_id: neracaId,
      updated_date: new Date().toISOString().split('T')[0],
    };
    if (!payload.id) {
      payload.id = generateId('DET');
    }
    saveDetail.mutate(payload, { onSuccess: () => { setDetailDirty(false); clearDetailDraft(); } });
  };

  // --- Items ---
  const { data: items = [], isLoading: isLoadingItems } = useNeracaItems(neracaId!);
  const saveItem = useSaveNeracaItem();
  const deleteItem = useDeleteNeracaItem();
  const { data: vendors = [] } = useVendors();
  // --- Lock status: locked if this neraca already has Invoices ---
  const { data: allQuotations = [] } = useNeracaQuotations();
  const { data: allPoIns = [] } = usePoIns();
  const { data: allInvoices = [] } = useInvoices();

  const myQuotations = allQuotations.filter(q => q.neraca_id === neracaId);
  const myQtIds = myQuotations.map(q => q.id);
  const myPoIns = allPoIns.filter((p: any) => myQtIds.includes(p.quotation_id));
  const myPoInIds = myPoIns.map((p: any) => p.id);
  const myInvoices = allInvoices.filter((inv: any) => myPoInIds.includes(inv.po_in_id));

  const hasInvoice = myInvoices.length > 0;
  const isLocked = hasInvoice;

  // Simpan draft pengaturan ongkir/difficulty otomatis saat ada perubahan belum tersimpan.
  useEffect(() => {
    if (!detailDirty || isLocked) return;
    const d: DetailSettingsDraft = {};
    DETAIL_EDIT_KEYS.forEach(k => {
      const v = detail[k];
      d[k] = typeof v === 'number' ? v : 0;
    });
    saveDetailDraft(d);
  }, [detail, detailDirty, isLocked, saveDetailDraft]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [viewingItem, setViewingItem] = useState<NeracaItem | null>(null);

  // --- Vendor Discount Modal ---
  const { data: vendorDiscounts = [] } = useVendorDiscounts(neracaId!);
  const [vendorDiscountModalId, setVendorDiscountModalId] = useState<string | null>(null);
  const [vdForm, setVdForm] = useState<{ pct: number | '', cash: number | '', dpPct: number | '', dpCash: number | '', ppnPct: number | '' }>({ pct: '', cash: '', dpPct: '', dpCash: '', ppnPct: '' });


  const activeVendors = useMemo(() => {
    return vendors.filter(v => v.status === 'Active' || !v.status);
  }, [vendors]);
  const [vdFormType, setVdFormType] = useState<'pct' | 'cash'>('pct');
  const [dpFormType, setDpFormType] = useState<'pct' | 'cash'>('pct');

  // Draft lokal modal Diskon Vendor (anti-putus koneksi), per vendor per neraca.
  const vdDraftKey = vendorDiscountModalId ? `neraca-vd:${neracaId}:${vendorDiscountModalId}` : null;
  const { load: loadVdDraft, save: saveVdDraft, clear: clearVdDraft, savedAt: vdSavedAt, restored: vdRestored } =
    useFormDraft<VendorDiscountDraft>(vdDraftKey, { enabled: !!vendorDiscountModalId });

  // Pulihkan draft saat modal diskon dibuka, tanpa setState di dalam effect
  const [prevVdModalId, setPrevVdModalId] = useState<string | null>(null);
  if (prevVdModalId !== vendorDiscountModalId) {
    setPrevVdModalId(vendorDiscountModalId);
    if (vendorDiscountModalId) {
      const d = loadVdDraft();
      if (d) {
        setVdForm({ pct: d.pct, cash: d.cash, dpPct: d.dpPct, dpCash: d.dpCash, ppnPct: d.ppnPct });
        setVdFormType(d.vdFormType);
        setDpFormType(d.dpFormType);
      }
    }
  }

  // Simpan draft otomatis setiap isian diskon berubah.
  useEffect(() => {
    if (!vendorDiscountModalId) return;
    saveVdDraft({ ...vdForm, vdFormType, dpFormType });
  }, [vendorDiscountModalId, vdForm, vdFormType, dpFormType, saveVdDraft]);

  const saveVd = useSaveVendorDiscount();
  const deleteVd = useDeleteVendorDiscount();

  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; type: 'item' | 'vd'; id: string | null; title: string }>({ isOpen: false, type: 'item', id: null, title: '' });

  const handleOpenVdModal = (vendorId: string) => {
    const existing = (vendorDiscounts || []).find(d => d.vendor_id === vendorId);
    if (existing) {
      setVdForm({
        pct: existing.discount_pct || '',
        cash: existing.discount_cash || '',
        dpPct: existing.dp_pct || '',
        dpCash: existing.dp_nominal || '',
        ppnPct: existing.ppn_pct || ''
      });
      setVdFormType(existing.discount_cash > 0 && !existing.discount_pct ? 'cash' : 'pct');
      setDpFormType(existing.dp_nominal && !existing.dp_pct ? 'cash' : 'pct');
    } else {
      setVdForm({ pct: '', cash: '', dpPct: '', dpCash: '', ppnPct: '' });
      setVdFormType('pct');
      setDpFormType('pct');
    }
    setVendorDiscountModalId(vendorId);
  };

  const handleSaveVd = async () => {
    if (!vendorDiscountModalId) return;
    const vendor = vendors.find(v => v.id === vendorDiscountModalId);
    const existing = (vendorDiscounts || []).find(d => d.vendor_id === vendorDiscountModalId);

    const payload = {
      id: existing ? existing.id : generateId('VD'),
      neraca_id: neracaId!,
      vendor_id: vendorDiscountModalId,
      vendor_name: vendor?.vendor_name || vendorDiscountModalId,
      discount_pct: vdFormType === 'pct' ? (Number(vdForm.pct) || 0) : 0,
      discount_cash: vdFormType === 'cash' ? (Number(vdForm.cash) || 0) : 0,
      dp_pct: dpFormType === 'pct' ? (Number(vdForm.dpPct) || 0) : 0,
      dp_nominal: dpFormType === 'cash' ? (Number(vdForm.dpCash) || 0) : 0,
      ppn_pct: Number(vdForm.ppnPct) || 0,
      updated_date: new Date().toISOString().split('T')[0]
    };

    await saveVd.mutateAsync(payload);
    clearVdDraft();
    setVendorDiscountModalId(null);
  };

  const handleDeleteVd = () => {
    const existing = (vendorDiscounts || []).find(d => d.vendor_id === vendorDiscountModalId);
    if (existing) {
      setDeleteModal({ isOpen: true, type: 'vd', id: existing.id, title: 'Hapus Diskon Vendor' });
    }
  };

  const executeDelete = () => {
    if (!deleteModal.id) return;
    if (deleteModal.type === 'item') {
      deleteItem.mutate({ id: deleteModal.id, neraca_id: neracaId! }, { onSuccess: () => setDeleteModal(prev => ({ ...prev, isOpen: false })) });
    } else if (deleteModal.type === 'vd') {
      deleteVd.mutate({ id: deleteModal.id, neraca_id: neracaId! }, {
        onSuccess: () => {
          setDeleteModal(prev => ({ ...prev, isOpen: false }));
          setVendorDiscountModalId(null);
        }
      });
    }
  };

  const { register, handleSubmit, reset, control, watch, formState: { errors } } = useForm<NeracaItem>();

  // Draft lokal form Tambah Item (anti-putus koneksi) — hanya mode buat baru, per neraca.
  const { load: loadItemDraft, save: saveItemDraft, clear: clearItemDraft, savedAt: itemSavedAt, restored: itemRestored } =
    useFormDraft<NeracaItemDraft>(`neraca-item-new:${neracaId}`, { enabled: isModalOpen && !editingItemId });

  // Simpan draft otomatis setiap isian form item berubah (mode tambah).
  useEffect(() => {
    if (!isModalOpen || editingItemId) return;
    // oxlint-disable-next-line react/incompatible-library
    const sub = watch((values) => {
      saveItemDraft({
        vendor_id: values.vendor_id ?? '',
        category_vk: values.category_vk ?? '',
        category_kc: values.category_kc ?? '',
        item_customer: values.item_customer ?? '',
        item_vendor: values.item_vendor ?? '',
        difficulty: values.difficulty ?? '',
        dt_kc: values.dt_kc ?? '',
        dt_vk: values.dt_vk ?? '',
        qty: typeof values.qty === 'number' ? values.qty : 0,
        harga_beli: typeof values.harga_beli === 'number' ? values.harga_beli : 0,
        berat: typeof values.berat === 'number' ? values.berat : 0,
      });
    });
    return () => sub.unsubscribe();
  }, [isModalOpen, editingItemId, watch, saveItemDraft]);

  const openCreate = () => {
    reset(loadItemDraft() ?? {});
    setEditingItemId(null);
    setIsModalOpen(true);
  };

  const openEdit = (item: NeracaItem) => {
    reset(item);
    setEditingItemId(item.id);
    setIsModalOpen(true);
  };

  const onSubmitItem = async (data: NeracaItem) => {
    const selectedVendor = vendors.find(v => v.id === data.vendor_id);
    let payload: NeracaItem = {
      ...data,
      neraca_id: neracaId!,
      vendor_name: selectedVendor?.vendor_name || data.vendor_id,
      qty: Number(data.qty) || 1,
      harga_beli: Number(data.harga_beli) || 0,
      berat: Number(data.berat) || 0,
      id: editingItemId || makeItemId(),
      created_date: editingItemId ? data.created_date : new Date().toISOString().split('T')[0],
      updated_date: new Date().toISOString().split('T')[0]
    };
    saveItem.mutate(payload, { onSuccess: () => { setIsModalOpen(false); if (!editingItemId) clearItemDraft(); } });
  };

  const calculatedItems = useMemo(() => {
    const unCostPct = Number(detail.un_cost) || 0;
    const baseJualTotal = items.reduce((sum, item) => sum + calcBaseHargaJual(item, items, detail), 0);
    const totalUnCost = baseJualTotal * (unCostPct / 100);
    const unCostPerItem = items.length > 0 ? totalUnCost / items.length : 0;

    return items.map(item => {
      const baseHj = calcBaseHargaJual(item, items, detail);
      return {
        ...item,
        baseHj,
        hj: baseHj + unCostPerItem,
      };
    });
  }, [items, detail]);

  const resume = useMemo(() => {
    const modalTotal = calculatedItems.reduce((sum, item) => sum + (Number(item.harga_beli) || 0) * (Number(item.qty) || 1), 0);
    const jualTotal = calculatedItems.reduce((sum, item) => sum + item.hj, 0);
    const totalBerat = calculatedItems.reduce((sum, item) => sum + (Number(item.berat) || 0), 0);
    const discPct = Number(detail.disc) || 0;
    const ppnPct = Number(detail.ppn);
    const jualAfterDisc = jualTotal * (1 - discPct / 100);
    const ppn = jualAfterDisc * (ppnPct / 100);
    const beforeMargin = jualAfterDisc + ppn;
    const marginAmount = beforeMargin * (customerMargin / 100);
    const grandTotal = beforeMargin + marginAmount;
    const marginTotal = jualTotal - modalTotal;
    const marginPct = modalTotal > 0 ? (marginTotal / modalTotal) * 100 : 0;
    // Margin didistribusikan rata ke tiap item (per unit) agar tampil di rincian item.
    const marginPerItem = calculatedItems.length > 0 ? marginAmount / calculatedItems.length : 0;
    return { modalTotal, jualTotal, totalAfterDisc: jualAfterDisc, ppn, marginAmount, grandTotal, marginTotal, marginPct, totalBerat, marginPerItem };
  }, [calculatedItems, detail, customerMargin]);

  const totalOngkirVK = VK_GROUPS.reduce((s, g) => s + (Number(detail[`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType]) || 0), 0);
  const totalOngkirKC = KC_GROUPS.reduce((s, g) => s + (Number(detail[`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType]) || 0), 0);

  const isLoading = isLoadingDetail || isLoadingItems;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <button onClick={() => navigate('/neraca')} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors mt-1">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 break-words">{neraca?.name || 'Detail Neraca'}</h1>
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-sm text-gray-600">
            <span className="font-medium text-gray-800">{neracaCustomer?.company_name || neracaInquiry?.customer_name || '-'}</span>
            <span className="text-gray-300">|</span>
            <span>Margin {customerMargin}%</span>
            <button
              onClick={openMarginModal}
              className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
              title="Atur Margin Customer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-sm text-gray-500 mt-0.5">Kalkulasi harga dan evaluasi penawaran</p>
          {/* Neraca tabs */}
          {neraca && neracas.filter(n => n.inquiry_id === neraca.inquiry_id).length > 1 && (
            <div className="flex flex-wrap gap-1 mt-3">
              {neracas.filter(n => n.inquiry_id === neraca.inquiry_id).map(n => (
                <button
                  key={n.id}
                  onClick={() => navigate(`/neraca/${neraca.inquiry_id}/${n.id}`)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${n.id === neracaId
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300 hover:text-blue-600 hover:bg-blue-50'
                    }`}
                >
                  {n.name || 'Neraca'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-gray-400" /></div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">

          {/* LEFT: Ongkir Settings */}
          <div className="xl:col-span-1 space-y-4">
            {/* Ongkir Vendor-Kantor */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="bg-blue-600 px-4 py-2.5">
                <h3 className="text-sm font-semibold text-white">Ongkir Vendor-Kantor</h3>
              </div>
              <div className="divide-y divide-gray-100">
                {VK_GROUPS.map(g => (
                  <div key={g} className="flex items-center justify-between px-4 py-2.5 gap-3">
                    <span className="text-sm font-medium text-gray-700 w-16 whitespace-nowrap">Group {g}</span>
                    <ThousandInput
                      value={detail[`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType] as any}
                      onChange={val => updateDetail(`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType, val)}
                      className="flex-1 min-w-0 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between px-4 py-2.5 gap-3 bg-gray-50">
                  <span className="text-sm font-semibold text-gray-700 w-16 whitespace-nowrap">Total</span>
                  <span className="flex-1 min-w-0 text-right text-sm font-semibold text-blue-700">Rp {fmt(totalOngkirVK)}</span>
                </div>
              </div>
            </div>

            {/* Ongkir Kantor-Customer */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="bg-emerald-600 px-4 py-2.5">
                <h3 className="text-sm font-semibold text-white">Ongkir Kantor-Customer</h3>
              </div>
              <div className="divide-y divide-gray-100">
                {KC_GROUPS.map(g => (
                  <div key={g} className="flex items-center justify-between px-4 py-2.5 gap-3">
                    <span className="text-sm font-medium text-gray-700 w-16 whitespace-nowrap">Group {g}</span>
                    <ThousandInput
                      value={detail[`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType] as any}
                      onChange={val => updateDetail(`ongkir_${g.toLowerCase()}` as keyof NeracaDetailType, val)}
                      className="flex-1 min-w-0 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between px-4 py-2.5 gap-3 bg-gray-50">
                  <span className="text-sm font-semibold text-gray-700 w-16 whitespace-nowrap">Total</span>
                  <span className="flex-1 min-w-0 text-right text-sm font-semibold text-emerald-700">Rp {fmt(totalOngkirKC)}</span>
                </div>
              </div>
            </div>

            {/* Difficulty */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="bg-amber-500 px-4 py-2.5">
                <h3 className="text-sm font-semibold text-white">Difficulty of Item (%) per item</h3>
              </div>
              <div className="divide-y divide-gray-100">
                {DIFFICULTIES.map(d => (
                  <div key={d} className="flex items-center justify-between px-4 py-2.5 gap-3">
                    <span className="text-sm font-medium text-gray-700 w-16 whitespace-nowrap">{d}</span>
                    <ThousandInput
                      value={detail[`difficulty_${d.toLowerCase()}` as keyof NeracaDetailType] as any}
                      onChange={val => updateDetail(`difficulty_${d.toLowerCase()}` as keyof NeracaDetailType, val)}
                      className="flex-1 min-w-0 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Save settings */}
            {!isLocked && <DraftIndicator savedAt={detailSavedAt} restored={detailRestored} onClear={clearDetailDraft} />}
            <Button onClick={saveDetailHandler} loading={saveDetail.isPending} disabled={isLocked || !detailDirty} className="w-full" variant={detailDirty ? 'primary' : 'secondary'}>
              <Save className="w-4 h-4" /> Simpan Pengaturan
            </Button>
          </div>

          {/* RIGHT: Items + Resume */}
          <div className="xl:col-span-3 space-y-4">
            {/* Items Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Lock Alert */}
              {isLocked && (
                <div className="flex items-start gap-3 px-5 py-3 bg-amber-50 border-b border-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                  <div className="text-sm text-amber-800">
                    <span className="font-semibold">Neraca Terkunci</span> - Neraca ini sudah mencapai tahap Invoice. Hapus Invoice terkait terlebih dahulu untuk dapat mengedit item.
                  </div>
                  <Lock className="w-4 h-4 text-amber-600 ml-auto flex-shrink-0" />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-gray-100">
                <h3 className="font-semibold text-gray-800">Daftar Item</h3>
                <Button size="sm" onClick={openCreate} disabled={isLocked}>
                  <Plus className="w-3.5 h-3.5" /> Tambah Item
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-100 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 whitespace-nowrap">#</th>
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 whitespace-nowrap">Vendor</th>
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 whitespace-nowrap min-w-[150px]">Item Customer</th>
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 whitespace-nowrap min-w-[150px]">Item Vendor</th>
                      <th className="px-3 py-2.5 text-center text-xs font-medium text-gray-500 whitespace-nowrap">Cat VK</th>
                      <th className="px-3 py-2.5 text-center text-xs font-medium text-gray-500 whitespace-nowrap">Cat KC</th>
                      <th className="px-3 py-2.5 text-center text-xs font-medium text-gray-500 whitespace-nowrap">Difficulty</th>
                      <th className="px-3 py-2.5 text-center text-xs font-medium text-gray-500 whitespace-nowrap">DT K-C</th>
                      <th className="px-3 py-2.5 text-center text-xs font-medium text-gray-500 whitespace-nowrap">DT V-K</th>
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500 whitespace-nowrap">Qty</th>
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500 whitespace-nowrap">Harga Beli</th>
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500 whitespace-nowrap">Total Beli</th>
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500 whitespace-nowrap">Harga Jual</th>
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500 whitespace-nowrap">Total Jual</th>
                      <th className="px-3 py-2.5 whitespace-nowrap"></th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-100">
                    {calculatedItems.length === 0 ? (
                      <tr><td colSpan={14} className="px-4 py-8 text-center text-gray-500 text-sm">Belum ada item di neraca ini</td></tr>
                    ) : (
                      calculatedItems.map((item, idx) => {
                        const isFirstVendorItem = calculatedItems.findIndex(i => i.vendor_id === item.vendor_id) === idx;
                        return (
                          <tr key={item.id} className="hover:bg-gray-50">
                            <td className="px-3 py-2.5 text-gray-500 text-xs">{idx + 1}</td>
                            <td className="px-3 py-2.5 text-gray-800 font-medium">
                              <div className="flex items-center gap-1.5">
                                <span>{item.vendor_name}</span>
                                {isFirstVendorItem && (
                                  <button onClick={() => handleOpenVdModal(item.vendor_id)} className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Atur Diskon Vendor">
                                    <Settings className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-gray-700 max-w-[150px] truncate">{item.item_customer}</td>
                            <td className="px-3 py-2.5 text-gray-500 max-w-[150px] truncate">{item.item_vendor}</td>
                            <td className="px-3 py-2.5 text-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-medium">{item.category_vk}</span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">{item.category_kc}</span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">{item.difficulty}</span>
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              {item.dt_kc ? <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-xs font-medium">{formatDeliveryTime(item.dt_kc)}</span> : <span className="text-gray-300 text-xs">-</span>}
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              {item.dt_vk ? <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium">{formatDeliveryTime(item.dt_vk)}</span> : <span className="text-gray-300 text-xs">-</span>}
                            </td>
                            <td className="px-3 py-2.5 text-right text-gray-800">{item.qty}</td>
                            <td className="px-3 py-2.5 text-right text-gray-800">{fmt(Number(item.harga_beli))}</td>
                            <td className="px-3 py-2.5 text-right font-semibold text-gray-800">{fmt((Number(item.harga_beli) || 0) * (Number(item.qty) || 1))}</td>
                            <td className="px-3 py-2.5 text-right text-blue-700">{fmt((item.hj + resume.marginPerItem) / (Number(item.qty) || 1))}</td>
                            <td className="px-3 py-2.5 text-right font-semibold text-blue-700">{fmt(item.hj + resume.marginPerItem)}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1">
                                <button onClick={() => setViewingItem(item)} className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="Lihat Resume Item">
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {!isLocked && (
                                  <>
                                    <button onClick={() => openEdit(item)} className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="Edit Item">
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => setDeleteModal({ isOpen: true, type: 'item', id: item.id, title: 'Hapus Item' })} className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" title="Hapus Item">
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Resume */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 font-semibold text-gray-800">Resume</div>
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
                {/* Left: Calculation chain */}
                <div className="px-4 sm:px-5 py-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Jual Total</span>
                    <span className="font-semibold text-gray-900">Rp {fmt(resume.jualTotal + resume.marginAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600">Disc (%)</span>
                    <ThousandInput
                      isFloat
                      value={detail.disc as any}
                      onChange={val => updateDetail('disc', val)}
                      className="w-20 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Total After Disc</span>
                    <span className="font-semibold text-gray-900">Rp {fmt(resume.totalAfterDisc + resume.marginAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600">PPN (%)</span>
                    <ThousandInput
                      isFloat
                      value={detail.ppn ?? 11}
                      onChange={val => updateDetail('ppn', val)}
                      className="w-20 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">PPN</span>
                    <span className="text-gray-900">Rp {fmt(resume.ppn)}</span>
                  </div>
                  <div className="border-t border-gray-200 pt-2 flex justify-between text-base font-bold">
                    <span>Grand Total</span>
                    <span className="text-blue-700">Rp {fmt(resume.grandTotal)}</span>
                  </div>
                </div>
                {/* Right: Summary info */}
                <div className="px-4 sm:px-5 py-4 space-y-2 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600">Un Cost (%)</span>
                    <ThousandInput
                      isFloat
                      value={detail.un_cost as any}
                      onChange={val => updateDetail('un_cost', val)}
                      className="w-20 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={isLocked}
                    />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Total Berat</span>
                    <span className="font-semibold text-gray-900">{fmt(resume.totalBerat)} kg</span>
                  </div>
                  <div className="border-t border-gray-100 pt-2 flex justify-between">
                    <span className="text-gray-600">Modal Total</span>
                    <span className="font-semibold text-gray-900">Rp {fmt(resume.modalTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Jual Total (sebelum margin)</span>
                    <span className="font-semibold text-gray-900">Rp {fmt(resume.jualTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Margin Total</span>
                    <span className="font-semibold text-emerald-600">Rp {fmt(resume.marginTotal)}</span>
                  </div>
                  <div className="border-t border-gray-200 pt-2 flex justify-between text-sm font-bold">
                    <span>% Margin Total</span>
                    <span className="text-emerald-600">{resume.marginPct.toFixed(2)}%</span>
                  </div>
                </div>
              </div>
              {detailDirty && !isLocked && (
                <div className="px-5 pb-4 border-t border-gray-100">
                  <Button onClick={saveDetailHandler} loading={saveDetail.isPending} className="w-full" size="sm">
                    <Save className="w-3.5 h-3.5" /> Simpan Perubahan
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Form - Add/Edit Item */}
      <Modal size="lg" isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingItemId ? 'Edit Item' : 'Tambah Item'}>
        <form onSubmit={handleSubmit(onSubmitItem)} className="space-y-4">
          {!editingItemId && <DraftIndicator savedAt={itemSavedAt} restored={itemRestored} onClear={clearItemDraft} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Pilih Vendor" required error={errors.vendor_id?.message}>
              <Controller
                control={control}
                name="vendor_id"
                rules={{ required: 'Wajib dipilih' }}
                render={({ field }) => (
                  <SearchableSelect
                    options={activeVendors.map(v => ({ value: v.id, label: v.vendor_name }))}
                    value={field.value || ''}
                    onChange={field.onChange}
                    placeholder="-- Pilih Vendor --"
                    error={!!errors.vendor_id}
                  />
                )}
              />
            </FormField>
            <div className="grid grid-cols-2 gap-2">
              <FormField label="Kategori VK" required>
                <select {...register('category_vk', { required: true })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100">
                  <option value="">--</option>
                  {VK_GROUPS.map(g => <option key={g} value={g}>Group {g}</option>)}
                </select>
              </FormField>
              <FormField label="Kategori KC" required>
                <select {...register('category_kc', { required: true })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100">
                  <option value="">--</option>
                  {KC_GROUPS.map(g => <option key={g} value={g}>Group {g}</option>)}
                </select>
              </FormField>
            </div>
          </div>

          <div className="space-y-4">
            <FormField label="Item Customer" required error={errors.item_customer?.message}>
              <textarea {...register('item_customer', { required: 'Wajib diisi' })} rows={3}
                placeholder="Nama item sesuai permintaan customer..."
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 resize-none" />
            </FormField>
            <FormField label="Item Vendor" required error={errors.item_vendor?.message}>
              <textarea {...register('item_vendor', { required: 'Wajib diisi' })} rows={3}
                placeholder="Nama item dari vendor..."
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 resize-none" />
            </FormField>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            <FormField label="Difficulty" required>
              <select {...register('difficulty', { required: true })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100">
                <option value="">--</option>
                {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </FormField>
            <FormField label="DT K-C">
              <select {...register('dt_kc')}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100">
                <option value="">--</option>
                {DELIVERY_TIMES.map(dt => <option key={dt} value={dt}>{dt}</option>)}
              </select>
            </FormField>
            <FormField label="DT V-K">
              <select {...register('dt_vk')}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100">
                <option value="">--</option>
                {DELIVERY_TIMES.map(dt => <option key={dt} value={dt}>{dt}</option>)}
              </select>
            </FormField>
            <FormField label="Qty" required error={errors.qty?.message}>
              <Controller name="qty" control={control} rules={{ required: 'Wajib' }} render={({ field }) => (
                <ThousandInput value={field.value} onChange={field.onChange} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100" />
              )} />
            </FormField>
            <FormField label="Harga Beli" required error={errors.harga_beli?.message}>
              <Controller name="harga_beli" control={control} rules={{ required: 'Wajib' }} render={({ field }) => (
                <ThousandInput value={field.value} onChange={field.onChange} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100" />
              )} />
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Berat (kg)">
              <Controller name="berat" control={control} render={({ field }) => (
                <ThousandInput isFloat value={field.value} onChange={field.onChange} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100" />
              )} />
            </FormField>
          </div>



          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)} disabled={saveItem.isPending}>Batal</Button>
            <Button type="submit" loading={saveItem.isPending}>
              {editingItemId ? 'Simpan Perubahan' : 'Tambah Item'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Form - View Item Resume */}
      <Modal isOpen={!!viewingItem} onClose={() => setViewingItem(null)} title="Resume Item Detail">
        {viewingItem && (() => {
          const hb = Number(viewingItem.harga_beli) || 0;
          const qty = Number(viewingItem.qty) || 1;

          const hbDiskon = hb;

          const sameVK = items.filter(i => i.category_vk === viewingItem.category_vk).length || 1;
          const sameKC = items.filter(i => i.category_kc === viewingItem.category_kc).length || 1;
          const sameDiff = items.filter(i => i.difficulty === viewingItem.difficulty).length || 1;

          const ongkirVKPerItem = getOngkirVK(detail, viewingItem.category_vk) / sameVK;
          const ongkirKCPerItem = getOngkirKC(detail, viewingItem.category_kc) / sameKC;
          const difficultyPct = getDifficultyValue(detail, viewingItem.difficulty);
          const difficultyPerItem = (hbDiskon * (difficultyPct / 100)) / sameDiff;

          const hjSatuan = hbDiskon + ongkirVKPerItem + ongkirKCPerItem + difficultyPerItem;

          // uncost
          const unCostPct = Number(detail.un_cost) || 0;
          const baseJualTotal = items.reduce((sum, item) => sum + calcBaseHargaJual(item, items, detail), 0);
          const totalUnCost = baseJualTotal * (unCostPct / 100);
          const unCostPerItem = items.length > 0 ? totalUnCost / items.length : 0;

          // Un Cost & Margin adalah alokasi tingkat dokumen (per baris item).
          // Dibagi qty agar tampil sebagai nilai per unit dan konsisten dengan tabel.
          const unCostPerUnit = qty > 0 ? unCostPerItem / qty : 0;
          const marginPerUnit = qty > 0 ? resume.marginPerItem / qty : 0;
          const finalHjSatuan = hjSatuan + unCostPerUnit + marginPerUnit;
          const finalHjTotal = finalHjSatuan * qty;

          return (
            <div className="space-y-5">
              <div className="bg-blue-50/50 p-4 rounded-lg space-y-2">
                <div className="flex items-start gap-4">
                  <div className="flex-1">
                    <h4 className="text-sm font-semibold text-gray-900">{viewingItem.item_customer}</h4>
                    <p className="text-xs text-gray-500 mt-1">Vendor: {viewingItem.item_vendor}</p>
                    <p className="text-xs text-gray-500">{viewingItem.vendor_name}</p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2 py-1 bg-white border border-gray-200 rounded text-xs font-medium text-gray-700">
                      Qty: {qty}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-gray-100 rounded-lg shadow-sm">
                <div className="px-4 py-3 border-b border-gray-100 font-medium text-sm text-gray-800">
                  Kalkulasi Harga Jual
                </div>
                <div className="p-4 space-y-3 text-sm">
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Harga Beli Satuan</span>
                    <span className="font-medium text-gray-900">Rp {fmt(hb)}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Ongkir Vendor-Kantor (Group {viewingItem.category_vk} ÷ {sameVK} item)</span>
                    <span className="font-medium text-gray-900">+ Rp {fmt(ongkirVKPerItem)}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Ongkir Kantor-Customer (Group {viewingItem.category_kc} ÷ {sameKC} item)</span>
                    <span className="font-medium text-gray-900">+ Rp {fmt(ongkirKCPerItem)}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Difficulty Add-on ({difficultyPct}% ÷ {sameDiff} item)</span>
                    <span className="font-medium text-gray-900">+ Rp {fmt(difficultyPerItem)}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Un Cost Tambahan (Alokasi Rata ÷ {qty} unit)</span>
                    <span className="font-medium text-gray-900">+ Rp {fmt(unCostPerUnit)}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-600">
                    <span>Margin Customer ({customerMargin}% ÷ {items.length} item ÷ {qty} unit)</span>
                    <span className="font-medium text-gray-900">+ Rp {fmt(marginPerUnit)}</span>
                  </div>

                  <div className="border-t border-gray-100 pt-3 flex justify-between items-center font-semibold text-gray-800">
                    <span>Harga Jual Satuan Final</span>
                    <span className="text-blue-700">Rp {fmt(finalHjSatuan)}</span>
                  </div>

                  <div className="border-t border-dashed border-gray-200 mt-3 pt-3 flex justify-between items-center text-base font-bold text-gray-900">
                    <span>Total Harga Jual ({qty} unit)</span>
                    <span className="text-blue-700">Rp {fmt(finalHjTotal)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button variant="secondary" onClick={() => setViewingItem(null)}>Tutup</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal Form - Vendor Discount */}
      <Modal size="lg" isOpen={!!vendorDiscountModalId} onClose={() => setVendorDiscountModalId(null)} title={`Atur Diskon Vendor: ${vendors.find(v => v.id === vendorDiscountModalId)?.vendor_name}`}>
        {vendorDiscountModalId && (() => {
          const vItems = calculatedItems.filter(i => i.vendor_id === vendorDiscountModalId);
          const totalBeli = vItems.reduce((s, i) => s + ((Number(i.harga_beli) || 0) * (Number(i.qty) || 1)), 0);

          let totalDiscVal = 0;
          if (vdFormType === 'pct' && Number(vdForm.pct) > 0) {
            totalDiscVal = totalBeli * (Number(vdForm.pct) / 100);
          } else if (vdFormType === 'cash' && Number(vdForm.cash) > 0) {
            totalDiscVal = Number(vdForm.cash);
          }

          return (
            <div className="space-y-6">
              <DraftIndicator savedAt={vdSavedAt} restored={vdRestored} onClear={clearVdDraft} />
              <div className="bg-white border border-gray-100 rounded-lg shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-100 text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium text-gray-500">Vendor</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-500">Qty</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-500">Harga Beli Satuan</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-500">Total Beli</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-500">Setelah Diskon</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {vItems.map((i, idx) => {
                        const totalBeliRow = (Number(i.harga_beli) || 0) * (Number(i.qty) || 1);

                        let discRow = 0;
                        if (vdFormType === 'pct' && Number(vdForm.pct) > 0) {
                          discRow = totalBeliRow * (Number(vdForm.pct) / 100);
                        } else if (vdFormType === 'cash' && Number(vdForm.cash) > 0 && totalBeli > 0) {
                          discRow = Number(vdForm.cash) * (totalBeliRow / totalBeli);
                        }
                        const setelahDiskonRow = totalBeliRow - discRow;

                        return (
                          <tr key={idx}>
                            <td className="px-3 py-2 text-gray-800 text-justify">
                              <div className="mb-4">
                                <div>item customer :</div>
                                <div>{i.item_customer}</div>
                              </div>
                              <div>
                                <div><strong>offer to :</strong></div>
                                <div>{i.item_vendor}</div>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right">{i.qty}</td>
                            <td className="px-3 py-2 text-right">Rp {fmt(Number(i.harga_beli) || 0)}</td>
                            <td className="px-3 py-2 text-right">Rp {fmt(totalBeliRow)}</td>
                            <td className="px-3 py-2 text-right font-medium text-emerald-700">Rp {fmt(setelahDiskonRow)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-gray-50 font-semibold">
                      <tr>
                        <td colSpan={3} className="px-3 py-2 text-right">Total:</td>
                        <td className="px-3 py-2 text-right text-blue-700">Rp {fmt(totalBeli)}</td>
                        <td className="px-3 py-2 text-right text-emerald-700">Rp {fmt(totalBeli - totalDiscVal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                <div className="mb-3">
                  <span className="text-sm font-medium text-gray-700 block mb-2">Tipe Diskon</span>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input type="radio" name="vdType" value="pct" checked={vdFormType === 'pct'} onChange={() => setVdFormType('pct')} className="text-blue-600 focus:ring-blue-500" />
                      Persen (%)
                    </label>
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input type="radio" name="vdType" value="cash" checked={vdFormType === 'cash'} onChange={() => setVdFormType('cash')} className="text-blue-600 focus:ring-blue-500" />
                      Tunai (Rp)
                    </label>
                  </div>
                </div>

                {vdFormType === 'pct' && (
                  <FormField label="Diskon Persen (%)">
                    <ThousandInput isFloat value={vdForm.pct} onChange={val => setVdForm({ ...vdForm, pct: val })} placeholder="Cth: 10" className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </FormField>
                )}
                {vdFormType === 'cash' && (
                  <FormField label="Diskon Tunai (Rp)">
                    <ThousandInput value={vdForm.cash} onChange={val => setVdForm({ ...vdForm, cash: val })} placeholder="Cth: 500000" className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </FormField>
                )}
              </div>

              <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
                <div className="mb-3">
                  <span className="text-sm font-medium text-blue-900 block mb-2">Tipe Down Payment (DP)</span>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 text-sm cursor-pointer text-blue-900">
                      <input type="radio" name="dpType" value="pct" checked={dpFormType === 'pct'} onChange={() => setDpFormType('pct')} className="text-blue-600 focus:ring-blue-500" />
                      Persen (%)
                    </label>
                    <label className="flex items-center gap-2 text-sm cursor-pointer text-blue-900">
                      <input type="radio" name="dpType" value="cash" checked={dpFormType === 'cash'} onChange={() => setDpFormType('cash')} className="text-blue-600 focus:ring-blue-500" />
                      Tunai (Rp)
                    </label>
                  </div>
                </div>

                {dpFormType === 'pct' && (
                  <FormField label="DP Persen (%)">
                    <ThousandInput isFloat value={vdForm.dpPct} onChange={val => setVdForm({ ...vdForm, dpPct: val })} placeholder="Cth: 50" className="w-full px-3 py-2 rounded-lg border border-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400" />
                  </FormField>
                )}
                {dpFormType === 'cash' && (
                  <FormField label="DP Tunai (Rp)">
                    <ThousandInput value={vdForm.dpCash} onChange={val => setVdForm({ ...vdForm, dpCash: val })} placeholder="Cth: 5000000" className="w-full px-3 py-2 rounded-lg border border-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400" />
                  </FormField>
                )}
              </div>

              {/* PPN Section */}
              <div className="bg-amber-50 p-4 rounded-lg border border-amber-100">
                <FormField label="PPN (%)">
                  <ThousandInput isFloat value={vdForm.ppnPct} onChange={val => setVdForm({ ...vdForm, ppnPct: val as number | '' })} placeholder="Cth: 11" className="w-full px-3 py-2 rounded-lg border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </FormField>
              </div>

              <div className="bg-emerald-50 p-4 rounded-lg flex flex-col gap-2 border border-emerald-100">
                <div className="flex justify-between items-center text-emerald-800">
                  <span className="font-medium text-sm">Total Nilai Diskon:</span>
                  <span className="font-bold">Rp {fmt(totalDiscVal)}</span>
                </div>
                <div className="flex justify-between items-center text-emerald-800">
                  <span className="font-medium text-sm">Setelah Diskon:</span>
                  <span className="font-bold">Rp {fmt(totalBeli - totalDiscVal)}</span>
                </div>
                {Number(vdForm.ppnPct) > 0 && (
                  <div className="flex justify-between items-center text-amber-700">
                    <span className="font-medium text-sm">PPN ({vdForm.ppnPct}%):</span>
                    <span className="font-bold">Rp {fmt((totalBeli - totalDiscVal) * Number(vdForm.ppnPct) / 100)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-emerald-900 border-t border-emerald-200 pt-2">
                  <span className="font-medium">Total Setelah Diskon + PPN:</span>
                  <span className="text-xl font-bold">Rp {fmt((totalBeli - totalDiscVal) * (1 + (Number(vdForm.ppnPct) || 0) / 100))}</span>
                </div>
              </div>



              <div className="flex flex-wrap justify-between gap-2 pt-4 border-t border-gray-100 mt-2">
                <Button variant="danger" type="button" onClick={handleDeleteVd} disabled={!(vendorDiscounts || []).find(d => d.vendor_id === vendorDiscountModalId)}>
                  Hapus Diskon
                </Button>
                <div className="flex gap-2">
                  <Button variant="secondary" type="button" onClick={() => setVendorDiscountModalId(null)}>Batal</Button>
                  <Button type="button" onClick={handleSaveVd} loading={saveVd.isPending}>Simpan Diskon</Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal Form - Pengaturan Margin Customer */}
      <Modal size="sm" isOpen={isMarginModalOpen} onClose={() => setIsMarginModalOpen(false)} title="Atur Margin Customer">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            {neracaCustomer?.company_name || neracaInquiry?.customer_name || '-'}
          </p>
          <FormField label="Margin (%)">
            <ThousandInput
              isFloat
              value={marginForm}
              onChange={val => setMarginForm(val)}
              placeholder="Cth: 10"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsMarginModalOpen(false)}>Batal</Button>
            <Button type="button" onClick={handleSaveMargin} loading={saveCustomer.isPending}>Simpan</Button>
          </div>
        </div>
      </Modal>

      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={executeDelete}
        title={deleteModal.title}
        description={deleteModal.type === 'item' ? 'Yakin ingin menghapus item ini dari neraca?' : 'Yakin ingin menghapus diskon untuk vendor ini?'}
        isLoading={deleteModal.type === 'item' ? deleteItem.isPending : deleteVd.isPending}
      />
    </div>
  );
}
