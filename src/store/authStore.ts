import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ENV } from '@/config/env';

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
  isAuthenticated: boolean;
  apiBaseUrl?: string;
  login: (user: User) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      apiBaseUrl: ENV.API_BASE_URL,
      login: (user) => set({ user, isAuthenticated: true, apiBaseUrl: ENV.API_BASE_URL }),
      logout: () => set({ user: null, isAuthenticated: false, apiBaseUrl: undefined }),
    }),
    {
      name: 'auth-storage',
    }
  )
);
