import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';

function mockFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function renderApp() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  );
}

describe('admin system status', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows healthy when the API reports the database up', async () => {
    mockFetch(() =>
      Promise.resolve(
        jsonResponse({ status: 'ok', database: 'up', timestamp: new Date().toISOString() }),
      ),
    );
    renderApp();
    expect(await screen.findByText('服务正常')).toBeInTheDocument();
  });

  it('shows a warning when the database is down', async () => {
    mockFetch(() =>
      Promise.resolve(
        jsonResponse(
          { status: 'degraded', database: 'down', timestamp: new Date().toISOString() },
          503,
        ),
      ),
    );
    renderApp();
    expect(await screen.findByText('数据库未连接')).toBeInTheDocument();
  });

  it('shows an error when the API cannot be reached', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    renderApp();
    expect(await screen.findByText('无法连接服务器')).toBeInTheDocument();
  });
});
