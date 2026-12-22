import { useState, useEffect } from 'react';
import { Building2, Save, Upload, Loader2, X } from 'lucide-react';
import { PageHeader, Button, FormField } from '@/components/ui';
import { useCompany, useSaveCompany } from '@/hooks/useData';
import { useForm, Controller } from 'react-hook-form';
import { getDriveImageUrl, generateId } from '@/lib/utils';
import { toast } from '@/store/toastStore';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
interface CompanyForm {
  name: string;
  short_name: string;
  address: string;
  email: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
}

export default function CompanySettings() {
  const { data: company, isLoading, refetch } = useCompany();
  const saveCompany = useSaveCompany();

  const online = useOnlineStatus();

  const [logoOverride, setLogoOverride] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  // id fallback dibuat sekali saat mount (bukan saat render berulang)
  const [fallbackCompanyId] = useState(() => generateId('CMP'));

  // logoUrl diturunkan dari data perusahaan, kecuali user baru upload/hapus logo.
  const logoUrl = logoOverride ?? (company?.logo_url || '');

  const { control, handleSubmit, reset } = useForm<CompanyForm>({
    defaultValues: {
      name: '',
      short_name: '',
      address: '',
      email: '',
      bank_name: '',
      bank_account_name: '',
      bank_account_number: ''
    }
  });

  useEffect(() => {
    if (company) {
      reset({
        name: company.name || '',
        short_name: company.short_name || '',
        address: company.address || '',
        email: company.email || '',
        bank_name: company.bank_name || '',
        bank_account_name: company.bank_account_name || '',
        bank_account_number: company.bank_account_number || ''
      });
    }
  }, [company, reset]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const img = new Image();
        img.src = reader.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_SIZE = 300;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_SIZE) {
              height *= MAX_SIZE / width;
              width = MAX_SIZE;
            }
          } else {
            if (height > MAX_SIZE) {
              width *= MAX_SIZE / height;
              height = MAX_SIZE;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          
          // Convert to WebP for better compression
          const compressedBase64 = canvas.toDataURL('image/webp', 0.8);
          setLogoOverride(compressedBase64);
          setIsUploading(false);
        };
        img.onerror = () => {
          toast.error('Gagal memproses gambar');
          setIsUploading(false);
        }
      };
    } catch (error) {
      console.error('Error uploading logo:', error);
      toast.error('Gagal memproses logo');
      setIsUploading(false);
    }
  };

  const onSubmit = async (data: CompanyForm) => {
    try {
      await saveCompany.mutateAsync({
        id: company?.id || fallbackCompanyId,
        ...data,
        logo_url: logoUrl,
        updated_date: new Date().toISOString()
      });
      toast.success('Pengaturan perusahaan berhasil disimpan!');
    } catch {
      toast.error('Gagal menyimpan pengaturan perusahaan');
    }
  };

  if (isLoading) {
    return online
      ? <div className="flex h-[50vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>
      : <div className="flex h-[50vh] items-center justify-center"><OfflineState onRetry={refetch} /></div>;
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Pengaturan Perusahaan"
        subtitle="Kelola profil perusahaan, logo, dan informasi kontak untuk dokumen quotation."
      />

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-6 space-y-8">
          
          {/* Logo Section */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Logo Perusahaan</h3>
            <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-6">
              <div className="w-32 h-32 rounded-xl border-2 border-dashed border-gray-300 flex items-center justify-center bg-gray-50 overflow-hidden shrink-0 relative">
                {logoUrl ? (
                  <>
                    <img src={getDriveImageUrl(logoUrl)} alt="Company Logo" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                    <button 
                      type="button" 
                      onClick={() => setLogoOverride('')}
                      className="absolute top-1 right-1 bg-white/80 p-1 rounded-full text-red-600 hover:bg-red-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <Building2 className="w-8 h-8 text-gray-400" />
                )}
              </div>
              <div className="flex-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 font-medium cursor-pointer transition-colors">
                  {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {isUploading ? 'Mengupload...' : 'Upload Logo Baru'}
                  <input type="file" className="hidden" accept="image/*" onChange={handleFileUpload} disabled={isUploading} />
                </label>
                <p className="text-sm text-gray-500 mt-2">
                  Format yang didukung: PNG, JPG, JPEG.<br/>
                  Logo ini akan ditampilkan di pojok kiri atas dokumen Quotation.
                </p>
              </div>
            </div>
          </div>

          <hr className="border-gray-100" />

          {/* Profile Section */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Profil Perusahaan</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormField label="Nama Lengkap Perusahaan" required>
                <Controller
                  name="name"
                  control={control}
                  rules={{ required: true }}
                  render={({ field }) => <input {...field} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="PT. SourceQuo Indonesia" />}
                />
              </FormField>

              <FormField label="Singkatan Perusahaan" required>
                <Controller
                  name="short_name"
                  control={control}
                  rules={{ required: true }}
                  render={({ field }) => <input {...field} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="SQ" />}
                />
              </FormField>

              <div className="md:col-span-2">
                <FormField label="Alamat Kantor" required>
                  <Controller
                    name="address"
                    control={control}
                    rules={{ required: true }}
                    render={({ field }) => <textarea {...field} rows={3} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="Jl. Jend. Sudirman No. 10..." />}
                  />
                </FormField>
              </div>
            </div>
          </div>

          <hr className="border-gray-100" />

          {/* Contact Section */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Kontak Perusahaan</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormField label="Email" required>
                <Controller
                  name="email"
                  control={control}
                  rules={{ required: true }}
                  render={({ field }) => <input {...field} type="email" className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="info@sourcequo.co.id" />}
                />
              </FormField>
            </div>
          </div>

          <hr className="border-gray-100" />

          {/* Bank Section */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Informasi Rekening Bank</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormField label="Nama Bank">
                <Controller
                  name="bank_name"
                  control={control}
                  render={({ field }) => <input {...field} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="BNI, BCA, Mandiri..." />}
                />
              </FormField>

              <FormField label="Nomor Rekening">
                <Controller
                  name="bank_account_number"
                  control={control}
                  render={({ field }) => <input {...field} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="0804302077" />}
                />
              </FormField>

              <FormField label="Atas Nama Rekening">
                <Controller
                  name="bank_account_name"
                  control={control}
                  render={({ field }) => <input {...field} className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="PT. Nama Perusahaan" />}
                />
              </FormField>
            </div>
          </div>

        </div>

        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end">
          <Button type="submit" loading={saveCompany.isPending} requiresConnection>
            <Save className="w-4 h-4" />
            Simpan Pengaturan
          </Button>
        </div>
      </form>
    </div>
  );
}
