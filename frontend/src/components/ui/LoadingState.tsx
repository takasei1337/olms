import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LoadingStateProps {
  label?: string;
  compact?: boolean;
  showSkeleton?: boolean;
  className?: string;
}

export function LoadingState({
  label = 'Đang tải dữ liệu',
  compact = false,
  showSkeleton = false,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(
        'flex flex-col items-center justify-center gap-3',
        compact ? 'py-4' : 'min-h-[240px] rounded-md border border-surface-border bg-surface-muted/30 p-8',
        className
      )}
    >
      <Loader2
        aria-hidden="true"
        className={cn('animate-spin text-brand-600 dark:text-brand-400', compact ? 'size-5' : 'size-8')}
      />
      {showSkeleton ? (
        <div className="grid w-full max-w-md grid-cols-2 gap-3 pt-2">
          <div className="col-span-2 h-4 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 animate-pulse rounded bg-surface-muted" />
        </div>
      ) : null}
    </div>
  );
}
