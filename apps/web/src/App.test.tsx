import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { AuthProvider } from './providers/AuthProvider.js';

vi.mock('./lib/api.js', () => ({
  apiGet: vi.fn().mockRejectedValue(new Error('未登录')),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  apiFetch: vi.fn(),
  apiUpload: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('web routes', () => {
  it('renders the landing page at /', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'PrivateChat' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '注册' })).toHaveAttribute('href', '/register');
  });

  it('renders login at /login', async () => {
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: '登录' })).toBeInTheDocument();
  });

  it('renders a not-found page for unknown paths', () => {
    renderAt('/nope');
    expect(screen.getByRole('heading', { name: '页面不存在' })).toBeInTheDocument();
  });

  it('renders recovery at /chat/recover', async () => {
    renderAt('/chat/recover');
    expect(await screen.findByText(/链接无效或已过期/)).toBeInTheDocument();
  });
});
