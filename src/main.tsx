import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, MutationCache } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { Capacitor } from '@capacitor/core'
import App from './App.tsx'
import { toast } from './store/toastStore'
import { NetworkError } from './services/api'
import { QUERY_CACHE_KEY, QUERY_CACHE_MAX_AGE_MS } from './lib/queryCache'
import './index.css'

// Simpan cache ke localStorage agar data terakhir tetap tampil setelah refresh saat offline.
const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: QUERY_CACHE_KEY,
  throttleTime: 1000,
})

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // Fallback KONEKSI saja: callback ini berjalan sebelum onError milik halaman,
    // jadi kalau tidak dibatasi bisa memunculkan dua toast untuk error yang sama.
    // Error logika/validasi (mis. "Nama wajib diisi") tetap ditangani halaman.
    onError: (error, _variables, _context, mutation) => {
      if (!(error instanceof NetworkError)) return;
      if (typeof mutation.options.onError === 'function') return;
      toast.error(error.message);
    },
  }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: true, // muat ulang data otomatis saat koneksi kembali
      staleTime: 1000 * 60 * 2, // 2 minutes
      gcTime: 1000 * 60 * 5, // 5 minutes (cacheTime in older versions, gcTime in v5)
      retry: 2, // batasi percobaan agar tidak membanjiri API Sheets
      retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 4000), // backoff 0.5s, 1s, 2s...
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: QUERY_CACHE_MAX_AGE_MS,
        buster: 'v1',
        dehydrateOptions: {
          // Hanya simpan query yang berhasil, agar cache offline berisi data valid.
          shouldDehydrateQuery: (query) =>
            query.state.status === 'success' && query.state.data !== undefined,
        },
      }}
    >
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </PersistQueryClientProvider>
  </React.StrictMode>,
)

// PWA: daftarkan service worker di web (bukan di aplikasi native Capacitor),
// agar app shell tersimpan dan aplikasi bisa dibuka tanpa jaringan.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[PWA] Gagal mendaftarkan service worker:', err)
    })
  })
}
