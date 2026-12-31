import { PageHeader } from '@/components/ui/PageHeader';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CalendarDays,
  ClipboardList,
  LayoutGrid,
  Table2,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SearchInput } from '@/components/ui/SearchInput';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/utils';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { getSubjectsApi } from '../../catalog/catalog.api';
import type { Subject } from '../../catalog/types';
import { ExamFormModal } from '../components/ExamFormModal';
import {
  ExamLifecycleModal,
  type ExamLifecycleActionType,
} from '../components/ExamLifecycleModal';
import { ExamPaginationFooter } from '../components/ExamPaginationFooter';
import { ExamRowActionsMenu } from '../components/ExamRowActionsMenu';
import {
  DeliveryModeBadge,
  ExamStatusBadge,
  ExamStatusIcon,
} from '../components/ExamStatusBadge';
import { getExamsApi } from '../exams.api';
import {
  EXAM_STATUS_LABELS,
  type ExamRecord,
  type ExamsPaginationMeta,
  type ExamStatus,
} from '../types';
import { formatExamDateTime, formatScore } from '../utils';

const STATUS_FILTER_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  ...(Object.keys(EXAM_STATUS_LABELS) as ExamStatus[]).map((status) => ({
    value: status,
    label: EXAM_STATUS_LABELS[status],
  })),
];

function ExamMetrics({ exam }: { exam: ExamRecord }) {
  const summary = `${exam.total_questions} câu · ${formatScore(exam.total_score)} điểm · ${exam.duration_minutes} phút`;
  return (
    <Tooltip content={summary}>
      <span className="flex min-w-0 items-center gap-2 whitespace-nowrap truncate text-xs font-semibold tabular-nums text-text-primary">
        <span>{exam.total_questions} câu</span>
        <span>{formatScore(exam.total_score)} điểm</span>
        <span>{exam.duration_minutes} phút</span>
      </span>
    </Tooltip>
  );
}

