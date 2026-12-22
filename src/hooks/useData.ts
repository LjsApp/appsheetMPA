import { useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchApi } from '../services/api';
export { fetchApi };
import type { Customer, Vendor, Product, Inquiry, PIC, PicVendor, Neraca, NeracaDetail, NeracaItem, VendorDiscount, NeracaQuotation, Company, PurchaseOrder, POIn, SuratJalan, Invoice, InternalLetter, AppUser, Role, BelanjaPemasukan, BelanjaPengeluaran, DocumentSettingRow, VerifiableDocType, AuditLog, Paginated } from '../types';
import { useAuthStore } from '../store/authStore';
import { parseDocumentSettings, isUserAnyVerifier, isUserVerifierFor } from '../lib/documentSettings';

// ==================== Document Settings ====================

export function useDocumentSettingsRows() {
  return useQuery<DocumentSettingRow[]>({
    queryKey: ['document_settings'],
    queryFn: () => fetchApi('getDocumentSettings'),
    staleTime: 5 * 60 * 1000,
  });
}

export function useDocumentSettings() {
  const query = useDocumentSettingsRows();
  const settings = useMemo(() => parseDocumentSettings(query.data), [query.data]);
  return {
    ...query,
    settings,
  };
}

export function useSaveDocumentSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<DocumentSettingRow>) => fetchApi('saveDocumentSettings', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['document_settings'] });
    },
  });
}

// ─── Row-level filter helper ───────────────────────────────────────────────────
// Returns a selector that keeps all rows for super-admin (or assigned verifiers),
// or only rows whose `created_by` matches the current user's name OR id.
function useOwnerSelector<T extends { created_by?: string }>(verifierDocType?: VerifiableDocType | 'any') {
  const user = useAuthStore(state => state.user);
  const { settings } = useDocumentSettings();
  const canViewAllAsVerifier =
    verifierDocType === 'any'
      ? isUserAnyVerifier(user?.id, settings)
      : verifierDocType
        ? isUserVerifierFor(user?.id, verifierDocType, settings)
        : false;

  return useCallback((data: T[]) => {
    if (!user) return [];
    if (user.is_super_admin || canViewAllAsVerifier) return data;
    return data.filter(row =>
      !row.created_by ||
      row.created_by === user.name ||
      row.created_by === user.id
    );
  }, [user, canViewAllAsVerifier]);
}

// ==================== Customers ====================

export function useCustomers() {
  return useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: () => fetchApi('getCustomers'),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useSaveCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Customer>) => fetchApi('saveCustomer', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });
}

export function useDeleteCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteCustomer', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });
}

// ==================== Vendors ====================

export function useVendors() {
  return useQuery<Vendor[]>({
    queryKey: ['vendors'],
    queryFn: () => fetchApi('getVendors'),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useSaveVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Vendor>) => fetchApi('saveVendor', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
  });
}

export function useDeleteVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteVendor', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
  });
}

// ==================== PIC Vendors ====================

export function usePicVendors() {
  return useQuery<PicVendor[]>({
    queryKey: ['pic_vendors'],
    queryFn: () => fetchApi('getPicVendors'),
    staleTime: 10 * 60 * 1000,
  });
}

export function useSavePicVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PicVendor>) => fetchApi('savePicVendor', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pic_vendors'] });
    },
  });
}

export function useDeletePicVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deletePicVendor', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pic_vendors'] });
    },
  });
}

// ==================== Products ====================

export function useProducts() {
  return useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: () => fetchApi('getProducts'),
    staleTime: 10 * 60 * 1000,
  });
}

export function useSaveProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Product>) => fetchApi('saveProduct', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteProduct', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

// ==================== Inquiries ====================

export function useInquiries() {
  const select = useOwnerSelector<Inquiry>();
  return useQuery<Inquiry[]>({
    queryKey: ['inquiries'],
    queryFn: () => fetchApi('getInquiries'),
    select,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSaveInquiry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Inquiry>) => fetchApi('saveInquiry', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inquiries'] });
    },
  });
}

export function useDeleteInquiry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteInquiry', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inquiries'] });
    },
  });
}

// ─── Paginasi server-side (untuk halaman list) ────────────────────────────────
// Query key memakai prefix entitas yang sama (mis. ['inquiries']) sehingga
// invalidasi dari mutation tetap menyegarkan hasil paginasi.
export interface ServerPageParams {
  limit: number;
  offset: number;
  search?: string;
}

