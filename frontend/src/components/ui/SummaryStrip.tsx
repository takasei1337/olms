import { cn } from '@/lib/utils';

interface SummaryItem {
  label: string;
  value: number | string;
  className?: string;
}

export function SummaryStrip({ items }: { items: SummaryItem[] }) {
  return (
    <dl className="grid auto-cols-fr grid-flow-col divide-x divide-surface-border rounded-2xl border border-surface-border bg-card py-4 shadow-sm sm:py-5">
      {items.map(({ label, value, className }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end gap-1 px-2 text-center sm:px-6 sm:text-left">
          <dt className="text-pretty text-xs font-medium sm:text-sm text-text-secondary">{label}</dt>
          <dd className={cn('break-words text-xl font-bold tabular-nums tracking-tight sm:text-3xl', className)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
