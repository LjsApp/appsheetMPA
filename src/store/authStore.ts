import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ENV } from '@/config/env';
import { clearAllFormDrafts } from '@/hooks/useFormDraft';
import { clearPersistedQueryCache } from '@/lib/queryCache';

export interface User {
  id: string;
  name: string;
  email: string;
  role_id: string;
  role_name?: string;
  position?: string;
  phone?: string;
  status: string;
  is_super_admin?: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  apiBaseUrl?: string;
  login: (user: User, token: string) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      apiBaseUrl: ENV.API_BASE_URL,
      login: (user, token) => set({ user, token, isAuthenticated: true, apiBaseUrl: ENV.API_BASE_URL }),
      logout: () => {
        // Buang draft form & cache data agar tidak tertinggal di perangkat.
        clearAllFormDrafts();
        clearPersistedQueryCache();
        set({ user: null, token: null, isAuthenticated: false, apiBaseUrl: undefined });
      },
    }),
    {
      name: 'auth-storage',
    }
  )
);
