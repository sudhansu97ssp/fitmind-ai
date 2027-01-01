import { create } from 'zustand';
import type { ThemeMode } from '../theme/theme';

const STORAGE_KEY = 'fitmind_theme_mode';

function getInitialMode(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'dark';
  }
}

interface ToastMessage {
  id: number;
  severity: 'success' | 'error' | 'warning' | 'info';
  message: string;
}

interface UiState {
  themeMode: ThemeMode;
  sidebarOpen: boolean;
  mobileNavOpen: boolean;
  voiceDialogOpen: boolean;
  toast: ToastMessage | null;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setVoiceDialogOpen: (open: boolean) => void;
  showToast: (message: string, severity?: ToastMessage['severity']) => void;
  clearToast: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  themeMode: getInitialMode(),
  sidebarOpen: true,
  mobileNavOpen: false,
  voiceDialogOpen: false,
  toast: null,
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.themeMode === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return { themeMode: next };
    }),
  setThemeMode: (mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
    set({ themeMode: mode });
  },
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  setVoiceDialogOpen: (open) => set({ voiceDialogOpen: open }),
  showToast: (message, severity = 'info') =>
    set({ toast: { id: Date.now(), severity, message } }),
  clearToast: () => set({ toast: null }),
}));