export function useInquiriesPaged(params: ServerPageParams & { status?: string }) {
  return useQuery<Paginated<Inquiry>>({
    queryKey: ['inquiries', 'paged', params],
    queryFn: () => fetchApi('getInquiries', 'GET', {
      search: params.search,
      filter_status: params.status,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
}

// Hanya inquiry berstatus 'Jalan' dengan field ringan (untuk notifikasi deadline).
export function useInquiryDeadlines() {
  return useQuery<Pick<Inquiry, 'id' | 'request_title' | 'offer_deadline'>[]>({
    queryKey: ['inquiries', 'deadlines'],
    queryFn: () => fetchApi('getInquiries', 'GET', { filter_status: 'Jalan', fields: 'id,request_title,offer_deadline' }),
    staleTime: 2 * 60 * 1000,
  });
}

// ==================== Neraca ====================

export function useNeracas() {
  const select = useOwnerSelector<Neraca>();
  return useQuery<Neraca[]>({
    queryKey: ['neracas'],
    queryFn: () => fetchApi('getNeracas'),
    select,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSaveNeraca() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Neraca>) => fetchApi('saveNeraca', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['neracas'] });
    },
  });
}

export function useDuplicateNeraca() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceNeracaId: string) => fetchApi('duplicateNeraca', 'POST', { source_neraca_id: sourceNeracaId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['neracas'] });
    },
  });
}

export function useDeleteNeraca() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteNeraca', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['neracas'] });
    },
  });
}

// ==================== Neraca Detail ====================

export function useNeracaDetail(neracaId: string) {
  return useQuery<NeracaDetail | null>({
    queryKey: ['neraca_detail', neracaId],
    queryFn: () => fetchApi(`getNeracaDetail&neraca_id=${neracaId}`),
    enabled: !!neracaId,
    staleTime: 30 * 1000,
  });
}

export function useSaveNeracaDetail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<NeracaDetail>) => fetchApi('saveNeracaDetail', 'POST', data),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['neraca_detail', vars.neraca_id] });
    },
  });
}

export function useNeracaItems(neracaId: string) {
  return useQuery<NeracaItem[]>({
    queryKey: ['neraca_items', neracaId],
    queryFn: () => fetchApi(`getNeracaItems&neraca_id=${neracaId}`),
    enabled: !!neracaId,
    staleTime: 30 * 1000,
  });
}

/** Fetches ALL neraca_items across all neracas (for cross-neraca views like Products history) */
export function useAllNeracaItems() {
  return useQuery<NeracaItem[]>({
    queryKey: ['neraca_items_all'],
    queryFn: () => fetchApi('getNeracaItems'),
    staleTime: 2 * 60 * 1000,
  });
}

/** Fetches ALL neraca_details across all neracas */
export function useAllNeracaDetails() {
  return useQuery<import('../types').NeracaDetail[]>({
    queryKey: ['neraca_details_all'],
    queryFn: () => fetchApi('getNeracaDetail'),
    staleTime: 2 * 60 * 1000,
  });
}

export function useSaveNeracaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<NeracaItem>) => fetchApi('saveNeracaItem', 'POST', data),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['neraca_items', vars.neraca_id] });
    },
  });
}

export function useDeleteNeracaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: { id: string; neraca_id: string }) => fetchApi('deleteNeracaItem', 'POST', { id: item.id }),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['neraca_items', vars.neraca_id] });
    },
  });
}

export function useVendorDiscounts(neracaId: string) {
  return useQuery<VendorDiscount[]>({
    queryKey: ['vendor_discounts', neracaId],
    queryFn: () => fetchApi(`getVendorDiscounts&neraca_id=${neracaId}`),
    enabled: !!neracaId,
    staleTime: 30 * 1000,
  });
}

export function useSaveVendorDiscount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VendorDiscount>) => fetchApi('saveVendorDiscount', 'POST', data),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['vendor_discounts', vars.neraca_id] });
    },
  });
}

export function useDeleteVendorDiscount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: { id: string; neraca_id: string }) => fetchApi('deleteVendorDiscount', 'POST', { id: item.id }),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['vendor_discounts', vars.neraca_id] });
    },
  });
}

export function useInitNeracaSheets() {
  return useMutation({
    mutationFn: () => fetchApi('initNeracaSheets', 'POST', {}),
  });
}

// ==================== Neraca Quotations ====================

