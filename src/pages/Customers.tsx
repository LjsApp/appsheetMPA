import { useState, useMemo, useEffect } from 'react';
import { Plus, Edit2, Trash2, Loader2, Building2, Users, Percent, Save, Download } from 'lucide-react';
import { PageHeader, Button, Input, FormField } from '@/components/ui';
import DataTable from '@/components/DataTable';
import Modal from '@/components/Modal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import TableToolbar from '@/components/TableToolbar';
import SearchableSelect from '@/components/SearchableSelect';
import DraftIndicator from '@/components/DraftIndicator';
import OfflineState from '@/components/OfflineState';
import { useFormDraft } from '@/hooks/useFormDraft';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import type { Customer, PIC } from '@/types';
import { useForm } from 'react-hook-form';
import { useCustomers, useSaveCustomer, useDeleteCustomer, usePics, useSavePic, useDeletePic, useUploadFile } from '@/hooks/useData';
import { toast } from '@/store/toastStore';
import { generateId } from '@/lib/utils';
import { buildCsv, downloadCsv } from '@/lib/csv';

interface CustomerDraft {
  code: string;
  company_name: string;
  email: string;
  office_address: string;
  warehouse_address: string;
}

interface PicDraft {
  name: string;
  customer_id: string;
  position: string;
  phone: string;
}

