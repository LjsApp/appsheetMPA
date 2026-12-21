import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Capacitor } from '@capacitor/core'
import App from './App.tsx'
import './index.css'

const queryClient = new QueryClient({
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
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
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
