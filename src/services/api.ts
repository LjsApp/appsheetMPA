import { ENV } from '../config/env';
import { useAuthStore } from '../store/authStore';

export async function fetchApi(action: string, method: string = 'GET', data?: any) {
  const token = useAuthStore.getState().token;
  let url = `${ENV.API_BASE_URL}?action=${action}`;
  if (token) url += `&token=${encodeURIComponent(token)}`;
  
  const options: RequestInit = {
    method,
    redirect: 'follow',
  };

  if (method === 'POST') {
    options.headers = {
      'Content-Type': 'text/plain;charset=utf-8', // GAS requires text/plain to avoid CORS preflight issues for simple POST
    };
    if (data) {
      options.body = JSON.stringify(data);
    }
  } else if (data && typeof data === 'object' && !Array.isArray(data)) {
    // GET: kirim sebagai query param (mis. limit/offset untuk paginasi)
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value === undefined || value === null || value === '') continue;
      url += `&${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`;
    }
  }

  try {
    const response = await fetch(url, options);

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
      // Sesi tidak valid/kedaluwarsa -> bersihkan auth agar user login ulang
      if (message.indexOf('Sesi tidak valid') !== -1) {
        useAuthStore.getState().logout();
      }
      throw new Error(message);
    }
    
    return result.data;
  } catch (error) {
    // Network errors (ERR_CONNECTION_CLOSED, Failed to fetch, etc.) - log concisely
    if (error instanceof TypeError) {
      console.warn(`[API] Network error (${action}): ${error.message}`);
    } else {
      console.error(`[API] Error (${action}):`, error instanceof Error ? error.message : error);
    }
    throw error;
  }
}