export default function Customers() {
  const online = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<'customers' | 'pics' | 'margin'>('customers');
  const [search, setSearch] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Margin settings (Pengaturan Margin) state
  const [marginEdits, setMarginEdits] = useState<Record<string, string>>({});
  const [isSavingMargins, setIsSavingMargins] = useState(false);

  // Draft lokal tab Pengaturan Margin (anti-putus koneksi).
  const { load: loadMarginDraft, save: saveMarginDraft, clear: clearMarginDraft, savedAt: marginSavedAt, restored: marginRestored } =
    useFormDraft<Record<string, string>>('customer-margin-edits', { enabled: activeTab === 'margin' });

  // Pulihkan draft saat berpindah ke tab Margin, tanpa setState di dalam effect
  const [prevActiveTab, setPrevActiveTab] = useState(activeTab);
  if (prevActiveTab !== activeTab) {
    setPrevActiveTab(activeTab);
    if (activeTab === 'margin') {
      const d = loadMarginDraft();
      if (d) setMarginEdits(d);
    }
  }

  // Simpan draft otomatis saat nilai margin diubah (belum disimpan).
  useEffect(() => {
    if (activeTab !== 'margin') return;
    if (Object.keys(marginEdits).length === 0) return;
    saveMarginDraft(marginEdits);
  }, [activeTab, marginEdits, saveMarginDraft]);

  
  // Customer state
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [selectedNpwpFile, setSelectedNpwpFile] = useState<File | null>(null);
  
  // PIC state
  const [isPicModalOpen, setIsPicModalOpen] = useState(false);
  const [editingPicId, setEditingPicId] = useState<string | null>(null);
  const [isEditingPic, setIsEditingPic] = useState(false);

  const { data: customers = [], isLoading: isLoadingCustomers, isError: isErrorCustomers, refetch: refetchCustomers } = useCustomers();
  const saveCustomer = useSaveCustomer();
  const deleteCustomer = useDeleteCustomer();
  const uploadFile = useUploadFile();

  const { data: pics = [], isLoading: isLoadingPics, isError: isErrorPics, refetch: refetchPics } = usePics();
  const savePic = useSavePic();
  const deletePic = useDeletePic();

  const customerForm = useForm<Customer>();
  const picForm = useForm<PIC>();
  // watch() react-hook-form tidak dapat dianalisis React Compiler.
  // oxlint-disable-next-line react/incompatible-library
  const picCustomerId = picForm.watch('customer_id');

  // Draft lokal untuk form tambah (anti-putus koneksi) — hanya mode buat baru.
  const { load: loadCustomerDraft, save: saveCustomerDraft, clear: clearCustomerDraft, savedAt: customerSavedAt, restored: customerRestored } =
    useFormDraft<CustomerDraft>('customer-new', { enabled: isCustomerModalOpen && !isEditingCustomer });
  const { load: loadPicDraft, save: savePicDraft, clear: clearPicDraft, savedAt: picSavedAt, restored: picRestored } =
    useFormDraft<PicDraft>('pic-new', { enabled: isPicModalOpen && !isEditingPic });

  // Simpan draft otomatis setiap isian form berubah (mode tambah).
  useEffect(() => {
    if (!isCustomerModalOpen || isEditingCustomer) return;
    // oxlint-disable-next-line react/incompatible-library
    const sub = customerForm.watch((values) => {
      saveCustomerDraft({
        code: values.code ?? '',
        company_name: values.company_name ?? '',
        email: values.email ?? '',
        office_address: values.office_address ?? '',
        warehouse_address: values.warehouse_address ?? '',
      });
    });
    return () => sub.unsubscribe();
  }, [isCustomerModalOpen, isEditingCustomer, customerForm, saveCustomerDraft]);

  useEffect(() => {
    if (!isPicModalOpen || isEditingPic) return;
    // oxlint-disable-next-line react/incompatible-library
    const sub = picForm.watch((values) => {
      savePicDraft({
        name: values.name ?? '',
        customer_id: values.customer_id ?? '',
        position: values.position ?? '',
        phone: values.phone ?? '',
      });
    });
    return () => sub.unsubscribe();
  }, [isPicModalOpen, isEditingPic, picForm, savePicDraft]);


  const filteredCustomers = useMemo(() => {
    return customers.filter(c =>
      (c.company_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (c.code || '').toLowerCase().includes(search.toLowerCase())
    );
  }, [customers, search]);

  const filteredPics = useMemo(() => {
    return pics.filter(p =>
      (p.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (customers.find(c => c.id === p.customer_id)?.company_name || '').toLowerCase().includes(search.toLowerCase())
    );
  }, [pics, customers, search]);

  const totalPages = Math.max(1, Math.ceil((activeTab === 'customers' ? filteredCustomers.length : filteredPics.length) / rowsPerPage));
  const paginatedCustomers = filteredCustomers.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
  const paginatedPics = filteredPics.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  // --- Customer Actions ---
  const openCreateCustomer = () => {
    customerForm.reset({ npwp: '', ...(loadCustomerDraft() ?? {}) });
    setSelectedNpwpFile(null);
    setEditingCustomerId(null);
    setIsEditingCustomer(false);
    setIsCustomerModalOpen(true);
  };

  const openEditCustomer = (customer: Customer) => {
    customerForm.reset(customer);
    setSelectedNpwpFile(null);
    setEditingCustomerId(customer.id);
    setIsEditingCustomer(true);
    setIsCustomerModalOpen(true);
  };

  const onCustomerSubmit = async (data: Customer) => {
    // Validasi keunikan kode customer
    const isDuplicate = customers.some(c => c.code.toLowerCase() === data.code.toLowerCase() && c.id !== editingCustomerId);
    if (isDuplicate) {
      customerForm.setError('code', { type: 'manual', message: 'Kode customer sudah digunakan' });
      return;
    }

    let payload = { ...data };

    // Handle NPWP file upload if a new file is selected
    if (selectedNpwpFile) {
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(selectedNpwpFile);
          reader.onload = () => {
            const result = reader.result as string;
            // Get only the base64 part, remove data:image/png;base64,
            resolve(result.split(',')[1]);
          };
          reader.onerror = error => reject(error);
        });

        const uploadedUrl = await uploadFile.mutateAsync({
          filename: selectedNpwpFile.name,
          mimeType: selectedNpwpFile.type,
          base64: base64,
        });

        payload.npwp = uploadedUrl;
      } catch {
        toast.error('Gagal mengunggah file NPWP. Silakan coba lagi.');
        return;
      }
    }

    if (!editingCustomerId) {
      payload = {
        ...payload,                 // <-- pakai payload (sudah berisi npwp URL), bukan data
        id: generateId('CUS'),
        status: 'Active',
        created_date: new Date().toISOString().split('T')[0],
        updated_date: new Date().toISOString().split('T')[0],
      };
    } else {
      payload.updated_date = new Date().toISOString().split('T')[0];
    }
    
    saveCustomer.mutate(payload, {
      onSuccess: () => {
        setIsCustomerModalOpen(false);
        if (!editingCustomerId) clearCustomerDraft();
        toast.success(isEditingCustomer ? 'Customer berhasil diperbarui' : 'Customer berhasil ditambahkan');
      },
      onError: () => toast.error('Gagal menyimpan customer'),
    });
  };

  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; type: 'customer' | 'pic'; id: string | null; title: string; desc: string }>({ isOpen: false, type: 'customer', id: null, title: '', desc: '' });

  const handleDeleteCustomer = (id: string) => {
    const relatedPics = pics.filter(p => p.customer_id === id);
    if (relatedPics.length > 0) {
      setDeleteModal({ isOpen: true, type: 'customer', id, title: 'Hapus Customer', desc: `Peringatan: Terdapat ${relatedPics.length} PIC yang terhubung dengan customer ini.\n\nMenghapus customer akan menghapus PIC tersebut juga. Anda yakin?` });
    } else {
      setDeleteModal({ isOpen: true, type: 'customer', id, title: 'Hapus Customer', desc: 'Yakin ingin menghapus customer ini?' });
    }
  };

  const executeDelete = () => {
    if (!deleteModal.id) return;
    if (deleteModal.type === 'customer') {
      const relatedPics = pics.filter(p => p.customer_id === deleteModal.id);
      relatedPics.forEach(pic => deletePic.mutate(pic.id));
      deleteCustomer.mutate(deleteModal.id, {
        onSuccess: () => {
          setDeleteModal(prev => ({ ...prev, isOpen: false }));
          toast.success('Customer berhasil dihapus');
        },
        onError: () => toast.error('Gagal menghapus customer'),
      });
    } else if (deleteModal.type === 'pic') {
      deletePic.mutate(deleteModal.id, {
        onSuccess: () => {
          setDeleteModal(prev => ({ ...prev, isOpen: false }));
          toast.success('PIC berhasil dihapus');
        },
        onError: () => toast.error('Gagal menghapus PIC'),
      });
    }
  };

  // --- PIC Actions ---
  const openCreatePic = () => {
    picForm.reset(loadPicDraft() ?? {});
    setEditingPicId(null);
    setIsEditingPic(false);
    setIsPicModalOpen(true);
  };

  const openEditPic = (pic: PIC) => {
    picForm.reset(pic);
    setEditingPicId(pic.id);
    setIsEditingPic(true);
    setIsPicModalOpen(true);
  };

  const onPicSubmit = (data: PIC) => {
    // Denormalisasi: simpan nama perusahaan langsung agar tidak bergantung lookup
    const selectedCustomer = customers.find(c => c.id === data.customer_id);
    let payload: PIC = {
      ...data,
      customer_name: selectedCustomer?.company_name || data.customer_id,
    };
    if (!editingPicId) {
      payload = {
        ...payload,
        id: generateId('PIC'),
      };
    }
    
    savePic.mutate(payload, {
      onSuccess: () => {
        setIsPicModalOpen(false);
        if (!editingPicId) clearPicDraft();
        toast.success(isEditingPic ? 'PIC berhasil diperbarui' : 'PIC berhasil ditambahkan');
      },
      onError: () => toast.error('Gagal menyimpan PIC'),
    });
  };

  const handleDeletePic = (id: string) => {
    setDeleteModal({ isOpen: true, type: 'pic', id, title: 'Hapus PIC', desc: 'Yakin ingin menghapus PIC ini?' });
  };

  const handleToggleCustomerStatus = (customer: Customer) => {
    const currentStatus = customer.status || 'Active';
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
    saveCustomer.mutate(
      { ...customer, status: newStatus, updated_date: new Date().toISOString().split('T')[0] },
      {
        onSuccess: () => toast.success(`Status customer diubah ke ${newStatus}`),
        onError: () => toast.error('Gagal mengubah status'),
      }
    );
  };

  const handleTogglePicStatus = (pic: PIC) => {
    const currentStatus = pic.status || 'Active';
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
    savePic.mutate({ ...pic, status: newStatus } as PIC);
  };

  const handleExportCsv = () => {
    const today = new Date().toISOString().split('T')[0];
    const statusLabel = (s?: string) => ((s || 'Active') === 'Active' ? 'Aktif' : 'Tidak Aktif');

    if (activeTab === 'customers') {
      const headers = ['Kode', 'Perusahaan', 'Email', 'NPWP', 'Alamat Kantor', 'Alamat Gudang', 'Status'];
      const rows = filteredCustomers.map(c => [
        c.code, c.company_name, c.email, c.npwp, c.office_address, c.warehouse_address, statusLabel(c.status),
      ]);
      downloadCsv(`customers-${today}.csv`, buildCsv(headers, rows));
    } else {
      const headers = ['Nama PIC', 'Perusahaan', 'Jabatan', 'No HP', 'Status'];
      const rows = filteredPics.map(p => {
        const company = p.customer_name
          || customers.find(c => c.id === p.customer_id)?.company_name
          || p.customer_id
          || '';
        return [p.name, company, p.position, p.phone, statusLabel(p.status)];
      });
      downloadCsv(`pics-${today}.csv`, buildCsv(headers, rows));
    }
    toast.success('Data berhasil diekspor ke CSV.');
  };

  // --- Margin settings actions ---
  const marginChangedCustomers = useMemo(() => customers.filter(c => {
    if (marginEdits[c.id] === undefined) return false;
    const current = c.margin !== undefined && c.margin !== null ? String(c.margin) : '';
    return String(marginEdits[c.id]).trim() !== current;
  }), [customers, marginEdits]);

  const hasMarginChanges = marginChangedCustomers.length > 0;

  const handleSaveMargins = async () => {
    if (!hasMarginChanges) {
      toast.error('Tidak ada perubahan margin untuk disimpan.');
      return;
    }
    setIsSavingMargins(true);
    try {
      for (const c of marginChangedCustomers) {
        const raw = String(marginEdits[c.id] ?? '').trim();
        const num = raw === '' ? 0 : Number(raw);
        await saveCustomer.mutateAsync({
          ...c,
          margin: Number.isNaN(num) ? 0 : num,
          updated_date: new Date().toISOString().split('T')[0],
        });
      }
      setMarginEdits({});
      clearMarginDraft();
      toast.success('Margin customer berhasil disimpan.');
    } catch {
      toast.error('Gagal menyimpan margin customer.');
    } finally {
      setIsSavingMargins(false);
    }
  };

  const customerColumns = [
    { key: 'code', label: 'Kode', width: 'w-24' },
    { key: 'company_name', label: 'Perusahaan' },
    { key: 'email', label: 'Email' },
    { key: 'npwp', label: 'NPWP', render: (v: unknown) => v ? <a href={String(v)} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">Lihat Dokumen</a> : '-' },
    { key: 'office_address', label: 'Alamat Kantor' },
    { key: 'warehouse_address', label: 'Alamat Gudang' },
    { key: 'status', label: 'Status', render: (v: unknown, row: any) => {
      const isActive = v === 'Active' || !v;
      return (
        <div className="flex items-center gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); handleToggleCustomerStatus(row); }}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none ${
              isActive ? 'bg-green-500' : 'bg-gray-300'
            }`}
            title={isActive ? 'Aktif – Klik untuk nonaktifkan' : 'Tidak aktif – Klik untuk aktifkan'}
          >
            <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              isActive ? 'translate-x-4' : 'translate-x-0.5'
            }`} />
          </button>
          <span className={`text-sm ${isActive ? 'text-green-600' : 'text-gray-500'}`}>
            {isActive ? 'Aktif' : 'Tidak Aktif'}
          </span>
        </div>
      );
    } },
    { key: 'actions', label: '', render: (_: unknown, row: Customer) => (
      <div className="flex items-center gap-2">
        <button onClick={(e) => { e.stopPropagation(); openEditCustomer(row); }}
          className="p-1.5 hover:bg-blue-50 rounded-lg text-gray-400 hover:text-blue-600 transition-colors">
          <Edit2 className="w-4 h-4" />
        </button>
        <button onClick={(e) => { e.stopPropagation(); handleDeleteCustomer(row.id); }}
          className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
          disabled={deleteCustomer.isPending}
        >
          {deleteCustomer.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        </button>
      </div>
    )},
  ];

  const picColumns = [
    { key: 'name', label: 'Nama PIC' },
    { key: 'customer_id', label: 'Perusahaan', render: (_v: unknown, row: PIC) => {
        // Utamakan customer_name yang sudah disimpan (denormalized)
        if (row.customer_name) return row.customer_name;
        // Fallback ke lookup by id
        const c = customers.find(x => String(x.id).trim() === String(_v).trim());
        return c ? c.company_name : String(_v || '-');
    }},
    { key: 'position', label: 'Jabatan' },
    { key: 'phone', label: 'No HP' },
    { key: 'status', label: 'Status', render: (v: unknown, row: any) => {
      const isActive = v === 'Active' || !v;
      return (
        <div className="flex items-center gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); handleTogglePicStatus(row); }}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none ${
              isActive ? 'bg-green-500' : 'bg-gray-300'
            }`}
            title={isActive ? 'Aktif – Klik untuk nonaktifkan' : 'Tidak aktif – Klik untuk aktifkan'}
          >
            <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              isActive ? 'translate-x-4' : 'translate-x-0.5'
            }`} />
          </button>
          <span className={`text-sm ${isActive ? 'text-green-600' : 'text-gray-500'}`}>
            {isActive ? 'Aktif' : 'Tidak Aktif'}
          </span>
        </div>
      );
    } },
    { key: 'actions', label: '', render: (_: unknown, row: PIC) => (
      <div className="flex items-center gap-2">
        <button onClick={(e) => { e.stopPropagation(); openEditPic(row); }}
          className="p-1.5 hover:bg-blue-50 rounded-lg text-gray-400 hover:text-blue-600 transition-colors">
          <Edit2 className="w-4 h-4" />
        </button>
        <button onClick={(e) => { e.stopPropagation(); handleDeletePic(row.id); }}
          className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
          disabled={deletePic.isPending}
        >
          {deletePic.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        </button>
      </div>
    )},
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers & PICs"
        subtitle={`${customers.length} customer, ${pics.length} PIC terdaftar`}
        action={
          activeTab === 'margin' ? undefined : (
            <>
              <Button variant="secondary" onClick={handleExportCsv}>
                <Download className="w-4 h-4" /> Ekspor CSV
              </Button>
              <Button requiresConnection onClick={activeTab === 'customers' ? openCreateCustomer : openCreatePic}>
                <Plus className="w-4 h-4" /> Tambah {activeTab === 'customers' ? 'Customer' : 'PIC'}
              </Button>
            </>
          )
        }
      />

      {/* Tabs & Toolbar */}
      <div className="flex flex-col gap-4">
        <div className="flex bg-white rounded-lg p-1 border border-gray-200 shadow-sm overflow-x-auto w-full sm:w-fit">
          <button
            onClick={() => { setActiveTab('customers'); setCurrentPage(1); }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'customers' ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
            }`}
          >
            <Building2 className="w-4 h-4" /> Customers
          </button>
          <button
            onClick={() => { setActiveTab('pics'); setCurrentPage(1); }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'pics' ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
            }`}
          >
            <Users className="w-4 h-4" /> PICs
          </button>
          <button
            onClick={() => { setActiveTab('margin'); setCurrentPage(1); }}
            className={`flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'margin' ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
            }`}
          >
            <Percent className="w-4 h-4" /> Pengaturan Margin
          </button>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          {activeTab !== 'margin' && (
            <TableToolbar
              search={search}
              onSearchChange={v => { setSearch(v); setCurrentPage(1); }}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={v => { setRowsPerPage(v); setCurrentPage(1); }}
              totalRows={activeTab === 'customers' ? filteredCustomers.length : filteredPics.length}
              searchPlaceholder={`Cari ${activeTab === 'customers' ? 'customer' : 'PIC'}...`}
            />
          )}

          {/* Data Table */}
          {activeTab === 'customers' ? (
            isLoadingCustomers ? (
              online ? (
                <div className="flex justify-center p-12 text-gray-400"><Loader2 className="w-8 h-8 animate-spin" /></div>
              ) : (
                <OfflineState onRetry={refetchCustomers} />
              )
            ) : isErrorCustomers ? (
              <div className="text-red-500 text-center p-4">Gagal memuat data customer.</div>
            ) : (
              <>
                <DataTable columns={customerColumns as any} data={paginatedCustomers as any} emptyMessage="Tidak ada customer ditemukan." />
              </>
            )
          ) : activeTab === 'pics' ? (
            isLoadingPics ? (
              online ? (
                <div className="flex justify-center p-12 text-gray-400"><Loader2 className="w-8 h-8 animate-spin" /></div>
              ) : (
                <OfflineState onRetry={refetchPics} />
              )
            ) : isErrorPics ? (
              <div className="text-red-500 text-center p-4">Gagal memuat data PIC.</div>
            ) : (
              <>
                <DataTable columns={picColumns as any} data={paginatedPics as any} emptyMessage="Tidak ada PIC ditemukan." />
              </>
            )
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-gray-100">
                <p className="text-sm text-gray-500">Atur margin (%) tiap customer. Nilai ini dipakai pada resume Detail Neraca.</p>
                <Button size="sm" requiresConnection onClick={handleSaveMargins} loading={isSavingMargins} disabled={!hasMarginChanges}>
                  <Save className="w-3.5 h-3.5" /> Simpan Margin
                </Button>
              </div>
              {(marginRestored || marginSavedAt !== null) && (
                <div className="px-4 sm:px-5 pt-3">
                  <DraftIndicator savedAt={marginSavedAt} restored={marginRestored} onClear={clearMarginDraft} />
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-100 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500">Customer</th>
                      <th className="px-4 py-2.5 text-right text-xs font-medium text-gray-500 w-48">Margin (%)</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-100">
                    {isLoadingCustomers ? (
                      <tr><td colSpan={2} className="px-4 py-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400 inline" /></td></tr>
                    ) : isErrorCustomers ? (
                      <tr><td colSpan={2} className="px-4 py-10 text-center text-red-500">Gagal memuat data customer.</td></tr>
                    ) : customers.length === 0 ? (
                      <tr><td colSpan={2} className="px-4 py-10 text-center text-gray-500">Belum ada customer.</td></tr>
                    ) : (
                      customers.map(c => {
                        const val = marginEdits[c.id] !== undefined
                          ? marginEdits[c.id]
                          : (c.margin !== undefined && c.margin !== null ? String(c.margin) : '');
                        return (
                          <tr key={c.id} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5 text-gray-800">
                              <div className="font-medium">{c.company_name}</div>
                              <div className="text-xs text-gray-400">{c.code}</div>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={val}
                                onChange={e => {
                                  const raw = e.target.value.replace(/[^0-9.]/g, '');
                                  setMarginEdits(prev => ({ ...prev, [c.id]: raw }));
                                }}
                                placeholder="0"
                                className="w-28 text-right px-2 py-1 rounded border border-gray-200 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab !== 'margin' && totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 text-sm bg-white">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">←</button>
              <span className="text-gray-500">Hal {currentPage} / {totalPages}</span>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">→</button>
            </div>
          )}
        </div>
      </div>

      {/* Customer Modal Form */}
      <Modal isOpen={isCustomerModalOpen} onClose={() => setIsCustomerModalOpen(false)} title={isEditingCustomer ? 'Edit Customer' : 'Tambah Customer'} size="lg">
        <form onSubmit={customerForm.handleSubmit(onCustomerSubmit)} className="space-y-4">
          {!isEditingCustomer && <DraftIndicator savedAt={customerSavedAt} restored={customerRestored} onClear={clearCustomerDraft} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Kode Customer" required error={customerForm.formState.errors.code?.message}>
              <Input {...customerForm.register('code', { required: 'Wajib diisi' })} placeholder="CUS-..." error={!!customerForm.formState.errors.code} />
            </FormField>
            <FormField label="Nama Customer" required error={customerForm.formState.errors.company_name?.message}>
              <Input {...customerForm.register('company_name', { required: 'Wajib diisi' })} placeholder="PT ..." error={!!customerForm.formState.errors.company_name} />
            </FormField>
            <FormField label="Email" error={customerForm.formState.errors.email?.message}>
              <Input {...customerForm.register('email')} placeholder="email@perusahaan.co.id" type="email" error={!!customerForm.formState.errors.email} />
            </FormField>
            <FormField label="NPWP" error={customerForm.formState.errors.npwp?.message}>
              <div className="space-y-2">
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setSelectedNpwpFile(file);
                      customerForm.setValue('npwp', file.name); // Set visual value to bypass required if needed
                    }
                  }}
                  className={`w-full px-3 py-1.5 rounded-lg border text-sm file:mr-4 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 ${customerForm.formState.errors.npwp ? 'border-red-300' : 'border-gray-200'}`}
                />
                {!selectedNpwpFile && isEditingCustomer && customerForm.getValues('npwp') && (
                  <p className="text-xs text-gray-500">
                    File saat ini: <a href={customerForm.getValues('npwp')} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">Lihat Dokumen</a>
                  </p>
                )}
              </div>
            </FormField>
          </div>
          <FormField label="Alamat Kantor" error={customerForm.formState.errors.office_address?.message}>
            <textarea
              {...customerForm.register('office_address')}
              rows={2}
              placeholder="Alamat lengkap kantor..."
              className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 resize-none ${customerForm.formState.errors.office_address ? 'border-red-300 focus:ring-red-200' : 'border-gray-200 focus:ring-blue-100'}`}
            />
          </FormField>
          <FormField label="Alamat Gudang" error={customerForm.formState.errors.warehouse_address?.message}>
            <textarea
              {...customerForm.register('warehouse_address')}
              rows={2}
              placeholder="Alamat lengkap gudang pengiriman..."
              className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 resize-none ${customerForm.formState.errors.warehouse_address ? 'border-red-300 focus:ring-red-200' : 'border-gray-200 focus:ring-blue-100'}`}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsCustomerModalOpen(false)} disabled={saveCustomer.isPending || uploadFile.isPending}>Batal</Button>
            <Button type="submit" requiresConnection loading={saveCustomer.isPending || uploadFile.isPending}>
              {isEditingCustomer ? 'Simpan Perubahan' : 'Tambah Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* PIC Modal Form */}
      <Modal isOpen={isPicModalOpen} onClose={() => setIsPicModalOpen(false)} title={isEditingPic ? 'Edit PIC' : 'Tambah PIC'} size="lg">
        <form onSubmit={picForm.handleSubmit(onPicSubmit)} className="space-y-4">
          {!isEditingPic && <DraftIndicator savedAt={picSavedAt} restored={picRestored} onClear={clearPicDraft} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama PIC" required error={picForm.formState.errors.name?.message}>
              <Input {...picForm.register('name', { required: 'Wajib diisi' })} placeholder="Nama lengkap PIC" error={!!picForm.formState.errors.name} />
            </FormField>
            <FormField label="Customer / Perusahaan" required error={picForm.formState.errors.customer_id?.message}>
              <SearchableSelect
                options={customers.map(c => ({ value: c.id, label: `${c.company_name} ${c.code ? `(${c.code})` : ''}` }))}
                value={picCustomerId || ''}
                onChange={(val) => {
                  picForm.setValue('customer_id', val, { shouldValidate: true });
                }}
                placeholder="Pilih Customer..."
                error={!!picForm.formState.errors.customer_id}
              />
            </FormField>
            <FormField label="Jabatan">
              <Input {...picForm.register('position')} placeholder="Contoh: Procurement Manager" />
            </FormField>
            <FormField label="No HP" error={picForm.formState.errors.phone?.message}>
              <Input {...picForm.register('phone')} placeholder="08xxxxxxxxxx" error={!!picForm.formState.errors.phone} />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsPicModalOpen(false)} disabled={savePic.isPending}>Batal</Button>
            <Button type="submit" requiresConnection loading={savePic.isPending}>
              {isEditingPic ? 'Simpan Perubahan' : 'Tambah PIC'}
            </Button>
          </div>
        </form>
      </Modal>

      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={executeDelete}
        title={deleteModal.title}
        description={deleteModal.desc}
        isLoading={deleteModal.type === 'customer' ? deleteCustomer.isPending : deletePic.isPending}
      />
    </div>
  );
}
