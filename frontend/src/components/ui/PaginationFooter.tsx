import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

interface PaginationFooterProps {
  page: number;
  pageSize?: number;
  meta: PaginationMeta | null;
  itemLabel: string;
  isLoading?: boolean;
  showPageSize?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  pageSizeOptions?: readonly number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextPageSize: number) => void;
}

/**
 * Standardized OLMS table/list pagination footer using `<<`, `<`, `>`, `>>` chevron controls.
 */
export function PaginationFooter({
  page,
  pageSize,
  meta,
  itemLabel,
  isLoading = false,
  showPageSize = true,
  compact = false,
  ariaLabel,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  onPageChange,
  onPageSizeChange,
}: PaginationFooterProps) {
  if (!meta || meta.total_pages <= 0) {
    return null;
  }

  const hasPageSizeSelector =
    !compact && showPageSize && pageSize !== undefined && Boolean(onPageSizeChange);

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-between gap-2 border-t border-surface-border text-xs text-text-secondary',
        compact
          ? 'px-3 py-2.5'
          : hasPageSizeSelector
            ? 'grid grid-cols-[1fr_auto] gap-3 px-4 py-3 sm:flex sm:flex-row sm:flex-wrap'
            : 'gap-3 px-4 py-3 sm:flex-row'
      )}
    >
      <span className="tabular-nums sm:justify-self-start" role="status">
        {isLoading ? 'Đang cập nhật…' : (
          <>
            {meta.total_pages > 1 && meta.total_items > 0 ? (
              <>
                <strong className="font-semibold text-text-primary">
                  {(meta.page - 1) * meta.page_size + 1}–{Math.min(meta.page * meta.page_size, meta.total_items)}
                </strong>{' '}
                trên{' '}
              </>
            ) : null}
            {meta.total_items} {itemLabel}
          </>
        )}
      </span>

      {hasPageSizeSelector ? (
        <div className="sm:justify-self-center">
          <Select
            value={String(pageSize)}
            onValueChange={(val) => onPageSizeChange?.(Number(val))}
          >
            <SelectTrigger
              aria-label={`Số ${itemLabel} mỗi trang`}
              className="min-h-8 h-auto w-auto min-w-24 whitespace-nowrap py-1 px-3 bg-surface-card text-xs text-text-primary"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((opt) => (
                <SelectItem key={opt} value={String(opt)}>
                  {opt} dòng
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <nav
        aria-label={ariaLabel || `Phân trang ${itemLabel}`}
        className="col-span-full flex items-center justify-center gap-1"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(1)}
          disabled={page <= 1 || isLoading}
          aria-label="Trang đầu"
          className="h-8 w-8 min-h-0 p-0"
        >
          <ChevronsLeft aria-hidden="true" className="size-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1 || isLoading}
          aria-label="Trang trước"
          className="h-8 w-8 min-h-0 p-0"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>

        <span className="whitespace-nowrap px-1 text-xs font-medium tabular-nums text-text-primary">
          {page} / {meta.total_pages}
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(meta.total_pages, page + 1))}
          disabled={page >= meta.total_pages || isLoading}
          aria-label="Trang sau"
          className="h-8 w-8 min-h-0 p-0"
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(meta.total_pages)}
          disabled={page >= meta.total_pages || isLoading}
          aria-label="Trang cuối"
          className="h-8 w-8 min-h-0 p-0"
        >
          <ChevronsRight aria-hidden="true" className="size-4" />
        </Button>
      </nav>
    </div>
  );
}
