import { Component, type ErrorInfo, type ReactNode } from 'react';
import { fetchApi } from '@/services/api';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Menangkap error render di seluruh aplikasi agar tidak menghasilkan layar putih,
 * lalu melaporkannya (best-effort) ke backend untuk dicatat di sheet 'error_logs'.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    try {
      void fetchApi('logClientError', 'POST', {
        message: String(error?.message || error).slice(0, 500),
        stack: `${error?.stack || ''}\n${info?.componentStack || ''}`.slice(0, 1500),
        url: typeof window !== 'undefined' ? window.location.href : '',
      }).catch(() => {});
    } catch {
      // Pelaporan error tidak boleh memicu error baru.
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md w-full text-center space-y-3">
            <h1 className="text-lg font-semibold text-gray-900">Terjadi kesalahan pada aplikasi</h1>
            <p className="text-sm text-gray-500">
              Silakan muat ulang halaman. Jika masalah berlanjut, hubungi administrator.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
