export type StatusTone = 'ok' | 'warning' | 'error' | 'pending';

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
}

const toneClasses: Record<StatusTone, string> = {
  ok: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-800',
  error: 'bg-red-100 text-red-800',
  pending: 'bg-slate-100 text-slate-600',
};

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  return (
    <span
      role="status"
      data-tone={tone}
      className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-medium ${toneClasses[tone]}`}
    >
      {label}
    </span>
  );
}
