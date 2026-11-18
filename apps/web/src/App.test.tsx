import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('web routes', () => {
  it('renders the landing page at /', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { name: 'PrivateChat' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '进入聊天' })).toHaveAttribute('href', '/chat');
  });

  it('renders the customer client at /chat', () => {
    renderAt('/chat');
    expect(screen.getByRole('heading', { name: '客户端' })).toBeInTheDocument();
  });

  it('renders a not-found page for unknown paths', () => {
    renderAt('/nope');
    expect(screen.getByRole('heading', { name: '页面不存在' })).toBeInTheDocument();
  });
});
