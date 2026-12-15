import { useRef, useState } from 'react';
import { Camera, Upload, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { capturePhotoFromCamera, isNativeMobile } from '@/lib/mobile';
import { toast } from '@/store/toastStore';

interface CameraUploadControlsProps {
  onFileSelect: (file: File) => void;
  onClear?: () => void;
  accept?: string;
  fileName?: string | null;
  existingLabel?: string;
  isUploading?: boolean;
  compact?: boolean;
}

export default function CameraUploadControls({
  onFileSelect,
  onClear,
  accept = 'image/*,.pdf',
  fileName,
  existingLabel,
  isUploading = false,
  compact = false,
}: CameraUploadControlsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [capturing, setCapturing] = useState(false);

  const handleCameraClick = async () => {
    if (isNativeMobile()) {
      setCapturing(true);
      try {
        const file = await capturePhotoFromCamera();
        if (file) onFileSelect(file);
      } catch {
        toast.error('Gagal membuka kamera. Pastikan izin kamera aktif.');
      } finally {
        setCapturing(false);
      }
      return;
    }
    cameraInputRef.current?.click();
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileSelect(f);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileSelect(f);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size={compact ? 'sm' : 'md'}
          onClick={handleCameraClick}
          disabled={capturing || isUploading}
          className="gap-1.5"
        >
          {capturing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
          <span>Kamera</span>
        </Button>

        <Button
          type="button"
          variant="secondary"
          size={compact ? 'sm' : 'md'}
          onClick={() => fileInputRef.current?.click()}
          disabled={capturing || isUploading}
          className="gap-1.5"
        >
          <Upload className="w-4 h-4" />
          <span>Pilih File</span>
        </Button>
      </div>

      {(fileName || existingLabel) && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-600">
          <span className="truncate">
            {isUploading ? 'Mengupload...' : fileName || existingLabel}
          </span>
          {isUploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
          ) : (
            onClear && fileName && (
              <button
                type="button"
                onClick={onClear}
                className="text-gray-400 hover:text-red-500 shrink-0"
                aria-label="Hapus file"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
