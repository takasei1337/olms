import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LoadingState } from '@/components/ui/LoadingState';
import { PaginationFooter, type PaginationMeta } from '@/components/ui/PaginationFooter';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip } from '@/components/ui/Tooltip';
import type { ExamRecord, ExamVariantSummary } from '@/features/exams/types';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  FileSpreadsheet,
  Link2,
  MoreHorizontal,
  RefreshCw,
  ScanLine,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getOmrScansApi } from '../omr.api';
import type { OmrScanItem, OmrScansQueryParams } from '../types';
import {
  OMR_APPROVAL_STATUS_LABELS,
  OMR_ASSOCIATION_STATUS_LABELS,
  OMR_PROCESSING_STATUS_LABELS,
} from '../utils';
import {
  OmrApprovalBadge,
  OmrAssociationBadge,
  OmrProcessingBadge,
} from './OmrStatusBadges';
import { OmrResolveModal } from './OmrResolveModal';
import { OmrUploadModal } from './OmrUploadModal';
import { ZipGradeImportModal } from './ZipGradeImportModal';

function statusOptions<T extends string>(labels: Record<T, string>, values: T[]) {
  return values.map((value) => ({ value, text: labels[value] }));
}

const STATUS_FILTERS = [
  {
    key: 'association_status',
    label: 'liên kết',
    options: statusOptions(OMR_ASSOCIATION_STATUS_LABELS, [
      'LINKED', 'UNMATCHED', 'NEEDS_REVIEW', 'REJECTED',
    ]),
  },
  {
    key: 'processing_status',
    label: 'nhận dạng',
    options: statusOptions(OMR_PROCESSING_STATUS_LABELS, [
      'QUEUED',
      'PROCESSING',
      'PROCESSED',
      'NEEDS_REVIEW',
      'NEEDS_RESCAN',
      'REJECTED',
      'FAILED_RETRYABLE',
    ]),
  },
  {
    key: 'approval_status',
    label: 'duyệt',
    options: statusOptions(OMR_APPROVAL_STATUS_LABELS, [
      'PENDING', 'APPROVED', 'REJECTED',
    ]),
  },
] as const;

type StatusFilters = Pick<OmrScansQueryParams, (typeof STATUS_FILTERS)[number]['key']>;

interface ExamOmrScansTabProps {
  exam: ExamRecord;
  variants: ExamVariantSummary[];
  canManage: boolean;
}

