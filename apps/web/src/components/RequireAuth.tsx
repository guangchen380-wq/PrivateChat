import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { AuthSplash } from './AuthSplash.js';
import { useAuth } from '../providers/AuthProvider.js';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <AuthSplash />;
  }

  if (!profile) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (profile.mustChangePassword && !location.pathname.startsWith('/settings/password')) {
    return <Navigate to="/settings/password" replace />;
  }

  return children;
}
