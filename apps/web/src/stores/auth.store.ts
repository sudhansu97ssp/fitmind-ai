import { create } from 'zustand';
import type { AuthUserDto } from '@fitmind/shared';

interface AuthState {
  accessToken: string | null;
  user: AuthUserDto | null;
  initialized: boolean;
  setSession: (accessToken: string, user: AuthUserDto) => void;
  setUser: (user: AuthUserDto) => void;
  clearSession: () => void;
  markInitialized: () => void;
}

// Access token lives strictly in memory (never localStorage)
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  initialized: false,
  setSession: (accessToken, user) => set({ accessToken, user, initialized: true }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ accessToken: null, user: null, initialized: true }),
  markInitialized: () => set({ initialized: true }),
}));