export function useNeracaQuotations(neracaId?: string) {
  const select = useOwnerSelector<NeracaQuotation>('any');
  return useQuery<NeracaQuotation[]>({
    queryKey: ['neraca_quotations', neracaId ?? 'all'],
    queryFn: () => neracaId
      ? fetchApi(`getNeracaQuotations&neraca_id=${neracaId}`)
      : fetchApi('getNeracaQuotations'),
    select,
    staleTime: 60 * 1000,
  });
}

export function useNeracaQuotationsPaged(params: ServerPageParams) {
  return useQuery<Paginated<NeracaQuotation>>({
    queryKey: ['neraca_quotations', 'paged', params],
    queryFn: () => fetchApi('getNeracaQuotations', 'GET', {
      search: params.search,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
}

export function useAllNeracaQuotations() {
  return useQuery<NeracaQuotation[]>({
    queryKey: ['neraca_quotations', 'all'],
    queryFn: () => fetchApi('getNeracaQuotations'),
    staleTime: 60 * 1000,
  });
}

export function useSaveNeracaQuotation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<NeracaQuotation>) => fetchApi('saveNeracaQuotation', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['neraca_quotations'] });
      queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
    },
  });
}

export function useDeleteNeracaQuotation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteNeracaQuotation', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['neraca_quotations'] });
      queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
    },
  });
}

export function useGetNextQuotationNumber() {
  return useMutation({
    mutationFn: () => fetchApi('getNextQuotationNumber', 'POST', {}),
  });
}

// ==================== PO Out ====================

export function usePurchaseOrders() {
  const select = useOwnerSelector<PurchaseOrder>('po_out');
  return useQuery<PurchaseOrder[]>({
    queryKey: ['purchase_orders'],
    queryFn: async () => {
      const data: PurchaseOrder[] = await fetchApi('getPurchaseOrders');
      return data.filter(po => po.status !== 'Deleted').map((po, idx) => ({
        ...po,
        id: po.id || `fallback-po-${po.po_number?.replace(/\//g, '-')}-${idx}`
      }));
    },
    select,
    staleTime: 60 * 1000,
  });
}

export function usePurchaseOrdersPaged(params: ServerPageParams) {
  return useQuery<Paginated<PurchaseOrder>>({
    queryKey: ['purchase_orders', 'paged', params],
    queryFn: () => fetchApi('getPurchaseOrders', 'GET', {
      search: params.search,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
}

export function useSavePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PurchaseOrder>) => fetchApi('savePurchaseOrder', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
    },
  });
}

export function useDeletePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deletePurchaseOrder', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
    },
  });
}

export function useGetNextPoNumber() {
  return useMutation({
    mutationFn: () => fetchApi('getNextPoNumber', 'POST', {}),
  });
}

// ==================== PICs ====================

export function usePics() {
  return useQuery<PIC[]>({
    queryKey: ['pics'],
    queryFn: () => fetchApi('getPics'),
    staleTime: 10 * 60 * 1000,
  });
}

export function useSavePic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PIC>) => fetchApi('savePic', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pics'] });
    },
  });
}

export function useDeletePic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deletePic', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pics'] });
    },
  });
}

// ==================== Common ====================

export function useUploadFile() {
  return useMutation({
    mutationFn: (data: { 
      filename: string; 
      mimeType: string; 
      base64: string;
      module?: string;
      entityName?: string;
      docReference?: string;
      replaceByName?: boolean;
      replaceFileId?: string;
    }) => 
      fetchApi('uploadFile', 'POST', data),
  });
}

export function useDeleteFilesFromDrive() {
  return useMutation({
    mutationFn: (urls: string[]) =>
      fetchApi('deleteFilesFromDrive', 'POST', { urls }),
  });
}

// ==================== Company ====================

export function useCompany() {
  return useQuery<Company | null>({
    queryKey: ['company'],
    queryFn: () => fetchApi('getCompany'),
    staleTime: 30 * 60 * 1000,
  });
}

export function useSaveCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Company>) => fetchApi('saveCompany', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['company'] });
    },
  });
}

// ==================== PO In ====================

export function usePoIns() {
  const select = useOwnerSelector<POIn>('any');
  return useQuery<POIn[]>({
    queryKey: ['po_ins'],
    queryFn: () => fetchApi('getPoIns'),
    select,
    staleTime: 60 * 1000,
  });
}

export function useSavePoIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<POIn>) => fetchApi('savePoIn', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['po_ins'] });
    },
  });
}

export function useDeletePoIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deletePoIn', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['po_ins'] });
    },
  });
}

