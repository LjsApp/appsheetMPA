import { ENV } from '../config/env';
import { useAuthStore } from '../store/authStore';

// Batas waktu tiap permintaan ke GAS agar UI tidak "menggantung" saat sinyal lemah.
const DEFAULT_TIMEOUT_MS = 30000;
// GET bersifat aman diulang; POST tidak (beberapa aksi berefek samping, mis. penomoran otomatis).
const MAX_GET_RETRIES = 2;
// POST yang membawa `id` bersifat idempoten (dijaga di server), sehingga aman dicoba ulang.
// Bila koneksi putus sesaat, tunggu koneksi kembali maksimal selama ini sebelum mencoba lagi
// (dibuat singkat agar UI tidak "menggantung" terlalu lama).
const POST_RETRY_WAIT_MS = 10000;
// Pesan seragam saat perangkat benar-benar offline (dipakai untuk gagal-cepat).
const OFFLINE_MESSAGE = 'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.';

/** Error koneksi (putus / tidak stabil / timeout), dibedakan dari error dari server. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Menunggu hingga perangkat kembali online, atau sampai timeout tercapai. */
function waitForOnline(timeoutMs: number): Promise<boolean> {
  if (typeof navigator === 'undefined' || navigator.onLine) return Promise.resolve(true);
  return new Promise((resolve) => {
    const finish = (result: boolean) => {
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      resolve(result);
    };
    const onOnline = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    window.addEventListener('online', onOnline);
  });
}

async function requestOnce(url: string, options: RequestInit, action: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });

    if (!response.ok) {
      throw new Error(`Server error: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    let result: any;
    try {
      result = JSON.parse(text);
    } catch {
      throw new Error(`Invalid response from server (action: ${action})`);
    }

    if (result.status === 'error') {
      const message = result.message || 'Unknown server error';
      // Sesi tidak valid/kedaluwarsa/direvokasi -> bersihkan auth agar user login ulang
      if (message.indexOf('Sesi tidak valid') !== -1 || message.indexOf('diakhiri di perangkat lain') !== -1) {
        useAuthStore.getState().logout();
      }
      throw new Error(message);
    }

    return result.data;
  } catch (error) {
    // Batalkan permintaan karena lampau batas waktu.
    if (error instanceof Error && error.name === 'AbortError') {
      throw new NetworkError('Koneksi ke server timeout. Periksa jaringan Anda lalu coba lagi.');
    }
    // TypeError = gagal terhubung (ERR_CONNECTION_CLOSED, Failed to fetch, dst).
    if (error instanceof TypeError) {
      throw new NetworkError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchApi(action: string, method: string = 'GET', data?: any) {
  const isPost = method === 'POST';
  const isPlainObject = !!data && typeof data === 'object' && !Array.isArray(data);
  const token = useAuthStore.getState().token;

  // Gagal-cepat: bila perangkat terdeteksi offline, jangan biarkan UI berputar
  // menunggu timeout. Perubahan tulis tidak dikirim dan user diberi tahu.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineError = new NetworkError(OFFLINE_MESSAGE);
    console.warn(`[API] ${offlineError.message} (${action})`);
    throw offlineError;
  }

  let url = `${ENV.API_BASE_URL}?action=${action}`;
  // Token hanya boleh berada di URL untuk GET (GAS tidak menerima body pada GET).
  // Untuk POST, token dikirim di body agar tidak tercatat di log server/proxy.
  if (!isPost && token) url += `&token=${encodeURIComponent(token)}`;

  const options: RequestInit = {
    method,
    redirect: 'follow',
  };

  if (isPost) {
    options.headers = {
      'Content-Type': 'text/plain;charset=utf-8', // GAS requires text/plain to avoid CORS preflight issues for simple POST
    };
    const payload: Record<string, unknown> = isPlainObject ? { ...(data as Record<string, unknown>) } : {};
    if (token) payload.token = token;
    options.body = JSON.stringify(payload);
  } else if (data && typeof data === 'object' && !Array.isArray(data)) {
    // GET: kirim sebagai query param (mis. limit/offset untuk paginasi)
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value === undefined || value === null || value === '') continue;
      url += `&${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`;
    }
  }

  // POST yang membawa `id` = operasi simpan idempoten, jadi aman dicoba ulang saat koneksi putus.
  const idempotentPost =
    method === 'POST' &&
    !!data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    typeof (data as Record<string, unknown>).id === 'string' &&
    (data as Record<string, unknown>).id !== '';

  const maxAttempts = method === 'GET' ? MAX_GET_RETRIES + 1 : idempotentPost ? 2 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await requestOnce(url, options, action);
    } catch (error) {
      lastError = error;
      // Hanya ulangi bila murni gangguan koneksi dan masih ada jatah percobaan.
      const retryable = error instanceof NetworkError && attempt < maxAttempts - 1;
      if (!retryable) break;
      if (method === 'POST') {
        // Sedang menyimpan dokumen: tahan dulu sampai koneksi kembali, lalu coba lagi.
        await waitForOnline(POST_RETRY_WAIT_MS);
      } else {
        await sleep(500 * Math.pow(2, attempt)); // backoff: 0.5s, 1s, ...
      }
    }
  }

  const err = lastError instanceof Error ? lastError : new Error('Unknown error');
  if (err instanceof NetworkError) {
    console.warn(`[API] ${err.message} (${action})`);
  } else {
    console.error(`[API] Error (${action}):`, err.message);
  }
  throw err;
}
