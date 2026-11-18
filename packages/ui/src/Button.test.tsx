import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button.js';

describe('Button', () => {
  it('renders as a non-submitting button by default', () => {
    render(<Button>发送</Button>);
    const button = screen.getByRole('button', { name: '发送' });
    expect(button).toHaveAttribute('type', 'button');
  });

  it('calls onClick when pressed', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>发送</Button>);
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick when disabled', () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        发送
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
