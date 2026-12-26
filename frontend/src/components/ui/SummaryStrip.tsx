import { cn } from '@/lib/utils';

interface SummaryItem {
  label: string;
  value: number | string;
  className?: string;
}

export function SummaryStrip({ items }: { items: SummaryItem[] }) {
  return (
    <dl className="grid auto-cols-fr grid-flow-col divide-x divide-surface-border rounded-xl border border-surface-border bg-surface-card py-3">
      {items.map(({ label, value, className }) => (
        <div key={label} className="flex flex-col justify-between gap-1 px-2 text-center sm:px-5 sm:text-left">
          <dt className="text-pretty text-xs text-text-secondary">{label}</dt>
          <dd className={cn('text-lg font-semibold tabular-nums sm:text-xl', className)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
