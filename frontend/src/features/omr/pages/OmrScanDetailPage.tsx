import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { PaginationFooter } from '@/components/ui/PaginationFooter';
import { TruncatedText } from '@/components/ui/Tooltip';
import { useAuth } from '@/features/auth/AuthContext';
import { getExamByIdApi, getExamVariantsApi } from '@/features/exams/exams.api';
import type { ExamRecord, ExamVariantSummary } from '@/features/exams/types';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Link2,
  Lock,
  RefreshCw,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  approveOmrScanApi,
  correctDetectedAnswerApi,
  getOmrScanDetailApi,
  rescanOmrScanApi,
} from '../omr.api';
import type {
  CorrectAnswerPayload,
  DetectedAnswerItem,
  OmrScanDetail,
} from '../types';
import { DetectedAnswerRow } from '../components/DetectedAnswerRow';
import { OmrImageViewer } from '../components/OmrImageViewer';
import { OmrResolveModal } from '../components/OmrResolveModal';
import {
  OmrApprovalBadge,
  OmrAssociationBadge,
  OmrProcessingBadge,
} from '../components/OmrStatusBadges';

type AnswerFilterType = 'ALL' | 'ATTENTION' | 'MULTIPLE' | 'BLANK' | 'CORRECTED';

export function OmrScanDetailPage() {
  const { examId, scanId } = useParams<{ examId: string; scanId: string }>();
  const { user: currentUser } = useAuth();

  const [exam, setExam] = useState<ExamRecord | null>(null);
  const [variants, setVariants] = useState<ExamVariantSummary[]>([]);
  const [scan, setScan] = useState<OmrScanDetail | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const [answerFilter, setAnswerFilter] = useState<AnswerFilterType>('ALL');
  const [answerPage, setAnswerPage] = useState(1);
  const answerPageSize = 10;
  const [isRescanning, setIsRescanning] = useState(false);
  const [isRescanConfirmOpen, setIsRescanConfirmOpen] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isResolveOpen, setIsResolveOpen] = useState(false);
  const rescanTriggerRef = useRef<HTMLButtonElement | null>(null);

  const canManage =
    currentUser?.role === 'ADMIN' ||
    (currentUser?.role === 'TEACHER' && Boolean(exam?.created_by && exam.created_by === currentUser.id));

  const loadScanData = useCallback(
    async (signal?: AbortSignal) => {
      if (!examId || !scanId) return;
      setIsLoading(true);
      setLoadError(null);

      try {
        const [examRes, variantsRes, scanRes] = await Promise.all([
          getExamByIdApi(examId, signal),
          getExamVariantsApi(examId, signal),
          getOmrScanDetailApi(scanId, signal),
        ]);

        if (signal?.aborted) return;

        if (scanRes.data.exam_id !== examId) {
          throw new Error('Bài quét OMR không thuộc kỳ thi này.');
        }

        setExam(examRes.data);
        setVariants(variantsRes.data || []);
        setScan(scanRes.data);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError' || signal?.aborted) return;
        setLoadError(err);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [examId, scanId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadScanData(controller.signal);
    return () => controller.abort();
  }, [loadScanData]);

  const executeRescan = async (overwriteManual: boolean) => {
    if (!scanId || !scan) return;
    setIsRescanning(true);
    setFeedbackBanner(null);
    setIsRescanConfirmOpen(false);
    try {
      const res = await rescanOmrScanApi(scanId, { overwrite_manual: overwriteManual });
      setScan(res.data);
      const msg = overwriteManual
        ? 'Đã quét lại ảnh và cập nhật lại toàn bộ đáp án từ nhận dạng mới.'
        : correctedCount > 0
        ? `Đã quét lại ảnh và giữ nguyên ${correctedCount} câu đã sửa tay.`
        : 'Đã quét lại và cập nhật nhận dạng đáp án thành công.';
      setFeedbackBanner({ type: 'success', message: msg });
    } catch (err: unknown) {
      setFeedbackBanner({
        type: 'error',
        message: (err as Error)?.message || 'Quét lại bài thi thất bại.',
      });
    } finally {
      setIsRescanning(false);
    }
  };

  // Handle Rescan click
  const handleRescan = async () => {
    if (!scanId || !scan) return;
    if (scan.has_source_image === false) {
      setFeedbackBanner({
        type: 'error',
        message: 'Bản ghi nhập từ CSV không có ảnh nguồn để nhận dạng lại.',
      });
      return;
    }
    if (scan.approval_status === 'APPROVED') {
      setFeedbackBanner({
        type: 'error',
        message: 'Bài thi đã được duyệt và tính điểm, không thể nhận dạng lại.',
      });
      return;
    }

    if (correctedCount > 0) {
      setIsRescanConfirmOpen(true);
      return;
    }

    await executeRescan(false);
  };

  // Handle Correct Answer
  const handleSaveCorrection = async (
    targetAnswer: DetectedAnswerItem,
    payload: CorrectAnswerPayload
  ) => {
    if (!scanId) return;
    const answerIdOrPos = targetAnswer.id || targetAnswer.question_position;
    await correctDetectedAnswerApi(scanId, answerIdOrPos, payload);

    // Refresh scan detail
    const res = await getOmrScanDetailApi(scanId);
    setScan(res.data);
    setFeedbackBanner({
      type: 'success',
      message: `Đã lưu sửa đổi câu ${targetAnswer.question_position}.`,
    });
  };

  // Handle Approve Scan & Trigger Final Grading
  const handleApprove = async () => {
    if (!scanId || !scan) return;
    if (scan.association_status !== 'LINKED') {
      setIsResolveOpen(true);
      return;
    }
    if (scan.data_inconsistency || allAnswers.length === 0) {
      setFeedbackBanner({
        type: 'error',
        message:
          scan.data_inconsistency ||
          'Dữ liệu đáp án chi tiết trong CSDL đang trống hoặc chưa đồng bộ. Không thể duyệt và chấm điểm.',
      });
      return;
    }

    setIsApproving(true);
    setFeedbackBanner(null);
    try {
      await approveOmrScanApi(scanId);
      const updated = await getOmrScanDetailApi(scanId);
      setScan(updated.data);
      setFeedbackBanner({
        type: 'success',
        message: 'Đã duyệt và chấm điểm thành công bài thi OMR.',
      });
    } catch (err: unknown) {
      setFeedbackBanner({
        type: 'error',
        message: (err as Error)?.message || 'Duyệt bài thi thất bại.',
      });
    } finally {
      setIsApproving(false);
    }
  };

  // Answers statistics & filtering
  const allAnswers = useMemo(() => scan?.detected_answers || [], [scan?.detected_answers]);

  const isAnswerNeedingAttention = (a: DetectedAnswerItem) =>
    !a.manually_corrected &&
    (a.detection_status === 'MULTIPLE' ||
      a.detection_status === 'AMBIGUOUS' ||
      (a.confidence ?? 1) < 0.7);

  const attentionCount = useMemo(() => {
    return allAnswers.filter(isAnswerNeedingAttention).length;
  }, [allAnswers]);

  const multipleCount = useMemo(() => {
    return allAnswers.filter((a) => a.detection_status === 'MULTIPLE').length;
  }, [allAnswers]);

  const blankCount = useMemo(() => {
    return allAnswers.filter((a) => a.detection_status === 'BLANK').length;
  }, [allAnswers]);

  const correctedCount = useMemo(() => {
    return allAnswers.filter((a) => a.manually_corrected).length;
  }, [allAnswers]);

  const filteredAnswers = useMemo(() => {
    switch (answerFilter) {
      case 'ATTENTION':
        return allAnswers.filter(isAnswerNeedingAttention);
      case 'MULTIPLE':
        return allAnswers.filter((a) => a.detection_status === 'MULTIPLE');
      case 'BLANK':
        return allAnswers.filter((a) => a.detection_status === 'BLANK');
      case 'CORRECTED':
        return allAnswers.filter((a) => a.manually_corrected);
      case 'ALL':
      default:
        return allAnswers;
    }
  }, [allAnswers, answerFilter]);

  if (isLoading || (!scan && !loadError)) {
    return (
      <div className="space-y-4 p-4 max-w-7xl mx-auto">
        <Skeleton className="min-h-9 w-64" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Skeleton className="lg:col-span-6 h-[500px]" />
          <Skeleton className="lg:col-span-6 h-[500px]" />
        </div>
      </div>
    );
  }

  if (loadError || !scan || !exam) {
    return (
      <div className="p-6 max-w-2xl mx-auto space-y-4">
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-semantic-danger/30 bg-semantic-danger-bg p-3 text-xs text-semantic-danger font-medium"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5" />
          <span>{((loadError as Error)?.message) || 'Không thể tải thông tin bài thi OMR hoặc bài quét không tồn tại.'}</span>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={`/exams/${examId}?tab=omr`}>
            <ArrowLeft className="mr-1.5 size-6" />
            <span>Quay lại kỳ thi</span>
          </Link>
        </Button>
      </div>
    );
  }

  const participant = scan.submissions?.participants;
  const candidateName =
    participant?.full_name_snapshot ||
    participant?.users?.full_name ||
    (scan.association_status === 'LINKED' && (participant?.student_code || scan.observed_student_code)
      ? `Thí sinh ${participant?.student_code || scan.observed_student_code}`
      : null);
  const resolvedVariantCode = scan.submissions?.exam_variants?.variant_code;
  const grades = scan.submissions?.grades;
  const rawScore = scan.submissions?.raw_score;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Link
            to={`/exams/${exam.id}?tab=omr`}
            className="flex min-w-0 max-w-full items-center gap-2 text-xs font-medium text-text-secondary hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
            <TruncatedText text={exam.name} className="min-w-0" />
          </Link>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Kiểm tra bài thi OMR
          </h1>
        </div>

        {/* Header Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {scan.has_source_image === false ? null : scan.approval_status === 'APPROVED' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              className="min-h-11 gap-2 rounded-full px-4 text-sm font-semibold opacity-60 cursor-not-allowed"
              title="Bài thi đã được duyệt và tính điểm, không thể nhận dạng lại"
            >
              <RefreshCw className="size-5" />
              <span>Đã duyệt (khóa quét lại)</span>
            </Button>
          ) : (
            <Button
              ref={rescanTriggerRef}
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRescan}
              disabled={isRescanning}
              className="min-h-11 gap-2 rounded-full px-4 text-sm font-semibold"
              title="Chạy lại thuật toán nhận dạng OMR cho ảnh này"
            >
              <RefreshCw className={cn('size-5', isRescanning && 'animate-spin')} />
              <span>{isRescanning ? 'Đang quét lại...' : 'Quét lại ảnh'}</span>
            </Button>
          )}

          {canManage && scan.association_status !== 'LINKED' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsResolveOpen(true)}
              className="min-h-9 gap-1.5 text-xs font-semibold text-brand hover:text-brand dark:text-brand-300 dark:hover:text-brand-200"
            >
              <Link2 className="size-5" />
              <span>Liên kết thí sinh</span>
            </Button>
          ) : null}

          {canManage && scan.approval_status !== 'APPROVED' ? (
            <Button
              type="button"
              size="sm"
              onClick={handleApprove}
              disabled={
                isApproving ||
                Boolean(scan.data_inconsistency) ||
                (scan.association_status === 'LINKED' && allAnswers.length === 0)
              }
              className="min-h-9 gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              <CheckCircle2 className="size-5" />
              <span>{isApproving ? 'Đang chấm điểm...' : 'Duyệt & Chấm điểm'}</span>
            </Button>
          ) : (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-400 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <CheckCircle2 className="size-5" />
              <span>Bài thi đã được duyệt</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Data Inconsistency Guard Alert */}
      {scan.data_inconsistency || (scan.association_status === 'LINKED' && allAnswers.length === 0) ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <div className="space-y-0.5">
            <div className="font-semibold">Phát hiện dữ liệu đáp án không đồng bộ</div>
            <div>
              {scan.data_inconsistency ||
                'Bài làm đã liên kết thí sinh nhưng bảng đáp án chi tiết trong hệ thống đang trống. Vui lòng thử quét lại ảnh hoặc liên hệ quản trị viên.'}
            </div>
          </div>
        </div>
      ) : null}

      {/* Feedback Banner */}
      {feedbackBanner ? (
        <div
          role={feedbackBanner.type === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium',
            feedbackBanner.type === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
              : feedbackBanner.type === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
          )}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'error' ? (
              <AlertCircle className="size-6 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : (
              <CheckCircle2 className="size-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-[12px] font-semibold underline"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {/* Main 2-Column Responsive Workspace */}
      <div className={cn('grid grid-cols-1 items-start gap-4', scan.has_source_image !== false && scan.image_url && 'lg:grid-cols-2')}>
        {/* Left Column: OMR Image Viewer */}
        <div className="min-w-0 space-y-3">
          <OmrImageViewer
            key={scan.id}
            imageUrl={scan.image_url}
            marks={scan.recognition_payload?.marks}
            hasSourceImage={scan.has_source_image !== false}
            isCsvImport={scan.has_source_image === false}
            title={`SBD ${scan.observed_student_code || '—'} — Mã đề ${scan.observed_variant_code || '—'}`}
          />
        </div>

        {/* Right Column: Identity, Score & Detected Answers */}
        <div className="min-w-0 space-y-4">
          {/* Identity & Status Card */}
          <Card>
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-semibold flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <User className="size-6 shrink-0 text-brand dark:text-brand-400" />
                  <span>Thí sinh và kết quả chấm</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <OmrProcessingBadge status={scan.processing_status} className="whitespace-nowrap" />
                  <OmrAssociationBadge status={scan.association_status} className="whitespace-nowrap" />
                  <OmrApprovalBadge status={scan.approval_status} className="whitespace-nowrap" />
                </div>
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 border-b border-surface-border pb-3">
                <div>
                  <span className="text-text-secondary block text-[12px]">SBD nhận dạng:</span>
                  <strong className="text-sm font-bold text-text-primary tabular-nums">
                    {scan.observed_student_code || '(Không rõ)'}
                  </strong>
                </div>

                <div>
                  <span className="text-text-secondary block text-[12px]">Mã đề nhận dạng:</span>
                  <strong className="text-sm font-bold text-text-primary tabular-nums">
                    {scan.observed_variant_code ? `Mã ${scan.observed_variant_code}` : '(Không rõ)'}
                  </strong>
                </div>

                <div>
                  <span className="text-text-secondary block text-[12px]">Độ nét ảnh quét:</span>
                  <span className="font-semibold text-text-primary tabular-nums">
                    {(() => {
                      const rawQuality = (scan.recognition_payload as { quality?: { sharpness_score?: number } } | null)?.quality?.sharpness_score;
                      if (typeof rawQuality === 'number' && !Number.isNaN(rawQuality)) {
                        return `${rawQuality.toFixed(1)}%`;
                      }
                      if (scan.sharpness_score !== undefined && scan.sharpness_score !== null) {
                        const pct = scan.sharpness_score <= 1 ? scan.sharpness_score * 100 : scan.sharpness_score;
                        return `${Math.round(pct)}%`;
                      }
                      return '--';
                    })()}
                  </span>
                </div>
              </div>

              {/* Linked Candidate info */}
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="text-text-secondary block text-[12px]">Hồ sơ thí sinh liên kết:</span>
                  {scan.association_status === 'LINKED' && participant ? (
                    <div>
                      <div className="font-semibold text-text-primary text-xs">
                        {candidateName} ({participant.student_code || 'SBD trống'})
                      </div>
                      <div className="text-[12px] text-text-secondary">
                        Mã đề thi liên kết: <strong>{resolvedVariantCode ? `Mã ${resolvedVariantCode}` : 'Chưa gán'}</strong>
                      </div>
                      <div className="mt-1 text-[12px] text-text-secondary">
                        Liên kết thí sinh đã được khóa cố định theo bài nộp để đảm bảo tính toàn vẹn chấm điểm.
                      </div>
                    </div>
                  ) : (
                    <div className="text-amber-700 dark:text-amber-400 font-medium text-[12px] flex items-center gap-1">
                      <AlertCircle className="size-5 shrink-0" />
                      <span>Chưa liên kết với thí sinh trong danh sách phòng thi.</span>
                    </div>
                  )}
                </div>

                {scan.association_status === 'LINKED' ? (
                  <Badge
                    variant="outline"
                    className="min-h-10 h-auto py-1 shrink-0 gap-1 border-surface-border bg-surface-muted px-2 text-[12px] font-medium text-text-secondary whitespace-nowrap"
                    title="Không thể đổi liên kết sau khi phiếu thi đã gắn bài nộp"
                  >
                    <Lock className="size-3" />
                    <span>Liên kết đã khóa</span>
                  </Badge>
                ) : canManage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsResolveOpen(true)}
                    className="min-h-10 h-auto py-1 shrink-0 text-[12px] font-medium"
                  >
                    Liên kết ngay
                  </Button>
                ) : null}
              </div>

              {/* Binding note */}
              {scan.binding_note ? (
                <div className="text-[12px] text-text-secondary bg-surface-muted/40 p-2 rounded border border-surface-border">
                  Ghi chú liên kết: <span className="font-medium text-text-primary">{scan.binding_note}</span>
                </div>
              ) : null}

              {/* Graded Summary */}
              {grades || rawScore !== undefined ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200 text-xs">
                      Kết quả chấm điểm:
                    </span>
                    <span className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {(grades?.total_score ?? rawScore ?? 0).toFixed(2)} điểm
                    </span>
                  </div>

                  {grades ? (
                    <div className="grid grid-cols-3 gap-2 text-center text-[12px] font-medium">
                      <div className="rounded bg-emerald-100/60 dark:bg-emerald-900/40 py-1 text-emerald-800 dark:text-emerald-200">
                        Đúng: <strong className="tabular-nums">{grades.correct_count ?? '--'}</strong>
                      </div>
                      <div className="rounded bg-rose-100/60 dark:bg-rose-900/40 py-1 text-rose-800 dark:text-rose-200">
                        Sai: <strong className="tabular-nums">{grades.wrong_count ?? '--'}</strong>
                      </div>
                      <div className="rounded bg-amber-100/60 dark:bg-amber-900/40 py-1 text-amber-800 dark:text-amber-200">
                        Bỏ trống: <strong className="tabular-nums">{grades.blank_count ?? '--'}</strong>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Detected Answers Card */}
          <Card>
            <CardHeader className="border-b border-surface-border pb-0">
              <CardTitle className="flex items-center justify-between text-sm font-semibold">
                <span>Đáp án nhận dạng ({allAnswers.length} câu)</span>
                <span className="text-xs font-normal text-text-secondary tabular-nums">
                  Đã sửa tay: {correctedCount}
                </span>
              </CardTitle>

              {/* Single-row Underline Filter Tabs */}
              <div
                role="group"
                aria-label="Lọc danh sách đáp án"
                className="-mb-px mt-3 flex items-center gap-2.5 overflow-x-auto xl:gap-3.5"
              >
                {(
                  [
                    { key: 'ALL', label: 'Tất cả', count: allAnswers.length },
                    {
                      key: 'ATTENTION',
                      label: 'Cần kiểm tra',
                      count: attentionCount,
                      tone: 'warning',
                    },
                    {
                      key: 'MULTIPLE',
                      label: 'Tô nhiều ô',
                      count: multipleCount,
                      tone: 'error',
                    },
                    { key: 'BLANK', label: 'Bỏ trống', count: blankCount },
                    {
                      key: 'CORRECTED',
                      label: 'Đã sửa tay',
                      count: correctedCount,
                    },
                  ] as const
                ).map((item) => {
                  const isActive = answerFilter === item.key;
                  const countClass =
                    'tone' in item && item.count > 0
                      ? item.tone === 'warning'
                        ? 'bg-semantic-warning-bg text-semantic-warning'
                        : 'bg-semantic-error-bg text-semantic-error'
                      : isActive
                        ? 'bg-semantic-info-bg text-brand-700 dark:text-brand-200'
                        : 'bg-surface-muted/80 text-text-muted';

                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setAnswerFilter(item.key);
                        setAnswerPage(1);
                      }}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'border-brand-600 font-semibold text-brand-700 dark:border-brand-400 dark:text-brand-300'
                          : 'border-transparent font-medium text-text-secondary hover:border-surface-border hover:text-text-primary'
                      )}
                    >
                      <span>{item.label}</span>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums',
                          countClass
                        )}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              {filteredAnswers.length === 0 ? (
                <div className="py-8 text-center text-xs text-text-secondary">
                  Không có câu hỏi nào theo bộ lọc này.
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {filteredAnswers
                      .slice(
                        (Math.min(answerPage, Math.max(1, Math.ceil(filteredAnswers.length / answerPageSize))) - 1) * answerPageSize,
                        Math.min(answerPage, Math.max(1, Math.ceil(filteredAnswers.length / answerPageSize))) * answerPageSize
                      )
                      .map((ans) => (
                        <DetectedAnswerRow
                          key={ans.id || ans.question_position}
                          answer={ans}
                          canEdit={canManage && scan.approval_status !== 'APPROVED'}
                          onSaveCorrection={handleSaveCorrection}
                        />
                      ))}
                  </div>
                  <div className="mt-4">
                    <PaginationFooter
                      compact
                      page={Math.min(answerPage, Math.max(1, Math.ceil(filteredAnswers.length / answerPageSize)))}
                      pageSize={answerPageSize}
                      meta={{
                        page: Math.min(answerPage, Math.max(1, Math.ceil(filteredAnswers.length / answerPageSize))),
                        page_size: answerPageSize,
                        total_items: filteredAnswers.length,
                        total_pages: Math.max(1, Math.ceil(filteredAnswers.length / answerPageSize)),
                      }}
                      itemLabel="câu hỏi"
                      onPageChange={setAnswerPage}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Resolve Modal */}
      {isResolveOpen ? (
        <OmrResolveModal
          isOpen={isResolveOpen}
          scan={scan}
          examId={exam.id}
          variants={variants}
          onClose={() => setIsResolveOpen(false)}
          onSuccess={(updatedScan) => {
            setScan(updatedScan);
            setFeedbackBanner({
              type: 'success',
              message: 'Đã cập nhật liên kết thí sinh thành công.',
            });
          }}
        />
      ) : null}

      {/* Rescan Confirmation Dialog when Manual Corrections Exist */}
      <AlertDialog open={isRescanConfirmOpen} onOpenChange={setIsRescanConfirmOpen}>
        <AlertDialogContent
          className="max-w-2xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            rescanTriggerRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận quét lại ảnh phiếu làm bài</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-xs leading-relaxed text-text-secondary">
                <p>
                  Phiếu OMR này hiện có <strong className="text-text-primary">{correctedCount} câu đã được sửa tay</strong>.
                </p>
                <p>
                  Bạn có thể quét lại để cập nhật các câu chưa sửa và giữ nguyên kết quả đã sửa tay, hoặc thay thế toàn bộ bằng kết quả nhận dạng mới.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <AlertDialogCancel disabled={isRescanning} className="text-xs min-h-11 h-auto py-1.5">
              Hủy bỏ
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isRescanning}
              onClick={() => executeRescan(true)}
              className="text-xs min-h-11 h-auto py-1.5"
            >
              Quét lại &amp; xóa sửa tay
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isRescanning}
              onClick={() => executeRescan(false)}
              className="text-xs min-h-9 font-semibold"
            >
              Giữ {correctedCount} câu sửa tay &amp; quét lại
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
