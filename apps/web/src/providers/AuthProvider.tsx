import {
  type CustomerLoginResponse,
  type CustomerProfile,
  type CustomerRegisterResponse,
  type CustomerRegisterRequest,
  type CustomerLoginRequest,
  type RecoveryCompleteRequest,
  customerChangePasswordRequestSchema,
  type CustomerChangePasswordRequest,
  customerUpdateMeRequestSchema,
  type CustomerUpdateMeRequest,
  type RegistrationStatusResponse,
  type SessionInfo,
} from '@privatechat/shared';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.js';
import { clearPrefs } from '../lib/prefs.js';

interface AuthState {
  profile: CustomerProfile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  register: (body: CustomerRegisterRequest) => Promise<CustomerRegisterResponse>;
  login: (body: CustomerLoginRequest) => Promise<CustomerLoginResponse>;
  logout: () => Promise<void>;
  updateMe: (body: CustomerUpdateMeRequest) => Promise<CustomerProfile>;
  changePassword: (body: CustomerChangePasswordRequest) => Promise<void>;
  registrationStatus: () => Promise<RegistrationStatusResponse>;
  sessions: () => Promise<SessionInfo[]>;
  revokeSession: (id: string) => Promise<void>;
  verifyRecovery: (token: string) => Promise<void>;
  completeRecovery: (body: RecoveryCompleteRequest) => Promise<CustomerLoginResponse>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await apiGet<CustomerProfile>('/api/c/me');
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
      register: (body) => apiPost<CustomerRegisterResponse>('/api/c/auth/register', body),
      login: (body) => apiPost<CustomerLoginResponse>('/api/c/auth/login', body),
      logout: async () => {
        await apiPost('/api/c/auth/logout', {});
        clearPrefs();
        setProfile(null);
      },
      updateMe: async (body) => {
        customerUpdateMeRequestSchema.parse(body);
        const next = await apiPatch<CustomerProfile>('/api/c/me', body);
        setProfile(next);
        return next;
      },
      changePassword: async (body) => {
        customerChangePasswordRequestSchema.parse(body);
        await apiPost('/api/c/me/password', body);
        await refresh();
      },
      registrationStatus: () =>
        apiGet<RegistrationStatusResponse>('/api/c/auth/registration-status'),
      sessions: () => apiGet<SessionInfo[]>('/api/c/me/sessions'),
      revokeSession: (id) => apiDelete(`/api/c/me/sessions/${id}`),
      verifyRecovery: (token) => apiPost('/api/c/auth/recovery/verify', { token }),
      completeRecovery: (body) =>
        apiPost<CustomerLoginResponse>('/api/c/auth/recovery/complete', body),
    }),
    [profile, loading, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