export function ExamsPage() {
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const filterIdPrefix = useId();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [meta, setMeta] = useState<ExamsPaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<ExamStatus | ''>('');
  const [tableView, setTableView] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamRecord | null>(null);
  const [lifecycleModal, setLifecycleModal] = useState<{
    exam: ExamRecord;
    action: ExamLifecycleActionType;
  } | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);

    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    getSubjectsApi({ page: 1, page_size: 100 }, controller.signal)
      .then((res) => {
        setSubjects(res.data || []);
      })
      .catch(() => {
        // Non-blocking: filter still allows viewing exams
      });
    return () => controller.abort();
  }, []);

  const loadExams = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await getExamsApi(
          {
            q: debouncedQuery || undefined,
            subject_id: subjectFilter || undefined,
            status: statusFilter || undefined,
            page,
            page_size: pageSize,
          },
          signal
        );
        if (signal?.aborted) return;
        setExams(res.data || []);
        setMeta(res.meta || null);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError' || signal?.aborted) return;
        setLoadError(err);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedQuery, subjectFilter, statusFilter, page, pageSize]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadExams(controller.signal);
    return () => controller.abort();
  }, [loadExams]);

  const hasActiveFilters = Boolean(
    debouncedQuery || subjectFilter || statusFilter
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setSubjectFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const handleOpenCreate = () => {
    setEditingExam(null);
    setIsFormOpen(true);
  };

  const handleLifecycleSuccess = (
    action: ExamLifecycleActionType,
    updatedExam?: ExamRecord
  ) => {
    const actionSuccessMap: Record<ExamLifecycleActionType, string> = {
      delete: 'Đã xóa kỳ thi bản nháp thành công.',
      publish: `Đã phát hành kỳ thi "${updatedExam?.name || ''}".`,
      start: `Kỳ thi "${updatedExam?.name || ''}" đã chuyển sang trạng thái Đang diễn ra.`,
      archive: `Đã lưu trữ kỳ thi "${updatedExam?.name || ''}".`,
      cancel: `Đã hủy kỳ thi "${updatedExam?.name || ''}".`,
    };
    setFeedbackBanner({
      type: 'success',
      message: actionSuccessMap[action],
    });

    if (action === 'delete' && exams.length === 1 && page > 1) {
      setPage((prev) => prev - 1);
    } else {
      loadExams();
    }
  };

  const renderActions = (exam: ExamRecord) => (
    <ExamRowActionsMenu
      exam={exam}
      currentUserId={currentUser?.id || ''}
      currentUserRole={currentUser?.role || ''}
      onOpenDetail={(target) => navigate(`/exams/${target.id}`)}
      onOpenParticipants={(target) =>
        navigate(`/exams/${target.id}?tab=participants`)
      }
      onOpenResults={(target) =>
        navigate(`/exams/${target.id}?tab=results`)
      }
      onEditDraft={(target) => {
        setEditingExam(target);
        setIsFormOpen(true);
      }}
      onLifecycleAction={(target, action) =>
        setLifecycleModal({ exam: target, action })
      }
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Quản lý kỳ thi">
        <Button
          type="button"
          variant="outline"
          size="action"
          onClick={() => loadExams()}
          disabled={isLoading}
        >
          <RefreshCw
            aria-hidden="true"
            className={`size-5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>Làm mới</span>
        </Button>
        <Button
          type="button"
          size="action"
          onClick={handleOpenCreate}
          disabled={subjects.length === 0}
        >
          <Plus aria-hidden="true" className="size-5" />
          <span>Tạo kỳ thi mới</span>
        </Button>
      </PageHeader>

      {/* Feedback Banner */}
      {feedbackBanner ? (
        <div
          role={feedbackBanner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            feedbackBanner.type === 'success'
              ? 'border-semantic-success/30 bg-semantic-success-bg text-semantic-success'
              : 'border-semantic-danger/30 bg-semantic-danger-bg text-semantic-danger'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
            ) : (
              <AlertCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
            )}
            <span className="font-medium leading-relaxed">
              {feedbackBanner.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="shrink-0 text-[12px] font-semibold underline hover:opacity-80"
          >
            Đóng
          </button>
        </div>
      ) : null}

      <section aria-label="Bộ lọc tìm kiếm kỳ thi">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="sm:col-span-2 xl:col-span-1">
            <label
              htmlFor={`${filterIdPrefix}-search`}
              className="mb-2 block text-xs font-semibold text-text-primary"
            >
              Tìm kiếm
            </label>
            <SearchInput
              id={`${filterIdPrefix}-search`}
              name="q"
              autoComplete="off"
              className="min-h-11 rounded-lg bg-card"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Mã hoặc tên kỳ thi…"
            />
          </div>

          <div>
            <label
              htmlFor={`${filterIdPrefix}-subject`}
              className="mb-2 block text-xs font-semibold text-text-primary"
            >
              Môn học
            </label>
            <Select
              value={subjectFilter || 'ALL'}
              onValueChange={(val) => {
                setSubjectFilter(val === 'ALL' ? '' : val);
                setPage(1);
              }}
            >
              <SelectTrigger
                id={`${filterIdPrefix}-subject`}
                className="min-h-11 rounded-lg bg-card text-sm text-text-primary"
              >
                <SelectValue placeholder="Tất cả môn học" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tất cả môn học</SelectItem>
                {subjects.map((sub) => (
                  <SelectItem key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor={`${filterIdPrefix}-status`}
              className="mb-2 block text-xs font-semibold text-text-primary"
            >
              Trạng thái
            </label>
            <div className="flex items-center gap-2">
              <Select
                value={statusFilter || 'ALL'}
                onValueChange={(val) => {
                  setStatusFilter(val === 'ALL' ? '' : (val as ExamStatus));
                  setPage(1);
                }}
              >
                <SelectTrigger
                  id={`${filterIdPrefix}-status`}
                  className="min-h-11 rounded-lg bg-card text-sm text-text-primary"
                >
                  <SelectValue placeholder="Tất cả trạng thái" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  aria-label="Đặt lại bộ lọc"
                  title="Đặt lại bộ lọc"
                  className="min-h-11 shrink-0 px-2.5 text-xs"
                >
                  <RotateCcw aria-hidden="true" className="size-5" />
                </Button>
              ) : null}
            </div>
          </div>
          <div className="hidden items-center gap-1 self-end rounded-xl border border-surface-border bg-card p-1 xl:flex">
            {[
              { table: false, label: 'Dạng lưới', Icon: LayoutGrid },
              { table: true, label: 'Dạng bảng', Icon: Table2 },
            ].map(({ table, label, Icon }) => (
              <Button
                key={label}
                variant={tableView === table ? 'default' : 'ghost'}
                size="icon"
                className="size-[34px] rounded-lg"
                aria-label={label}
                aria-pressed={tableView === table}
                title={label}
                onClick={() => setTableView(table)}
              >
                <Icon aria-hidden="true" />
              </Button>
            ))}
          </div>
        </div>
      </section>


      <div className="space-y-5">
        {/* Error Card */}
        {loadError ? (
          <div className="bg-semantic-danger-bg">
            <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-semantic-danger">
                  Không thể tải danh sách kỳ thi
                </h2>
                <p className="text-xs text-text-secondary">
                  {loadError instanceof ApiError
                    ? loadError.message
                    : 'Lỗi kết nối máy chủ.'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => loadExams()}
                className="min-h-9 text-xs font-medium"
              >
                Thử lại
              </Button>
            </CardContent>
          </div>
        ) : null}

        <div
          role="region"
          aria-label="Danh sách kỳ thi"
          className={cn('grid gap-4 md:grid-cols-2 xl:grid-cols-3 xl:gap-5', (isLoading || exams.length > 0) && tableView && 'xl:hidden')}
        >
          {isLoading ? (
            Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-64 rounded-2xl" />)
          ) : exams.length === 0 ? (
            <Card className="col-span-full px-4 py-12 text-center">
              <div className="flex flex-col items-center justify-center space-y-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-surface-muted text-text-secondary">
                  <ClipboardList aria-hidden="true" className="size-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-text-primary">
                    {hasActiveFilters
                      ? 'Không tìm thấy kỳ thi phù hợp'
                      : 'Chưa có kỳ thi nào'}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {hasActiveFilters
                      ? 'Thử thay đổi từ khóa, môn học hoặc bộ lọc trạng thái.'
                      : 'Tạo kỳ thi bản nháp đầu tiên để thiết lập ma trận, sinh mã đề và ghi danh thí sinh.'}
                  </p>
                </div>
                <div>
                  {hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleResetFilters}
                      className="min-h-9 gap-1.5 text-xs font-medium"
                    >
                      <RotateCcw aria-hidden="true" className="size-3" />
                      <span>Đặt lại bộ lọc</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleOpenCreate}
                      disabled={subjects.length === 0}
                      className="min-h-9 gap-1.5 text-xs font-medium"
                    >
                      <Plus aria-hidden="true" className="size-3" />
                      <span>Tạo kỳ thi đầu tiên</span>
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ) : exams.map((exam) => (
            <Card key={exam.id} className="flex min-w-0 flex-col px-5 pb-5 pt-3 focus-within:border-brand-400 hover:border-brand-300">
              <div className="flex items-center justify-between gap-2">
                <ExamStatusBadge status={exam.status} />
                {renderActions(exam)}
              </div>
              <div className="mb-5 mt-3 min-w-0 flex-1">
                <h2 className="min-w-0 text-lg font-bold leading-snug tracking-tight">
                  <Tooltip content={exam.name}>
                    <Link
                      to={`/exams/${exam.id}`}
                      className="block truncate hover:text-semantic-info hover:underline"
                    >
                      {exam.name}
                    </Link>
                  </Tooltip>
                </h2>
                <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm text-text-secondary">
                  {exam.subjects ? (
                    <>
                      <Tooltip content={exam.subjects.name}>
                        <span className="min-w-0 truncate">{exam.subjects.name}</span>
                      </Tooltip>
                      <span className="shrink-0 font-mono text-xs">{exam.subjects.code}</span>
                    </>
                  ) : (
                    <span>Chưa rõ môn</span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 text-xs font-semibold tabular-nums">
                <ExamMetrics exam={exam} />
                <DeliveryModeBadge mode={exam.delivery_mode} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border pt-4 text-xs text-text-secondary">
                <div className="flex items-center gap-3 tabular-nums">
                  <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
                  <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                    <span>Mở:</span><time dateTime={exam.opens_at}>{formatExamDateTime(exam.opens_at)}</time>
                    <span>Đóng:</span><time dateTime={exam.closes_at}>{formatExamDateTime(exam.closes_at)}</time>
                  </div>
                </div>
                <Tooltip content={exam.code}>
                  <span className="max-w-full truncate rounded-md bg-surface-muted px-2 py-1 font-mono">{exam.code}</span>
                </Tooltip>
              </div>
            </Card>
          ))}
        </div>

        {tableView && (isLoading || exams.length > 0) && (
          <div role="region" aria-label="Danh sách kỳ thi" tabIndex={0} className="hidden overflow-x-auto rounded-2xl border border-surface-border bg-card xl:block">
            <table className="w-full table-fixed text-left text-xs">
              <thead className="border-b border-surface-border bg-surface-muted/70 text-xs text-text-secondary">
                <tr>
                  <th scope="col" className="px-6 py-3.5">
                    Kỳ thi
                  </th>
                  <th scope="col" className="w-[17%] px-3 py-3 whitespace-nowrap">
                    Môn học
                  </th>
                  <th scope="col" className="w-[210px] px-3 py-3 whitespace-nowrap">
                    Cấu trúc và hình thức
                  </th>
                  <th scope="col" className="w-[172px] px-3 py-3 whitespace-nowrap">
                    Khung thời gian
                  </th>
                  <th scope="col" className="w-[158px] px-3 py-3 whitespace-nowrap">
                    Trạng thái
                  </th>
                  <th scope="col" className="w-[90px] px-4 py-3 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-3.5">
                        <Skeleton className="mb-1.5 h-4 w-3/4" />
                        <Skeleton className="h-3 w-1/3" />
                      </td>
                      <td className="px-3 py-3.5">
                        <Skeleton className="h-4 w-28" />
                      </td>
                      <td className="px-3 py-3.5">
                        <Skeleton className="h-4 w-32" />
                      </td>
                      <td className="px-3 py-3.5">
                        <Skeleton className="h-4 w-32" />
                      </td>
                      <td className="px-3 py-3.5">
                        <Skeleton className="h-5 w-24" />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Skeleton className="ml-auto min-h-10 h-auto py-1 w-28" />
                      </td>
                    </tr>
                  ))
                ) : (
                  exams.map((exam) => (
                    <tr
                      key={exam.id}
                      className="transition-colors hover:bg-surface-muted/60 focus-within:bg-surface-muted/60"
                    >
                      <td className="py-4 pl-6 pr-3 align-middle">
                        <div className="flex min-w-0 items-center gap-3">
                          <ExamStatusIcon status={exam.status} className="hidden min-[1400px]:grid" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <Tooltip content={exam.name}>
                              <Link
                                to={`/exams/${exam.id}`}
                                className="block max-w-full truncate text-sm font-bold text-text-primary hover:text-brand-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-brand-300"
                              >
                                {exam.name}
                              </Link>
                            </Tooltip>
                            <div className="flex min-w-0 items-center gap-2 text-[12px] text-text-secondary">
                              <Tooltip content={exam.code}>
                                <span className="inline-block max-w-full truncate font-mono text-[12px] text-text-secondary">
                                  {exam.code}
                                </span>
                              </Tooltip>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-4 align-middle text-xs text-text-primary">
                        {exam.subjects ? (
                          <div className="min-w-0 space-y-1.5">
                            <Tooltip content={exam.subjects.name}>
                              <p className="truncate font-semibold text-text-primary">
                                {exam.subjects.name}
                              </p>
                            </Tooltip>
                            <Tooltip content={exam.subjects.code}>
                              <p className="truncate font-mono text-[12px] text-text-secondary">
                                {exam.subjects.code}
                              </p>
                            </Tooltip>
                          </div>
                        ) : (
                          <span className="text-text-muted">Chưa rõ môn</span>
                        )}
                      </td>

                      <td className="px-3 py-4 align-middle">
                        <div className="space-y-1.5 min-w-0">
                          <ExamMetrics exam={exam} />
                          <DeliveryModeBadge mode={exam.delivery_mode} />
                        </div>
                      </td>

                      <td className="px-3 py-4 align-middle text-[12px] tabular-nums text-text-secondary">
                        <div className="space-y-1.5">
                          <p className="whitespace-nowrap">
                            Mở:{' '}
                            <span className="font-medium text-text-primary">
                              {formatExamDateTime(exam.opens_at)}
                            </span>
                          </p>
                          <p className="whitespace-nowrap">
                            Đóng:{' '}
                            <span className="font-medium text-text-primary">
                              {formatExamDateTime(exam.closes_at)}
                            </span>
                          </p>
                        </div>
                      </td>

                      <td className="px-3 py-4 align-middle whitespace-nowrap">
                        <ExamStatusBadge status={exam.status} />
                      </td>

                      <td className="px-4 py-4 text-right align-middle">
                        {renderActions(exam)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        <ExamPaginationFooter
          page={page}
          pageSize={pageSize}
          meta={meta}
          itemLabel="kỳ thi"
          isLoading={isLoading}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      {/* Modals */}
      <ExamFormModal
        isOpen={isFormOpen}
        exam={editingExam}
        subjects={subjects}
        onClose={() => {
          setIsFormOpen(false);
          setEditingExam(null);
        }}
        onSuccess={(savedExam, mode) => {
          if (mode === 'create') {
            navigate(`/exams/${savedExam.id}`);
          } else {
            setFeedbackBanner({
              type: 'success',
              message: `Đã cập nhật thông tin kỳ thi "${savedExam.name}".`,
            });
            loadExams();
          }
        }}
      />

      <ExamLifecycleModal
        action={lifecycleModal?.action || null}
        exam={lifecycleModal?.exam || null}
        onClose={() => setLifecycleModal(null)}
        onSuccess={handleLifecycleSuccess}
      />
    </div>
  );
}
