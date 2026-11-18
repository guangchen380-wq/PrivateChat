import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { AdminAuthProvider } from './providers/AdminAuthProvider.js';

vi.mock('./lib/api.js', () => ({
  apiGet: vi.fn().mockRejectedValue(new Error('未登录')),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  apiPut: vi.fn(),
  apiFetch: vi.fn(),
  apiUpload: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AdminAuthProvider>
        <App />
      </AdminAuthProvider>
    </MemoryRouter>,
  );
}

describe('admin routes', () => {
  it('shows login at /login', async () => {
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: '运营后台登录' })).toBeInTheDocument();
  });

  it('redirects unauthenticated / to login', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: '运营后台登录' })).toBeInTheDocument();
  });
});
