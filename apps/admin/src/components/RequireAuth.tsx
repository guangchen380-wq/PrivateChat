import { Navigate, useLocation } from 'react-router';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const auth = useAdminAuth();
  const loc = useLocation();

  if (auth.loading) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-600">加载中…</div>;
  }

  if (!auth.profile) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  }

  return children;
}
