import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft, BarChart3, CheckCircle2, Files, NotebookPen, Printer, ScanLine, Users,
} from 'lucide-react';
import { ExamDetailHeader } from '../components/ExamDetailHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '../../../api/client';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import { useAuth } from '../../auth/AuthContext';
import { getSubjectsApi } from '../../catalog/catalog.api';
import type { Subject } from '../../catalog/types';
import { getQuestionTypesApi } from '../../questions/questions.api';
import type { QuestionType } from '../../questions/types';
import { ExamFormModal } from '../components/ExamFormModal';
import { ExamGenerateTab } from '../components/ExamGenerateTab';
import {
  ExamLifecycleModal,
  type ExamLifecycleActionType,
} from '../components/ExamLifecycleModal';
import { ExamMatrixAndRootTab } from '../components/ExamMatrixAndRootTab';
import { ExamParticipantsTab } from '../components/ExamParticipantsTab';
import { ExamPaperTab } from '@/features/omr/components/ExamPaperTab';
import { ExamOmrScansTab } from '@/features/omr/components/ExamOmrScansTab';
import {
  ExamTimingModal,
  type ExamTimingActionType,
} from '../components/ExamTimingModal';
import { ExamResultsTab } from '../../results/components/ExamResultsTab';
import {
  getExamByIdApi,
  getExamVariantsApi,
  getRootQuestionsApi,
} from '../exams.api';
import {
  type ExamMatrixRowInput,
  type ExamRecord,
  type ExamVariantSummary,
  type RootQuestionsResponse,
} from '../types';

const detailTabs = [
  { value: 'matrix', label: 'Soạn đề', icon: NotebookPen },
  { value: 'generate', label: 'Mã đề', icon: Files },
  { value: 'participants', label: 'Thí sinh', icon: Users },
  { value: 'paper', label: 'Tệp in', icon: Printer },
  { value: 'omr', label: 'Chấm OMR', icon: ScanLine },
  { value: 'results', label: 'Kết quả', icon: BarChart3 },
] as const;

function normalizeTabParam(raw: string | null) {
  return detailTabs.find((tab) => tab.value === raw)?.value ?? 'matrix';
}

