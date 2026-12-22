import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fetchApi } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { ENV } from '@/config/env';

type MockResponse = { ok: boolean; status: number; statusText: string; text: () => Promise<string> };

const jsonResponse = (body: unknown, ok = true, status = 200): MockResponse => ({
  ok,
  status,
  statusText: ok ? 'OK' : 'Server Error',
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

let fetchMock: ReturnType<typeof vi.fn>;

const calledUrl = () => fetchMock.mock.calls[0][0] as string;
const calledOptions = () => fetchMock.mock.calls[0][1] as RequestInit;

beforeEach(() => {
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchApi', () => {
  it('menyisipkan token ke URL saat pengguna terautentikasi', async () => {
    useAuthStore.setState({ token: 'tok123' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: [{ id: '1' }] }));

    const result = await fetchApi('getInquiries');

    expect(result).toEqual([{ id: '1' }]);
    expect(calledUrl()).toContain(`${ENV.API_BASE_URL}?action=getInquiries`);
    expect(calledUrl()).toContain('token=tok123');
    expect(calledOptions().method).toBe('GET');
  });

  it('tidak menyisipkan token bila belum login', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: [] }));

    await fetchApi('getInquiries');

    expect(calledUrl()).not.toContain('token=');
  });

  it('mengubah objek data GET menjadi query param dan melewati nilai kosong', async () => {
    useAuthStore.setState({ token: 'tok' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: [] }));

    await fetchApi('getPoIns', 'GET', {
      limit: 10,
      offset: 20,
      search: '',
      kosong: null,
      belum: undefined,
    });

    const url = calledUrl();
    expect(url).toContain('limit=10');
    expect(url).toContain('offset=20');
    expect(url).not.toContain('search=');
    expect(url).not.toContain('kosong=');
    expect(url).not.toContain('belum=');
  });

  it('mengirim POST sebagai body JSON dengan content-type text/plain', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: { token: 'x' } }));

    await fetchApi('login', 'POST', { email: 'a@x.com', password: 'rahasia' });

    const options = calledOptions();
    expect(options.method).toBe('POST');
    expect((options.headers as Record<string, string>)['Content-Type']).toContain('text/plain');
    expect(JSON.parse(options.body as string)).toEqual({ email: 'a@x.com', password: 'rahasia' });
  });

  it('mengirim token di body (bukan URL) untuk POST saat terautentikasi', async () => {
    useAuthStore.setState({ token: 'tok' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: {} }));

    await fetchApi('saveInquiry', 'POST', { id: 'i1', name: 'x' });

    // Token tidak boleh bocor di URL (log server/proxy) untuk permintaan tulis.
    expect(calledUrl()).toBe(`${ENV.API_BASE_URL}?action=saveInquiry`);
    expect(calledUrl()).not.toContain('token=');
    expect(JSON.parse(calledOptions().body as string)).toMatchObject({
      id: 'i1',
      name: 'x',
      token: 'tok',
    });
  });

  it('melempar NetworkError saat offline untuk permintaan GET', async () => {
    vi.stubGlobal('navigator', { onLine: false });

    await expect(fetchApi('getInquiries')).rejects.toThrow('Tidak ada koneksi');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('melempar error saat respons HTTP tidak OK', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse('boom', false, 500));

    await expect(fetchApi('getInquiries')).rejects.toThrow('Server error: 500 Server Error');
  });

  it('melempar error saat respons bukan JSON valid', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse('<html>error</html>'));

    await expect(fetchApi('getInquiries')).rejects.toThrow('Invalid response from server (action: getInquiries)');
  });

  it('melempar pesan error dari server', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'error', message: 'Email atau password salah' }));

    await expect(fetchApi('login', 'POST', {})).rejects.toThrow('Email atau password salah');
  });

  it('otomatis membersihkan sesi saat token tidak valid', async () => {
    useAuthStore.setState({
      token: 'tok',
      isAuthenticated: true,
      user: { id: 'u1', name: 'Andi', email: 'a@x.com', role_id: 'r1', status: 'Active' },
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'error', message: 'Sesi tidak valid atau kedaluwarsa' }));

    await expect(fetchApi('getInquiries')).rejects.toThrow('Sesi tidak valid');

    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
