import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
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

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-balance text-text-primary sm:text-2xl">
            Quản lý kỳ thi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadExams()}
            disabled={isLoading}
            className="min-h-10 gap-2 text-sm font-medium"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Làm mới</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleOpenCreate}
            disabled={subjects.length === 0}
            className="min-h-10 gap-2 text-sm font-semibold"
          >
            <Plus aria-hidden="true" className="size-5" />
            <span>Tạo kỳ thi mới</span>
          </Button>
        </div>
      </div>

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

      {/* Filter Bar */}
      <section aria-label="Bộ lọc tìm kiếm kỳ thi">
        <Card className="border-surface-border bg-surface-card shadow-sm">
          <CardContent className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-search`}
                  className="mb-1 block text-xs font-medium text-text-primary"
                >
                  Tìm kiếm
                </label>
                <SearchInput
                  id={`${filterIdPrefix}-search`}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Mã hoặc tên kỳ thi…"
                  className="text-xs"
                />
              </div>

              <div>
                <label
                  htmlFor={`${filterIdPrefix}-subject`}
                  className="mb-1 block text-xs font-medium text-text-primary"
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
                    className="min-h-10 bg-surface-card text-xs text-text-primary"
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
                  className="mb-1 block text-xs font-medium text-text-primary"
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
                      className="min-h-10 bg-surface-card text-xs text-text-primary"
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
                      className="min-h-10 shrink-0 px-2.5 text-xs"
                    >
                      <RotateCcw aria-hidden="true" className="size-5" />
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Error Card */}
      {loadError ? (
        <Card className="border-semantic-danger/30 bg-semantic-danger-bg shadow-sm">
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
        </Card>
      ) : null}

      {/* Data Table Card */}
      <Card className="overflow-hidden border-surface-border bg-surface-card shadow-sm">
        {/* Mobile/Tablet Card List */}
        <div className="divide-y divide-surface-border xl:hidden">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="space-y-2 p-4">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-5 w-1/3" />
              </div>
            ))
          ) : exams.length === 0 ? (
            <div className="px-4 py-12 text-center space-y-3">
              <p className="font-semibold text-sm text-text-primary">
                {hasActiveFilters ? 'Không tìm thấy kỳ thi phù hợp' : 'Chưa có kỳ thi nào'}
              </p>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="min-h-10 h-auto py-1.5 gap-1.5 text-xs font-medium"
                >
                  <RotateCcw aria-hidden="true" className="size-3" />
                  <span>Đặt lại bộ lọc</span>
                </Button>
              ) : null}
            </div>
          ) : (
            exams.map((exam) => (
              <div key={exam.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Tooltip content={exam.name}>
                      <Link
                        to={`/exams/${exam.id}`}
                        className="block w-fit max-w-full truncate text-sm font-semibold text-text-primary hover:text-brand-600 hover:underline dark:hover:text-brand-300"
                      >
                        {exam.name}
                      </Link>
                    </Tooltip>
                    <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-secondary">
                      <Tooltip content={exam.code}>
                        <span className="max-w-full shrink-0 truncate rounded bg-surface-muted px-1.5 py-0.5 font-mono text-text-primary">
                          {exam.code}
                        </span>
                      </Tooltip>
                      {exam.subjects ? (
                        <Tooltip content={exam.subjects.name}>
                          <span className="min-w-0 truncate">{exam.subjects.name}</span>
                        </Tooltip>
                      ) : null}
                    </div>
                  </div>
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
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ExamStatusBadge status={exam.status} />
                  <DeliveryModeBadge mode={exam.delivery_mode} />
                  <span className="text-[12px] tabular-nums text-text-secondary">
                    {exam.total_questions} câu · {formatScore(exam.total_score)} điểm ·{' '}
                    {exam.duration_minutes} phút
                  </span>
                </div>
                <div className="text-[12px] tabular-nums text-text-secondary">
                  Mở: {formatExamDateTime(exam.opens_at)} · Đóng:{' '}
                  {formatExamDateTime(exam.closes_at)}
                </div>
              </div>
            ))
          )}
        </div>

        <div role="region" aria-label="Danh sách kỳ thi" tabIndex={0} className="hidden overflow-x-auto xl:block">
          <table className="w-full table-fixed text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Kỳ thi
                </th>
                <th scope="col" className="w-[185px] px-3 py-3 whitespace-nowrap">
                  Môn học
                </th>
                <th scope="col" className="w-[200px] px-3 py-3 whitespace-nowrap">
                  Cấu trúc và hình thức
                </th>
                <th scope="col" className="w-[170px] px-3 py-3 whitespace-nowrap">
                  Khung thời gian
                </th>
                <th scope="col" className="w-[156px] px-3 py-3 whitespace-nowrap">
                  Trạng thái
                </th>
                <th scope="col" className="w-[96px] px-4 py-3 text-right whitespace-nowrap">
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
              ) : exams.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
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
                  </td>
                </tr>
              ) : (
                exams.map((exam) => (
                  <tr
                    key={exam.id}
                    className="transition-colors hover:bg-surface-muted/30 focus-within:bg-surface-muted/30"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="space-y-1 min-w-0">
                        <Tooltip content={exam.name}>
                          <Link
                            to={`/exams/${exam.id}`}
                            className="block w-fit max-w-full truncate text-sm font-semibold text-text-primary hover:text-brand-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:hover:text-brand-300"
                          >
                            {exam.name}
                          </Link>
                        </Tooltip>
                        <div className="flex min-w-0 items-center gap-2 text-[12px] text-text-secondary">
                          <Tooltip content={exam.code}>
                            <span className="inline-block max-w-full truncate rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] text-text-primary">
                              {exam.code}
                            </span>
                          </Tooltip>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 align-top text-xs text-text-primary">
                      {exam.subjects ? (
                        <div className="space-y-0.5 min-w-0">
                          <Tooltip content={exam.subjects.name}>
                            <p className="truncate font-medium text-text-primary">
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

                    <td className="px-3 py-3 align-top">
                      <div className="space-y-1.5 min-w-0">
                        <Tooltip
                          content={`${exam.total_questions} câu · ${formatScore(exam.total_score)} điểm · ${exam.duration_minutes} phút`}
                        >
                          <p className="truncate text-xs font-medium tabular-nums text-text-primary">
                            {exam.total_questions} câu ·{' '}
                            {formatScore(exam.total_score)} điểm ·{' '}
                            {exam.duration_minutes} phút
                          </p>
                        </Tooltip>
                        <DeliveryModeBadge mode={exam.delivery_mode} />
                      </div>
                    </td>

                    <td className="px-3 py-3 align-top text-[12px] tabular-nums text-text-secondary">
                      <div className="space-y-0.5">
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

                    <td className="px-3 py-3 align-top whitespace-nowrap">
                      <ExamStatusBadge status={exam.status} />
                    </td>

                    <td className="px-4 py-3 text-right align-top">
                      <ExamRowActionsMenu
                          exam={exam}
                          currentUserId={currentUser?.id || ''}
                          currentUserRole={currentUser?.role || ''}
                          onOpenDetail={(target) =>
                            navigate(`/exams/${target.id}`)
                          }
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
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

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
      </Card>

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