export function ExamDetailPage() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user: currentUser } = useAuth();

  const variantsTabRef = useRef<HTMLButtonElement>(null);
  const activeTab = normalizeTabParam(searchParams.get('tab'));

  const [exam, setExam] = useState<ExamRecord | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([]);
  const [rootData, setRootData] = useState<RootQuestionsResponse | null>(null);
  const [variants, setVariants] = useState<ExamVariantSummary[]>([]);
  const [matrixRowsSnapshot, setMatrixRowsSnapshot] = useState<
    ExamMatrixRowInput[]
  >([]);

  const [failedSections, setFailedSections] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [lifecycleAction, setLifecycleAction] =
    useState<ExamLifecycleActionType | null>(null);
  const [timingAction, setTimingAction] =
    useState<ExamTimingActionType | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const loadExamWorkspace = useCallback(
    async (signal?: AbortSignal, options?: { silent?: boolean }) => {
      if (!examId) return;
      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        const examRes = await getExamByIdApi(examId, signal);
        if (signal?.aborted) return;
        setExam(examRes.data);

        // Fetch auxiliary data in parallel, non-blocking
        const [typesRes, rootRes, variantsRes, subjectsRes] =
          await Promise.allSettled([
            getQuestionTypesApi(signal),
            getRootQuestionsApi(examId, signal),
            getExamVariantsApi(examId, signal),
            getSubjectsApi({ page: 1, page_size: 100 }, signal),
          ]);

        if (signal?.aborted) return;
        const unavailable = [
          [typesRes, 'dạng câu hỏi'],
          [rootRes, 'đề gốc'],
          [variantsRes, 'mã đề'],
          [subjectsRes, 'môn học'],
        ] as const;
        setFailedSections(unavailable.flatMap(([result, label]) => result.status === 'rejected' ? [label] : []));
        if (typesRes.status === 'fulfilled') {
          setQuestionTypes(typesRes.value.data || []);
        }
        if (rootRes.status === 'fulfilled') {
          setRootData(rootRes.value.data || null);
        }
        if (variantsRes.status === 'fulfilled') {
          setVariants(variantsRes.value.data || []);
        }
        if (subjectsRes.status === 'fulfilled') {
          setSubjects(subjectsRes.value.data || []);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError' || signal?.aborted) return;
        setLoadError(err);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [examId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadExamWorkspace(controller.signal);
    return () => controller.abort();
  }, [loadExamWorkspace]);

  const handleTabChange = (nextTab: string) => {
    const normalized = normalizeTabParam(nextTab);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (normalized === 'matrix') {
          next.delete('tab');
        } else {
          next.set('tab', normalized);
        }
        return next;
      },
      { replace: true }
    );
  };

  const handleLifecycleSuccess = (
    action: ExamLifecycleActionType,
    updatedExam?: ExamRecord
  ) => {
    if (action === 'delete') {
      navigate('/exams', { replace: true });
      return;
    }

    if (updatedExam) {
      setExam(updatedExam);
    } else {
      loadExamWorkspace(undefined, { silent: true });
    }

    const msgMap: Record<Exclude<ExamLifecycleActionType, 'delete'>, string> = {
      publish: 'Đã phát hành kỳ thi thành công.',
      start: 'Kỳ thi đã chuyển sang trạng thái Đang diễn ra.',
      archive: 'Đã lưu trữ kỳ thi.',
      cancel: 'Kỳ thi đã được hủy.',
    };
    setFeedbackBanner(msgMap[action]);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  if (loadError || !exam) {
    return (
      <div className="space-y-4">
        <Link
          to="/exams"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
          <span>Quay lại danh sách kỳ thi</span>
        </Link>

        <Card className="border-semantic-error/30 bg-semantic-error-bg shadow-sm">
          <CardContent className="space-y-3 p-5">
            <div className="flex items-start gap-2.5 text-semantic-error dark:text-rose-300">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="text-sm font-semibold">
                  Không thể mở thông tin kỳ thi
                </h1>
                <p className="text-xs text-text-secondary">
                  {loadError instanceof ApiError
                    ? loadError.message
                    : 'Kỳ thi không tồn tại hoặc bạn không có quyền truy cập.'}
                </p>
                {loadError instanceof ApiError ? (
                  <TechnicalDetails
                    code={loadError.code}
                    traceId={loadError.traceId}
                  />
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate('/exams')}
                className="min-h-9 text-xs"
              >
                Về danh sách kỳ thi
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => loadExamWorkspace()}
                className="min-h-9 text-xs"
              >
                Thử lại
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const canManage =
    currentUser?.role === 'ADMIN' || exam.created_by === currentUser?.id;
  const isDraft = exam.status === 'DRAFT';
  const missingRoot = !rootData && failedSections.includes('đề gốc');
  const missingVariants = !variants.length && failedSections.includes('mã đề');
  const variantCount = variants.filter((variant) => !variant.is_root).length;

  return (
    <div className="space-y-5">
      <ExamDetailHeader
        exam={exam}
        canManage={canManage}
        refreshing={isRefreshing}
        onRefresh={() => loadExamWorkspace(undefined, { silent: true })}
        onEdit={() => setIsEditOpen(true)}
        onLifecycle={setLifecycleAction}
        onTiming={setTimingAction}
      />

      {failedSections.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-semantic-warning/30 bg-semantic-warning-bg px-4 py-2 text-xs text-semantic-warning">
          <span>Không tải được {failedSections.join(', ')}. Dữ liệu có thể chưa đầy đủ.</span>
          <Button size="sm" variant="outline" disabled={isRefreshing} onClick={() => loadExamWorkspace(undefined, { silent: true })}>
            Thử lại
          </Button>
        </div>
      )}

      {feedbackBanner ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-semantic-success/30 bg-semantic-success-bg px-4 py-2.5 text-xs font-medium text-semantic-success"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-[12px] font-semibold underline hover:opacity-80"
          >
            Đóng
          </button>
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <TabsList
          aria-label="Quản lý kỳ thi"
          className="grid w-full grid-cols-3 gap-0 rounded-xl border border-surface-border bg-surface-card p-0 shadow-sm sm:grid-cols-6"
        >
          {detailTabs.map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              ref={value === 'generate' ? variantsTabRef : undefined}
              value={value}
              className="group relative min-h-12 flex-col gap-1 rounded-lg px-1 py-1.5 text-xs text-text-secondary transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 hover:bg-surface-muted focus-visible:z-10 data-[state=active]:bg-semantic-info-bg data-[state=active]:font-semibold data-[state=active]:text-brand-700 data-[state=active]:shadow-none data-[state=active]:after:bg-brand-600 dark:data-[state=active]:text-brand-200 xl:flex-row xl:gap-2 xl:text-sm"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="inline-flex items-center gap-1.5">
                {value === 'matrix' && !isDraft ? 'Đề thi' : label}
                {value === 'generate' && variantCount > 0 && (
                  <span className="rounded bg-surface-muted px-1.5 text-[12px] tabular-nums group-data-[state=active]:bg-surface-card">
                    {variantCount}
                  </span>
                )}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="matrix">
          {!missingRoot && (
            <ExamMatrixAndRootTab
              exam={exam}
              isDraft={isDraft}
              questionTypes={questionTypes}
              rootData={rootData}
              onRootDataUpdated={(nextRoot) => setRootData(nextRoot)}
              onMatrixRowsChanged={setMatrixRowsSnapshot}
            />
          )}
        </TabsContent>

        <TabsContent value="generate">
          <ExamGenerateTab
            exam={exam}
            isDraft={isDraft}
            questionTypes={questionTypes}
            matrixRows={matrixRowsSnapshot}
            rootData={rootData}
            variants={variants}
            onGeneratedSuccess={async () => {
              await loadExamWorkspace(undefined, { silent: true });
            }}
          />
        </TabsContent>

        <TabsContent value="participants">
          <ExamParticipantsTab exam={exam} />
        </TabsContent>
        <TabsContent value="paper">
          {!missingVariants && (
            <ExamPaperTab
              onOpenVariants={() => variantsTabRef.current?.focus()}
              exam={exam}
              variants={variants}
              canManage={canManage}
              questionTypes={questionTypes}
              rootData={rootData}
            />
          )}
        </TabsContent>
        <TabsContent value="omr">
          <ExamOmrScansTab exam={exam} variants={variants} canManage={canManage} />
        </TabsContent>
        <TabsContent value="results">
          <ExamResultsTab exam={exam} canManage={canManage} onExamUpdated={setExam} />
        </TabsContent>
      </Tabs>

      <ExamFormModal
        isOpen={isEditOpen}
        exam={exam}
        subjects={subjects}
        onClose={() => setIsEditOpen(false)}
        onSuccess={(savedExam) => {
          setExam(savedExam);
          setFeedbackBanner('Đã cập nhật thông tin kỳ thi.');
        }}
      />

      <ExamLifecycleModal
        action={lifecycleAction}
        exam={exam}
        onClose={() => setLifecycleAction(null)}
        onSuccess={handleLifecycleSuccess}
      />

      {timingAction ? (
        <ExamTimingModal
          action={timingAction}
          exam={exam}
          onClose={() => setTimingAction(null)}
          onSuccess={(action, updatedExam) => {
            setExam((current) =>
              current ? { ...updatedExam, subjects: current.subjects } : updatedExam
            );
            setFeedbackBanner(
              action === 'end-early'
                ? 'Kỳ thi đã kết thúc sớm. Các bài đang làm đã được thu và chấm; kết quả chưa được công bố.'
                : 'Đã cập nhật giờ đóng kỳ thi.'
            );
          }}
        />
      ) : null}
    </div>
  );
}