export function ExamOmrScansTab({
  exam,
  variants,
  canManage,
}: ExamOmrScansTabProps) {
  const [scans, setScans] = useState<OmrScanItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [filters, setFilters] = useState<StatusFilters>({});
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const hasFilters = Boolean(debouncedSearch || Object.values(filters).some(Boolean));

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Modals state
  const [uploadMode, setUploadMode] = useState<'camera' | 'files' | null>(null);
  const [isZipGradeOpen, setIsZipGradeOpen] = useState(false);
  const [resolveTargetScan, setResolveTargetScan] = useState<OmrScanItem | null>(null);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadScans = useCallback(
    async (signal?: AbortSignal, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setIsLoading(true);
        setErrorMessage(null);
      }

      try {
        const res = await getOmrScansApi(
          exam.id,
          {
            ...filters,
            search: debouncedSearch,
            page,
            page_size: pageSize,
          },
          signal
        );

        if (signal?.aborted) return;

        setScans(res.data.data || []);
        setTotalItems(res.data.total || 0);
        setTotalPages(res.data.total_pages || 1);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError' || signal?.aborted) return;
        if (!options?.silent) {
          setErrorMessage((err as Error)?.message || 'Không thể tải danh sách bài quét OMR.');
        }
      } finally {
        if (!signal?.aborted && !options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [exam.id, filters, debouncedSearch, page, pageSize]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadScans(controller.signal);
    return () => controller.abort();
  }, [loadScans]);

  // Auto-poll silently while any scan is still being processed in the background OMR worker.
  const hasPendingScans = scans.some(
    (s) => s.processing_status === 'QUEUED' || s.processing_status === 'PROCESSING'
  );
  useEffect(() => {
    if (!hasPendingScans) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void loadScans(controller.signal, { silent: true });
    }, 2500);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [hasPendingScans, loadScans]);

  const paginationMeta: PaginationMeta = {
    page,
    page_size: pageSize,
    total_items: totalItems,
    total_pages: totalPages,
  };

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <h2 className="text-base font-semibold text-text-primary">
            Phiếu trả lời OMR
          </h2>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs tabular-nums text-text-secondary">
            {totalItems} bài quét
          </span>
          {canManage && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => loadScans()}
              disabled={isLoading}
              className="ml-auto size-9 text-text-secondary hover:text-text-primary"
              aria-label="Làm mới danh sách bài quét"
              title="Làm mới"
            >
              <RefreshCw aria-hidden="true" className={cn(isLoading && 'motion-safe:animate-spin')} />
            </Button>
          )}
        </div>

        {canManage ? (
          <div className="flex w-full gap-2 sm:w-auto [&>button]:min-h-10 [&>button]:grow [&>button]:gap-1.5 [&>button]:px-2 sm:[&>button]:min-h-9 sm:[&>button]:px-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsZipGradeOpen(true)}
            >
              <FileSpreadsheet aria-hidden="true" />
              <span><span className="sr-only sm:not-sr-only">Nhập </span>CSV<span className="sr-only sm:not-sr-only"> ZipGrade</span></span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setUploadMode('files')}
            >
              <UploadCloud aria-hidden="true" />
              <span>Tải lên ảnh<span className="sr-only sm:not-sr-only"> bài thi</span></span>
            </Button>

            <Button type="button" size="sm" onClick={() => setUploadMode('camera')}>
              <Camera aria-hidden="true" />
              <span>Quét<span className="sr-only sm:not-sr-only"> bằng camera</span></span>
            </Button>

          </div>
        ) : null}
      </div>

      {feedbackBanner ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-[12px] font-semibold underline"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Search */}
            <SearchInput
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm theo SBD, mã đề..."
              className="min-h-11 py-1.5 text-xs"
            />

            {STATUS_FILTERS.map(({ key, label, options }) => (
              <Select
                key={key}
                value={filters[key] || 'ALL'}
                onValueChange={(value) => {
                  setFilters((prev) => ({ ...prev, [key]: value === 'ALL' ? '' : value }));
                  setPage(1);
                }}
              >
                <SelectTrigger
                  aria-label={`Lọc theo trạng thái ${label}`}
                  className="min-h-11 min-w-0 py-1.5 text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Tất cả trạng thái {label}</SelectItem>
                  {options.map(({ value, text }) => (
                    <SelectItem key={value} value={value}>
                      {text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
          </div>
        </CardContent>
      </Card>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-semantic-error/30 bg-semantic-error-bg p-2.5 text-xs text-semantic-error font-medium"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMessage}</span>
          <Button size="sm" variant="outline" disabled={isLoading} onClick={() => loadScans()}>Thử lại</Button>
        </div>
      ) : null}

      {/* Scans Table */}
      {!errorMessage && !isLoading && scans.length === 0 && (
        <Card className="flex flex-col items-center gap-2 px-4 py-10 text-center shadow-sm">
          <ScanLine aria-hidden="true" className="size-8 text-text-secondary" />
          <h3 className="text-sm font-semibold text-text-primary">
            {hasFilters ? 'Không tìm thấy phiếu phù hợp' : 'Chưa có bài thi OMR nào'}
          </h3>
          {hasFilters ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setFilters({});
                setPage(1);
              }}
            >
              Xóa bộ lọc
            </Button>
          ) : canManage && (
            <p className="text-xs text-text-secondary">Quét bằng camera, tải ảnh hoặc nhập CSV từ ZipGrade.</p>
          )}
        </Card>
      )}
      {(isLoading || scans.length > 0) && (
        <Card className="shadow-sm">
          <div role="region" aria-label="Danh sách bài quét" tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted/60 text-text-secondary uppercase text-[11px] tracking-wider border-b border-surface-border">
                <tr>
                  <th className="py-2.5 px-3">SBD &amp; Thí sinh</th>
                  <th className="py-2.5 px-3">Mã đề thi</th>
                  <th className="py-2.5 px-3">Nhận dạng OMR</th>
                  <th className="py-2.5 px-3">Liên kết thí sinh</th>
                  <th className="py-2.5 px-3">Duyệt &amp; Điểm</th>
                  <th className="py-2.5 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border bg-surface">
                {isLoading && scans.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4">
                      <LoadingState compact label="Đang tải danh sách bài thi quét" />
                    </td>
                  </tr>
                ) : (
                  scans.map((scan) => {
                    const participant = scan.submissions?.participants;
                    const candidateName =
                      participant?.full_name_snapshot ||
                      participant?.users?.full_name ||
                      (scan.association_status === 'LINKED' && (participant?.student_code || scan.observed_student_code)
                        ? `Thí sinh ${participant?.student_code || scan.observed_student_code}`
                        : null);
                    const resolvedVariantCode = scan.submissions?.exam_variants?.variant_code;
                    const rawScore = scan.submissions?.raw_score;

                    return (
                      <tr
                        key={scan.id}
                        className="hover:bg-surface-muted/30 transition-colors"
                      >
                        {/* Candidate & SBD */}
                        <td className="py-2.5 px-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-semibold text-text-primary tabular-nums">
                              <span>{scan.observed_student_code || participant?.student_code || '(Chưa rõ SBD)'}</span>
                              {scan.observed_student_code && participant?.student_code && scan.observed_student_code !== participant.student_code ? (
                                <span className="text-[11px] text-amber-600 dark:text-amber-300 font-normal">
                                  (Khác: {participant.student_code})
                                </span>
                              ) : null}
                            </div>
                            <Tooltip
                              content={
                                scan.association_status === 'LINKED'
                                  ? (candidateName || `Đã liên kết (${participant?.student_code || scan.observed_student_code})`)
                                  : 'Chưa liên kết hồ sơ'
                              }
                            >
                              <div className="text-[12px] text-text-secondary truncate max-w-[180px]">
                                {scan.association_status === 'LINKED'
                                  ? (candidateName || `Đã liên kết (${participant?.student_code || scan.observed_student_code})`)
                                  : 'Chưa liên kết hồ sơ'}
                              </div>
                            </Tooltip>
                          </div>
                        </td>

                        {/* Variant */}
                        <td className="py-2.5 px-3">
                          <div className="space-y-0.5">
                            <div className="font-medium text-text-primary tabular-nums">
                              {resolvedVariantCode ? `Mã ${resolvedVariantCode}` : scan.observed_variant_code ? `Mã ${scan.observed_variant_code}` : '(Chưa rõ)'}
                            </div>
                            {scan.observed_variant_code && resolvedVariantCode && scan.observed_variant_code !== resolvedVariantCode ? (
                              <div className="text-[11px] text-amber-600 dark:text-amber-300">
                                Quét: {scan.observed_variant_code}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        {/* Processing Status */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <OmrProcessingBadge status={scan.processing_status} className="whitespace-nowrap" />
                        </td>

                        {/* Association Status */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <OmrAssociationBadge status={scan.association_status} className="whitespace-nowrap" />
                        </td>

                        {/* Approval Status & Score */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="space-y-1">
                            <OmrApprovalBadge status={scan.approval_status} className="whitespace-nowrap" />
                            {rawScore !== undefined && rawScore !== null ? (
                              <div className="text-[12px] font-semibold text-text-primary tabular-nums">
                                Điểm: {rawScore.toFixed(2)}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label="Thao tác bài quét OMR"
                                className="size-9 data-[state=open]:bg-accent"
                              >
                                <MoreHorizontal aria-hidden="true" className="size-5 text-text-secondary" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              sideOffset={6}
                              collisionPadding={12}
                              className="w-48 border-surface-border bg-surface-card p-1.5 text-xs text-text-primary shadow-md"
                            >
                              {canManage && scan.association_status !== 'LINKED' ? (
                                <DropdownMenuItem
                                  onSelect={() => setResolveTargetScan(scan)}
                                  className="cursor-pointer gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-text-primary focus:bg-surface-muted focus:text-text-primary"
                                >
                                  <Link2 aria-hidden="true" className="size-4 shrink-0 text-brand dark:text-brand-300" />
                                  <span>Liên kết</span>
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem
                                asChild
                                className="cursor-pointer gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-text-primary focus:bg-surface-muted focus:text-text-primary"
                              >
                                <Link to={`/exams/${exam.id}/omr/scans/${scan.id}`}>
                                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand dark:text-brand-300" />
                                  <span>Kiểm tra chi tiết</span>
                                </Link>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Standardized Pagination Footer */}
          <div className="p-3 border-t border-surface-border">
            <PaginationFooter
              page={page}
              pageSize={pageSize}
              meta={paginationMeta}
              itemLabel="bài quét OMR"
              isLoading={isLoading}
              onPageChange={(nextPage) => setPage(nextPage)}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        </Card>
      )}

      {/* Modals */}
      {canManage && uploadMode && (
        <OmrUploadModal
          key={exam.id}
          initialMode={uploadMode}
          examId={exam.id}
          totalQuestions={exam.total_questions}
          onCameraUpload={(sent, review) => {
            setFeedbackBanner(`Đã gửi ${sent} ảnh từ camera.${review ? ` Cần kiểm tra ${review} ảnh.` : ''}`);
            loadScans();
          }}
          onClose={() => setUploadMode(null)}
          onSuccess={() => {
            setFeedbackBanner('Đã tải lên ảnh bài thi.');
            loadScans();
          }}
        />
      )}

      <ZipGradeImportModal
        isOpen={isZipGradeOpen}
        examId={exam.id}
        onClose={() => setIsZipGradeOpen(false)}
        onSuccess={(result) => {
          setFeedbackBanner(
            `Đã nhập thành công ${result.imported_count} bài làm từ CSV ZipGrade.`
          );
          loadScans();
        }}
      />

      {resolveTargetScan ? (
        <OmrResolveModal
          isOpen={Boolean(resolveTargetScan)}
          scan={resolveTargetScan}
          examId={exam.id}
          variants={variants}
          onClose={() => setResolveTargetScan(null)}
          onSuccess={() => {
            setFeedbackBanner('Đã liên kết bài thi với thí sinh thành công.');
            loadScans();
          }}
        />
      ) : null}
    </div>
  );
}
