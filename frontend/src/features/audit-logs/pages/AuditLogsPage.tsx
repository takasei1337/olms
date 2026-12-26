import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import {
  Filter,
  History,
  Info,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TruncatedText } from '@/components/ui/Tooltip';
import { ApiError } from '../../../api/client';
import { CopyButton } from '../../../components/ui/CopyButton';
import { PaginationFooter } from '../../../components/ui/PaginationFooter';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import { getAuditLogsApi } from '../audit-logs.api';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_LABELS,
  AUDIT_ENTITY_OPTIONS,
  type AuditLogRecord,
  type AuditLogsPaginationMeta,
} from '../types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALL_VALUE = '__ALL__';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date);
}

function shortUuid(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

export function AuditLogsPage() {
  const actorInputId = useId();
  const entitySelectId = useId();
  const actionSelectId = useId();
  const fromDateId = useId();
  const toDateId = useId();

  // Draft form state vs committed query filters
  const [draftEntityName, setDraftEntityName] = useState<string>(ALL_VALUE);
  const [draftAction, setDraftAction] = useState<string>(ALL_VALUE);
  const [draftActorUserId, setDraftActorUserId] = useState<string>('');
  const [draftFromDate, setDraftFromDate] = useState<string>('');
  const [draftToDate, setDraftToDate] = useState<string>('');

  const [appliedFilters, setAppliedFilters] = useState<{
    entityName: string;
    action: string;
    actorUserId: string;
    fromDate: string;
    toDate: string;
  }>({
    entityName: '',
    action: '',
    actorUserId: '',
    fromDate: '',
    toDate: '',
  });

  const [filterError, setFilterError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reloadTick, setReloadTick] = useState(0);

  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [meta, setMeta] = useState<AuditLogsPaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    message: string;
    code?: string;
    traceId?: string;
  } | null>(null);

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const fromIso = appliedFilters.fromDate
          ? new Date(`${appliedFilters.fromDate}T00:00:00`).toISOString()
          : undefined;
        const toIso = appliedFilters.toDate
          ? new Date(`${appliedFilters.toDate}T23:59:59.999`).toISOString()
          : undefined;

        const res = await getAuditLogsApi(
          {
            entity_name: appliedFilters.entityName || undefined,
            action: appliedFilters.action || undefined,
            actor_user_id: appliedFilters.actorUserId || undefined,
            from: fromIso,
            to: toIso,
            page,
            page_size: pageSize,
          },
          signal
        );

        setLogs(res.data ?? []);
        setMeta(res.meta ?? null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof ApiError) {
          setLoadError({
            message: err.message,
            code: err.code,
            traceId: err.traceId,
          });
        } else {
          setLoadError({
            message: 'Không thể tải danh sách nhật ký hệ thống.',
          });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [appliedFilters, page, pageSize]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs, reloadTick]);

  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    setFilterError(null);

    const trimmedActor = draftActorUserId.trim();
    if (trimmedActor && !UUID_REGEX.test(trimmedActor)) {
      setFilterError('Mã người thực hiện phải đúng định dạng UUID hợp lệ.');
      return;
    }

    if (draftFromDate && draftToDate && draftFromDate > draftToDate) {
      setFilterError('Ngày bắt đầu không được muộn hơn ngày kết thúc.');
      return;
    }

    setPage(1);
    setAppliedFilters({
      entityName: draftEntityName === ALL_VALUE ? '' : draftEntityName,
      action: draftAction === ALL_VALUE ? '' : draftAction,
      actorUserId: trimmedActor,
      fromDate: draftFromDate,
      toDate: draftToDate,
    });
  };

  const handleResetFilters = () => {
    setDraftEntityName(ALL_VALUE);
    setDraftAction(ALL_VALUE);
    setDraftActorUserId('');
    setDraftFromDate('');
    setDraftToDate('');
    setFilterError(null);
    setPage(1);
    setAppliedFilters({
      entityName: '',
      action: '',
      actorUserId: '',
      fromDate: '',
      toDate: '',
    });
  };

  const hasActiveFilters = Boolean(
    appliedFilters.entityName ||
      appliedFilters.action ||
      appliedFilters.actorUserId ||
      appliedFilters.fromDate ||
      appliedFilters.toDate
  );

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold sm:text-2xl">Nhật ký hệ thống</h1>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setReloadTick((t) => t + 1)}
          disabled={isLoading}
          className="min-h-10 text-sm"
        >
          <RefreshCw
            aria-hidden="true"
            className={`size-5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>Làm mới</span>
        </Button>
      </div>

      {/* Immutability & Data Masking Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-md border border-surface-border bg-surface-muted/50 px-3.5 py-2.5 text-xs text-text-secondary">
        <Info aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-brand-600 dark:text-brand-300" />
        <p className="leading-relaxed">
          Nhật ký ẩn địa chỉ IP và dữ liệu nhạy cảm.
        </p>
      </div>

      {/* Filter Bar */}
      <Card className="min-w-0 border-surface-border bg-surface-card shadow-sm">
        <CardContent className="p-4">
          <form onSubmit={handleApplyFilters} className="space-y-3" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              <div className="min-w-0">
                <label
                  htmlFor={entitySelectId}
                  className="mb-1 block text-xs font-semibold text-text-primary"
                >
                  Đối tượng tác động
                </label>
                <Select value={draftEntityName} onValueChange={setDraftEntityName}>
                  <SelectTrigger
                    id={entitySelectId}
                    className="min-h-10 w-full min-w-0 bg-surface-card text-xs text-text-primary"
                  >
                    <SelectValue placeholder="Tất cả đối tượng" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_VALUE}>Tất cả đối tượng</SelectItem>
                    {AUDIT_ENTITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={actionSelectId}
                  className="mb-1 block text-xs font-semibold text-text-primary"
                >
                  Loại thao tác
                </label>
                <Select value={draftAction} onValueChange={setDraftAction}>
                  <SelectTrigger
                    id={actionSelectId}
                    className="min-h-10 w-full min-w-0 bg-surface-card text-xs text-text-primary"
                  >
                    <SelectValue placeholder="Tất cả thao tác" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_VALUE}>Tất cả thao tác</SelectItem>
                    {AUDIT_ACTION_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={actorInputId}
                  className="mb-1 block text-xs font-semibold text-text-primary"
                >
                  Mã người thực hiện
                </label>
                <Input
                  id={actorInputId}
                  value={draftActorUserId}
                  onChange={(e) => {
                    setDraftActorUserId(e.target.value);
                    if (filterError) setFilterError(null);
                  }}
                  placeholder="Ví dụ: 0199ac14-..."
                  className="min-h-10 w-full min-w-0 font-mono text-xs"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={fromDateId}
                  className="mb-1 block text-xs font-semibold text-text-primary"
                >
                  Từ ngày
                </label>
                <DatePicker
                  id={fromDateId}
                  value={draftFromDate}
                  onChange={(val) => {
                    setDraftFromDate(val);
                    if (filterError) setFilterError(null);
                  }}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={toDateId}
                  className="mb-1 block text-xs font-semibold text-text-primary"
                >
                  Đến ngày
                </label>
                <DatePicker
                  id={toDateId}
                  value={draftToDate}
                  onChange={(val) => {
                    setDraftToDate(val);
                    if (filterError) setFilterError(null);
                  }}
                />
              </div>
            </div>

            {filterError ? (
              <p role="alert" className="text-xs font-medium text-semantic-error">
                {filterError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {hasActiveFilters ||
              draftEntityName !== ALL_VALUE ||
              draftAction !== ALL_VALUE ||
              draftActorUserId ||
              draftFromDate ||
              draftToDate ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="min-h-9 gap-1.5 text-xs text-text-secondary"
                >
                  <RotateCcw aria-hidden="true" className="size-5" />
                  <span>Xóa bộ lọc</span>
                </Button>
              ) : null}

              <Button type="submit" size="sm" className="min-h-9 gap-1.5 text-xs font-semibold">
                <Filter aria-hidden="true" className="size-5" />
                <span>Áp dụng bộ lọc</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Error State */}
      {loadError ? (
        <div
          role="alert"
          className="rounded-md border border-semantic-error/30 bg-semantic-error-bg p-4 text-sm text-semantic-error"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError.message}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReloadTick((t) => t + 1)}
              className="min-h-9 border-semantic-error/40 bg-surface-card text-xs text-semantic-error hover:bg-semantic-error-bg"
            >
              Thử lại
            </Button>
          </div>
          {loadError.code || loadError.traceId ? (
            <div className="mt-2">
              <TechnicalDetails code={loadError.code} traceId={loadError.traceId} />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Table / Card Results */}
      <Card className="min-w-0 overflow-hidden border-surface-border bg-surface-card shadow-sm">
        {isLoading && logs.length === 0 ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center">
            <History
              aria-hidden="true"
              className="mx-auto size-8 text-text-secondary/50"
            />
            <p className="mt-3 text-sm font-semibold text-text-primary">
              Không có bản ghi nhật ký phù hợp
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              {hasActiveFilters
                ? 'Hãy nới lỏng tiêu chí lọc hoặc xóa bộ lọc để xem toàn bộ lịch sử thao tác.'
                : 'Hệ thống chưa ghi nhận thao tác quản trị nào trong lịch sử.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table (xl+ so sidebar + 5 columns fit without horizontal clipping) */}
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full min-w-[760px] table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-surface-border bg-surface-muted text-xs font-semibold text-text-secondary">
                    <th className="w-[172px] px-4 py-3 whitespace-nowrap">Thời gian</th>
                    <th className="px-4 py-3">Thao tác</th>
                    <th className="w-[164px] px-4 py-3 whitespace-nowrap">Đối tượng</th>
                    <th className="w-[184px] px-4 py-3 whitespace-nowrap">Mã đối tượng</th>
                    <th className="w-[184px] px-4 py-3 whitespace-nowrap">Người thực hiện</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {logs.map((row) => {
                    const actionLabel =
                      AUDIT_ACTION_LABELS[row.action] || row.action;
                    const entityLabel =
                      AUDIT_ENTITY_LABELS[row.entity_name] || row.entity_name;

                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-surface-muted/30"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-text-secondary">
                          {formatTimestamp(row.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <TruncatedText
                            as="div"
                            text={actionLabel}
                            className="font-semibold text-text-primary"
                          />
                          <TruncatedText
                            as="div"
                            text={row.action}
                            className="mt-0.5 font-mono text-[12px] text-text-secondary"
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant="outline" className="text-[12px] font-medium">
                            {entityLabel}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {row.entity_id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <Tooltip content={row.entity_id} onlyWhenTruncated={false}>
                                <span className="whitespace-nowrap font-mono text-xs text-text-primary">
                                  {shortUuid(row.entity_id)}
                                </span>
                              </Tooltip>
                              <CopyButton
                                value={row.entity_id}
                                ariaLabel={`Sao chép mã đối tượng ${row.entity_id}`}
                              />
                            </div>
                          ) : (
                            <span className="text-text-secondary">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {row.actor_user_id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <Tooltip content={row.actor_user_id} onlyWhenTruncated={false}>
                                <span className="whitespace-nowrap font-mono text-xs text-text-primary">
                                  {shortUuid(row.actor_user_id)}
                                </span>
                              </Tooltip>
                              <CopyButton
                                value={row.actor_user_id}
                                ariaLabel={`Sao chép mã người thực hiện ${row.actor_user_id}`}
                              />
                            </div>
                          ) : (
                            <span className="text-text-secondary">
                              Hệ thống tự động
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Compact Card List (< xl: 1 col on mobile, 2 cols on tablet/intermediate) */}
            <div className="grid grid-cols-1 divide-y divide-surface-border md:grid-cols-2 md:gap-3 md:divide-y-0 md:p-4 xl:hidden">
              {logs.map((row) => {
                const actionLabel = AUDIT_ACTION_LABELS[row.action] || row.action;
                const entityLabel =
                  AUDIT_ENTITY_LABELS[row.entity_name] || row.entity_name;

                return (
                  <div
                    key={row.id}
                    className="min-w-0 space-y-2 p-4 text-xs md:rounded-lg md:border md:border-surface-border md:bg-surface-card md:p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <TruncatedText
                          as="p"
                          text={actionLabel}
                          className="font-semibold text-text-primary"
                        />
                        <TruncatedText
                          as="p"
                          text={row.action}
                          className="mt-0.5 font-mono text-[12px] text-text-secondary"
                        />
                      </div>
                      <Badge variant="outline" className="shrink-0 text-[12px]">
                        {entityLabel}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-[12px] text-text-secondary">
                      <div className="flex items-center justify-between gap-2">
                        <span>Thời gian:</span>
                        <span className="whitespace-nowrap font-mono tabular-nums text-text-primary">
                          {formatTimestamp(row.created_at)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>Mã đối tượng:</span>
                        {row.entity_id ? (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-text-primary">
                            <Tooltip content={row.entity_id} onlyWhenTruncated={false}>
                              <span>{shortUuid(row.entity_id)}</span>
                            </Tooltip>
                            <CopyButton
                              value={row.entity_id}
                              ariaLabel={`Sao chép mã đối tượng ${row.entity_id}`}
                            />
                          </span>
                        ) : (
                          <span>—</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>Người thực hiện:</span>
                        {row.actor_user_id ? (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-text-primary">
                            <Tooltip content={row.actor_user_id} onlyWhenTruncated={false}>
                              <span>{shortUuid(row.actor_user_id)}</span>
                            </Tooltip>
                            <CopyButton
                              value={row.actor_user_id}
                              ariaLabel={`Sao chép mã người thực hiện ${row.actor_user_id}`}
                            />
                          </span>
                        ) : (
                          <span className="text-right">Hệ thống tự động</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationFooter
              page={page}
              pageSize={pageSize}
              meta={meta}
              itemLabel="bản ghi"
              isLoading={isLoading}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPage(1);
                setPageSize(nextSize);
              }}
              ariaLabel="Phân trang nhật ký hệ thống"
            />
          </>
        )}
      </Card>
    </div>
  );
}