export function usePoInsPaged(params: ServerPageParams) {
  return useQuery<Paginated<POIn>>({
    queryKey: ['po_ins', 'paged', params],
    queryFn: () => fetchApi('getPoIns', 'GET', {
      search: params.search,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
}

// Hanya field `quotation_id` dari seluruh PO In (untuk menandai quotation terpakai).
export function usePoInQuotationIds() {
  return useQuery<{ quotation_id?: string }[]>({
    queryKey: ['po_ins', 'quotation_ids'],
    queryFn: () => fetchApi('getPoIns', 'GET', { fields: 'quotation_id' }),
    staleTime: 60 * 1000,
  });
}

// ==================== SURAT JALAN ====================

export const useSuratJalanPaged = (params: ServerPageParams) => {
  return useQuery<Paginated<SuratJalan>>({
    queryKey: ['suratJalan', 'paged', params],
    queryFn: () => fetchApi('getSuratJalan', 'GET', {
      search: params.search,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
};

export const useSuratJalanPoInIds = () => {
  return useQuery<{ po_in_id?: string }[]>({
    queryKey: ['suratJalan', 'po_in_ids'],
    queryFn: () => fetchApi('getSuratJalan', 'GET', { fields: 'po_in_id' }),
    staleTime: 60 * 1000,
  });
};

export const useSuratJalan = () => {
  const select = useOwnerSelector<SuratJalan>();
  return useQuery<SuratJalan[]>({
    queryKey: ['suratJalan'],
    queryFn: () => fetchApi('getSuratJalan'),
    select,
    staleTime: 5 * 60 * 1000,
  });
};

export const useSaveSuratJalan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<SuratJalan>) => fetchApi('saveSuratJalan', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suratJalan'] });
    },
  });
};

export const useDeleteSuratJalan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteSuratJalan', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suratJalan'] });
    },
  });
};

// ==================== INVOICES ====================

export const useInvoices = () => {
  const select = useOwnerSelector<Invoice>('invoice');
  return useQuery<Invoice[]>({
    queryKey: ['invoices'],
    queryFn: () => fetchApi('getInvoices'),
    select,
    staleTime: 5 * 60 * 1000,
  });
};

export const useInvoicesPaged = (params: ServerPageParams & { paymentStatus?: string }) => {
  return useQuery<Paginated<Invoice>>({
    queryKey: ['invoices', 'paged', params],
    queryFn: () => fetchApi('getInvoices', 'GET', {
      search: params.search,
      filter_payment_status: params.paymentStatus,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
};

export const useInvoicePoInIds = () => {
  return useQuery<{ po_in_id?: string }[]>({
    queryKey: ['invoices', 'po_in_ids'],
    queryFn: () => fetchApi('getInvoices', 'GET', { fields: 'po_in_id' }),
    staleTime: 60 * 1000,
  });
};

export const useSaveInvoice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Invoice>) => fetchApi('saveInvoice', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
};

export const useDeleteInvoice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteInvoice', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
};

// ==================== INTERNAL LETTERS ====================

export function useInternalLetters() {
  const select = useOwnerSelector<InternalLetter>('internal_letter');
  return useQuery<InternalLetter[]>({
    queryKey: ['internal_letters'],
    queryFn: () => fetchApi('getInternalLetters'),
    select,
    staleTime: 60 * 1000,
  });
}

export function useInternalLettersPaged(params: ServerPageParams) {
  return useQuery<Paginated<InternalLetter>>({
    queryKey: ['internal_letters', 'paged', params],
    queryFn: () => fetchApi('getInternalLetters', 'GET', {
      search: params.search,
      limit: params.limit,
      offset: params.offset,
    }),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });
}

export function useSaveInternalLetter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<InternalLetter>) => fetchApi('saveInternalLetter', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['internal_letters'] });
    },
  });
}

export function useDeleteInternalLetter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteInternalLetter', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['internal_letters'] });
    },
  });
}

export function useGetNextInternalLetterNumber() {
  return useMutation({
    mutationFn: () => fetchApi('getNextInternalLetterNumber', 'POST', {}),
  });
}

// ==================== Users ====================

export function useUsers() {
  return useQuery<AppUser[]>({
    queryKey: ['users'],
    queryFn: () => fetchApi('getUsers', 'GET', {}),
  });
}

export function useSaveUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (user: Partial<AppUser>) => fetchApi('saveUser', 'POST', user),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteUser', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

