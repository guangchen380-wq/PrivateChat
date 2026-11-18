import {
  type AdminLoginResponse,
  type AdminMfaSetupInfo,
  type AdminMfaSetupResponse,
  type AdminProfile,
  adminLoginRequestSchema,
  mfaCodeRequestSchema,
} from '@privatechat/shared';

type AdminLoginRequest = { username: string; password: string };
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiError, apiGet, apiPost } from '../lib/api.js';
import { clearPrefs } from '../lib/prefs.js';

interface AuthState {
  profile: AdminProfile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (body: AdminLoginRequest) => Promise<AdminLoginResponse>;
  verifyMfa: (code: string) => Promise<void>;
  beginMfaSetup: () => Promise<AdminMfaSetupInfo>;
  completeMfaSetup: (code: string) => Promise<AdminMfaSetupResponse>;
  reauth: (code: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await apiGet<AdminProfile>('/api/a/me');
      setProfile(me);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setProfile(null);
      else setProfile(null);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      await refresh();
      setLoading(false);
    })();
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      profile,
      loading,
      refresh,
      login: (body) => {
        adminLoginRequestSchema.parse(body);
        return apiPost<AdminLoginResponse>('/api/a/auth/login', body);
      },
      verifyMfa: async (code) => {
        mfaCodeRequestSchema.parse({ code });
        await apiPost('/api/a/auth/mfa', { code });
        await refresh();
      },
      beginMfaSetup: () => apiGet<AdminMfaSetupInfo>('/api/a/auth/mfa/setup'),
      completeMfaSetup: async (code) => {
        mfaCodeRequestSchema.parse({ code });
        const res = await apiPost<AdminMfaSetupResponse>('/api/a/auth/mfa/setup', { code });
        await refresh();
        return res;
      },
      reauth: async (code) => {
        mfaCodeRequestSchema.parse({ code });
        await apiPost('/api/a/auth/reauth', { code });
      },
      logout: async () => {
        await apiPost('/api/a/auth/logout', {});
        clearPrefs();
        setProfile(null);
      },
    }),
    [profile, loading, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAdminAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAdminAuth 必须在 AdminAuthProvider 内使用');
  return ctx;
}
