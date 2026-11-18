import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge.js';

describe('StatusBadge', () => {
  it('shows the label and exposes the tone', () => {
    render(<StatusBadge tone="error" label="数据库未连接" />);
    const badge = screen.getByRole('status');
    expect(badge).toHaveTextContent('数据库未连接');
    expect(badge).toHaveAttribute('data-tone', 'error');
  });
});