// Keluarkan sesi perangkat lain milik user saat ini (perangkat ini tetap login).
export function useLogoutAllDevices() {
  const queryClient = useQueryClient();
  return useMutation<{ success: boolean; token: string }, Error, void>({
    mutationFn: () => fetchApi('logoutAllDevices', 'POST', {}),
    onSuccess: (res) => {
      // Simpan token baru LEBIH DULU agar perangkat ini tidak ikut ter-logout.
      // Jika invalidateQuery berjalan sebelum token baru tersimpan, refetch akan
      // memakai token lama yang sudah di-revoke server -> memicu auto-logout.
      if (res?.token) {
        const user = useAuthStore.getState().user;
        if (user) useAuthStore.getState().login(user, res.token);
      }
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

// Cabut semua sesi user lain (khusus admin) sehingga mereka harus login ulang.
export function useRevokeUserSessions() {
  const queryClient = useQueryClient();
  return useMutation<{ success: boolean }, Error, string>({
    mutationFn: (userId: string) => fetchApi('revokeUserSessions', 'POST', { user_id: userId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

// ==================== Roles ====================

export function useRoles() {
  return useQuery<Role[]>({
    queryKey: ['roles'],
    queryFn: () => fetchApi('getRoles', 'GET', {}),
  });
}

export function useSaveRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: Partial<Role>) => fetchApi('saveRole', 'POST', role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteRole', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });
}

// ==================== Audit Logs ====================

export function useAuditLogs(limit = 50, offset = 0) {
  return useQuery<Paginated<AuditLog>>({
    queryKey: ['audit_logs', limit, offset],
    queryFn: () => fetchApi('getAuditLogs', 'GET', { limit, offset }),
    placeholderData: (prev) => prev,
  });
}

// ==================== Notifications ====================

import type { AppNotification } from '@/types';

export function useNotifications() {
  return useQuery<AppNotification[]>({
    queryKey: ['notifications'],
    queryFn: () => fetchApi('getNotifications', 'GET', {}),
    refetchInterval: 30000, // Polling every 30s
    retry: 1, // Only retry once on failure (network issues)
    retryDelay: 3000,
    // Return empty array on error to avoid UI breakage
    placeholderData: [],
  });
}

export function useSaveNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<AppNotification>) => fetchApi('saveNotification', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

// ==================== BELANJA DAPUR ====================

export function useBelanjaDapurIn() {
  return useQuery<BelanjaPemasukan[]>({
    queryKey: ['belanja_dapur_in'],
    queryFn: () => fetchApi('getBelanjaDapurIn', 'GET', {}),
  });
}

export function useSaveBelanjaDapurIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<BelanjaPemasukan>) => fetchApi('saveBelanjaDapurIn', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_dapur_in'] });
    },
  });
}

export function useDeleteBelanjaDapurIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteBelanjaDapurIn', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_dapur_in'] });
    },
  });
}

export function useBelanjaDapurOut() {
  return useQuery<BelanjaPengeluaran[]>({
    queryKey: ['belanja_dapur_out'],
    queryFn: () => fetchApi('getBelanjaDapurOut', 'GET', {}),
  });
}

export function useSaveBelanjaDapurOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<BelanjaPengeluaran>) => fetchApi('saveBelanjaDapurOut', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_dapur_out'] });
    },
  });
}

export function useDeleteBelanjaDapurOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteBelanjaDapurOut', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_dapur_out'] });
    },
  });
}

// ==================== BELANJA PROYEK ====================

export function useBelanjaProyekIn() {
  return useQuery<BelanjaPemasukan[]>({
    queryKey: ['belanja_proyek_in'],
    queryFn: () => fetchApi('getBelanjaProyekIn', 'GET', {}),
  });
}

export function useSaveBelanjaProyekIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<BelanjaPemasukan>) => fetchApi('saveBelanjaProyekIn', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_proyek_in'] });
    },
  });
}

export function useDeleteBelanjaProyekIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteBelanjaProyekIn', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_proyek_in'] });
    },
  });
}

export function useBelanjaProyekOut() {
  return useQuery<BelanjaPengeluaran[]>({
    queryKey: ['belanja_proyek_out'],
    queryFn: () => fetchApi('getBelanjaProyekOut', 'GET', {}),
  });
}

export function useSaveBelanjaProyekOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<BelanjaPengeluaran>) => fetchApi('saveBelanjaProyekOut', 'POST', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_proyek_out'] });
    },
  });
}

export function useDeleteBelanjaProyekOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi('deleteBelanjaProyekOut', 'POST', { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belanja_proyek_out'] });
    },
  });
}
