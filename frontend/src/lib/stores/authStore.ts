import { create } from 'zustand';
import type { UserRole, AuthState, Family } from '../types';
import { apiFetch } from '../api/client';
import { getSSE } from '../api/sse';

const ROLE_KEY = import.meta.env.MODE === 'original' ? 'galo_original_preview_role' : 'star_routine_role';

interface GoogleUser {
  userId: string;
  email: string;
  name: string;
  picture: string;
  familyId: string | null;
  parentUnlocked?: boolean;
  parentExpiresAt?: string | null;
  recentSignIn?: boolean;
}

interface AuthStore extends AuthState {
  family: Family | null;
  googleUser: GoogleUser | null;
  needsOnboarding: boolean;
  parentExpiresAt: string | null;
  logout: () => Promise<void>;
  setRole: (role: UserRole) => Promise<void>;
  checkChildPin: (pin: string) => Promise<boolean>;
  initAuth: () => () => void;
  createFamily: (parentName: string, childName: string, childPin: string, parentPin: string, timeZone: string) => Promise<void>;
  unlockParent: (pin: string, configure?: boolean) => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  uid: null,
  email: null,
  familyId: null,
  role: null,
  childName: null,
  parentName: null,
  isLoading: true,
  isAuthenticated: false,
  family: null,
  googleUser: null,
  needsOnboarding: false,
  parentExpiresAt: null,

  logout: async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/';
  },

  setRole: async (role: UserRole) => {
    if (role !== 'parent' && get().role === 'parent') {
      await apiFetch('/v1/parent/lock', { method: 'POST' });
      set({ parentExpiresAt: null });
    }
    if (role) {
      localStorage.setItem(ROLE_KEY, role);
    } else {
      localStorage.removeItem(ROLE_KEY);
    }
    set({ role });
  },

  checkChildPin: async (pin: string) => {
    try {
      const { valid } = await apiFetch<{ valid: boolean }>('/auth/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      return valid;
    } catch {
      return false;
    }
  },

  unlockParent: async (pin, configure = false) => {
    const { expiresAt } = await apiFetch<{ expiresAt: string }>(
      configure ? '/v1/parent/setup-pin' : '/v1/parent/unlock',
      { method: 'POST', body: JSON.stringify({ pin }) },
    );
    const family = get().family;
    if (configure && family) set({ family: { ...family, parentPinConfigured: true } });
    set({ parentExpiresAt: expiresAt });
    await get().setRole('parent');
  },

  createFamily: async (parentName, childName, childPin, parentPin, timeZone) => {
    const { parentExpiresAt, ...family } = await apiFetch<Family & { parentExpiresAt: string }>('/family', {
      method: 'POST',
      body: JSON.stringify({ parentName, childName, childPin, parentPin, timeZone }),
    });
    const gUser = get().googleUser;
    set({
      family,
      familyId: family.id ?? null,
      googleUser: gUser ? { ...gUser, familyId: family.id ?? null } : null,
      parentName: family.parentName,
      childName: family.childName,
      parentExpiresAt,
      needsOnboarding: false,
      uid: gUser?.userId ?? 'local',
    });
    await get().setRole('parent');
  },

  initAuth: () => {
    const storedRole = localStorage.getItem(ROLE_KEY);
    const lock = () => {
      localStorage.removeItem(ROLE_KEY);
      set({ role: 'child', parentExpiresAt: null });
    };
    window.addEventListener('galo-parent-locked', lock);

    // Safety timeout — never stay stuck on loading screen
    const timeout = setTimeout(() => {
      const { isLoading } = useAuthStore.getState();
      if (isLoading) {
        console.warn('[auth] initAuth timed out, forcing isLoading=false');
        set({ isAuthenticated: false, isLoading: false });
      }
    }, 5000);

    // Check if logged in via Google
    apiFetch<GoogleUser>('/auth/me')
      .then(async (gUser) => {
        const role = gUser.parentUnlocked && storedRole === 'parent' ? 'parent' : 'child';
        set({ googleUser: gUser, email: gUser.email, uid: gUser.userId });

        if (!gUser.familyId) {
          set({ isAuthenticated: true, isLoading: false, needsOnboarding: true, role: 'parent' });
          return;
        }

        try {
          const family = await apiFetch<Family>('/family');
          set({
            isAuthenticated: true,
            isLoading: false,
            familyId: gUser.familyId,
            role,
            parentExpiresAt: role === 'parent' ? gUser.parentExpiresAt ?? null : null,
            childName: family?.childName ?? null,
            parentName: family?.parentName ?? null,
            family,
            needsOnboarding: false,
          });
        } catch {
          set({ isAuthenticated: true, isLoading: false, familyId: gUser.familyId, role });
        }

        // Only subscribe to SSE when authenticated
        const es = getSSE();
        const handler = (e: MessageEvent) => {
          try {
            const msg = JSON.parse(e.data);
            if (msg.type === 'invalidate' && msg.collection === 'family') {
              apiFetch<Family>('/family').then((family) => {
                useAuthStore.setState({ family });
              });
            }
          } catch { /* ignore */ }
        };
        es.addEventListener('message', handler);
        cleanup = () => es.removeEventListener('message', handler);
      })
      .catch(() => {
        // Not logged in — show login page
        set({ isAuthenticated: false, isLoading: false });
      })
      .finally(() => clearTimeout(timeout));

    let cleanup = () => {};
    return () => {
      cleanup();
      window.removeEventListener('galo-parent-locked', lock);
    };
  },
}));
