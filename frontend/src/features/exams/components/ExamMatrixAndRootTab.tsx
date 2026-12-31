import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCheck,
  Divide,
  FilePlus2,
  Layers,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Card,
  CardContent,
  CardHeader,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tooltip, TruncatedText } from '@/components/ui/Tooltip';
import { ExamMatrixRow } from './ExamMatrixRow';
import { ExamPaginationFooter } from './ExamPaginationFooter';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError } from '../../../api/client';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import {
  getChaptersBySubjectApi,
  getLessonsByChapterApi,
} from '../../catalog/catalog.api';
import type { Chapter, Lesson } from '../../catalog/types';
import {
  DIFFICULTY_LABELS,
  KIND_LABELS,
  type QuestionDifficulty,
  type QuestionRecord,
  type QuestionType,
} from '../../questions/types';
import {
  generateDraftRootFromMatrixApi,
  getExamMatrixAvailabilityApi,
  replaceExamMatrixApi,
  replaceRootQuestionsApi,
  validateExamMatrixApi,
} from '../exams.api';
import { useAuth } from '../../auth/AuthContext';
import {
  buildAndExpandMatrixPayload,
  computeEvenScorePerQuestion,
  countAvailableForMatrixRow,
  createMatrixRowId,
  evaluateTopicWarnings,
  generateQuickMatrixRows,
  getPreferredDefaultQuestionTypeId,
  type MatrixRowDraft,
  type QuickMatrixDifficultyPreset,
  type QuickMatrixScope,
} from '../matrixHelpers';
import type {
  ExamMatrixRowInput,
  ExamRecord,
  MatrixAvailabilityResponse,
  MatrixValidationResult,
  RootQuestionItem,
  RootQuestionsResponse,
} from '../types';
import {
  formatScore,
  readDraftSession,
  writeDraftSession,
} from '../utils';
import { RootQuestionPickerModal } from './RootQuestionPickerModal';

interface RootItemDraft {
  question_id: string;
  type_id: string;
  difficulty_level: QuestionDifficulty;
  lesson_id: string | null;
  topic_tag: string | null;
  content: string;
  score: string;
}

interface ExamMatrixAndRootTabProps {
  exam: ExamRecord;
  isDraft: boolean;
  questionTypes: QuestionType[];
  rootData: RootQuestionsResponse | null;
  onRootDataUpdated: (nextRoot: RootQuestionsResponse) => void;
  onMatrixRowsChanged: (rows: ExamMatrixRowInput[]) => void;
}

function makeMatrixDraftKey(userId: string | undefined, examId: string): string {
  return `olms_exam_matrix_${userId || 'anon'}_${examId}`;
}

function makeRootDraftKey(userId: string | undefined, examId: string): string {
  return `olms_exam_root_${userId || 'anon'}_${examId}`;
}

function mapRootItemsToDraft(items: RootQuestionItem[]): RootItemDraft[] {
  return items.map((item) => ({
    question_id: item.question_id,
    type_id: item.type_id,
    difficulty_level: item.difficulty_level,
    lesson_id: item.lesson_id,
    topic_tag: item.topic_tag,
    content: item.content,
    score: String(item.score),
  }));
}

function ExamTotals({ exam, questions, score }: {
  exam: ExamRecord;
  questions: number;
  score: number;
}) {
  const totals = [
    { unit: 'câu', value: questions, target: exam.total_questions },
    { unit: 'điểm', value: score, target: exam.total_score },
  ];
  return (
    <div className="flex flex-wrap gap-3 text-xs tabular-nums">
      {totals.map(({ unit, value, target }) => {
        const complete = Math.abs(value - target) < 0.01;
        const over = value > target && !complete;
        return (
          <div key={unit} className="min-w-28 flex-1 space-y-1.5">
            <div className="flex items-center gap-1 text-text-secondary">
              <span className="font-semibold text-text-primary">{formatScore(value)}</span> / {formatScore(target)} {unit}
              {complete && <CheckCircle2 className="size-4 text-semantic-success" aria-label="Đã đủ" />}
              {over && <AlertCircle className="size-4 text-semantic-error dark:text-rose-300" aria-label="Vượt mục tiêu" />}
            </div>
            <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-surface-border">
              <div className={`h-full ${over ? 'bg-semantic-error' : complete ? 'bg-semantic-success' : 'bg-brand-600'}`}
                style={{ width: `${Math.min(100, value * 100 / target)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ExamMatrixAndRootTab({
  exam,
  isDraft,
  questionTypes,
  rootData,
  onRootDataUpdated,
  onMatrixRowsChanged,
}: ExamMatrixAndRootTabProps) {
  const { user } = useAuth();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessonsByChapter, setLessonsByChapter] = useState<
    Record<string, Lesson[]>
  >({});

  const [matrixRows, setMatrixRows] = useState<MatrixRowDraft[]>([]);
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [matrixSaving, setMatrixSaving] = useState(false);
  const [matrixValidating, setMatrixValidating] = useState(false);
  const [matrixResult, setMatrixResult] =
    useState<MatrixValidationResult | null>(null);
  const [matrixError, setMatrixError] = useState<unknown>(null);
  const [matrixSuccessMsg, setMatrixSuccessMsg] = useState<string | null>(null);

  const [availability, setAvailability] =
    useState<MatrixAvailabilityResponse | null>(null);
  const [lastExpandedSourceMap, setLastExpandedSourceMap] = useState<number[]>(
    []
  );
  const [showQuickBuilder, setShowQuickBuilder] = useState(false);
  const [quickScope, setQuickScope] = useState<QuickMatrixScope>('ALL_SUBJECT');
  const [quickDifficulty, setQuickDifficulty] =
    useState<QuickMatrixDifficultyPreset>('STANDARD');
  const [quickTypeId, setQuickTypeId] = useState<string>('ALL');

  const [strictTopicBalance, setStrictTopicBalance] = useState(false);
  const [preventDuplicateTopic, setPreventDuplicateTopic] = useState(false);
  const [isDrawingRoot, setIsDrawingRoot] = useState(false);

  const [rootItems, setRootItems] = useState<RootItemDraft[]>([]);
  const [rootPage, setRootPage] = useState(1);
  const [rootPageSize, setRootPageSize] = useState(10);
  const [rootSaving, setRootSaving] = useState(false);
  const [isRootDirty, setIsRootDirty] = useState(false);
  const [rootError, setRootError] = useState<unknown>(null);
  const [rootSuccessMsg, setRootSuccessMsg] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  // Load chapters & live question availability of exam.subject_id
  useEffect(() => {
    if (!isDraft) return;
    const controller = new AbortController();
    getChaptersBySubjectApi(exam.subject_id, controller.signal)
      .then((res) => {
        setChapters(res.data || []);
      })
      .catch(() => {
        setChapters([]);
      });

    getExamMatrixAvailabilityApi(exam.id, controller.signal)
      .then((res) => {
        setAvailability(res.data || null);
      })
      .catch(() => {
        setAvailability(null);
      });

    return () => controller.abort();
  }, [exam.id, exam.subject_id, isDraft]);

  // Initialize matrix draft rows from sessionStorage or starter defaults
  useEffect(() => {
    if (!isDraft) return;
    const saved = readDraftSession<MatrixRowDraft[] | null>(
      makeMatrixDraftKey(user?.id, exam.id),
      null
    );
    if (saved && saved.length > 0) {
      setMatrixRows(saved);
      return;
    }

    if (questionTypes.length > 0) {
      const defaultScorePerQ = computeEvenScorePerQuestion(
        exam.total_score,
        exam.total_questions
      );
      const starter: MatrixRowDraft[] = [
        {
          localId: createMatrixRowId(),
          chapter_id: '',
          lesson_id: '',
          question_type_id:
            questionTypes.length > 1 ? 'ALL' : questionTypes[0].id,
          difficulty_level: 'ALL',
          num_questions: String(exam.total_questions),
          score_per_question: String(defaultScorePerQ),
          max_questions_per_topic: '2',
        },
      ];
      setMatrixRows(starter);
    }
  }, [user?.id, exam.id, exam.total_questions, exam.total_score, questionTypes, isDraft]);

  // Sync root items when rootData arrives or restore draft
  useEffect(() => {
    const saved = readDraftSession<RootItemDraft[] | null>(
      makeRootDraftKey(user?.id, exam.id),
      null
    );
    if (isDraft && saved && saved.length > 0) {
      setRootItems(saved);
      setIsRootDirty(true);
      return;
    }
    if (rootData?.items) {
      setRootItems(mapRootItemsToDraft(rootData.items));
      setIsRootDirty(false);
    }
  }, [user?.id, exam.id, rootData, isDraft]);

  // Persist root draft when rootItems change
  useEffect(() => {
    if (isDraft && isRootDirty) {
      writeDraftSession(makeRootDraftKey(user?.id, exam.id), rootItems);
    }
  }, [user?.id, exam.id, rootItems, isRootDirty, isDraft]);

  // Preload lessons for selected chapters in matrixRows
  useEffect(() => {
    const missingChapterIds = Array.from(
      new Set(
        matrixRows
          .map((row) => row.chapter_id)
          .filter((cid) => Boolean(cid) && !lessonsByChapter[cid])
      )
    );
    if (missingChapterIds.length === 0) return;

    missingChapterIds.forEach((cid) => {
      getLessonsByChapterApi(cid)
        .then((res) => {
          setLessonsByChapter((prev) => ({ ...prev, [cid]: res.data || [] }));
        })
        .catch(() => {
          setLessonsByChapter((prev) => ({ ...prev, [cid]: [] }));
        });
    });
  }, [matrixRows, lessonsByChapter]);

  // Persist matrix draft + notify parent of configured type IDs
  useEffect(() => {
    if (!isDraft) return;
    if (matrixRows.length > 0) {
      writeDraftSession(makeMatrixDraftKey(user?.id, exam.id), matrixRows);
    }
    const expanded = buildAndExpandMatrixPayload(
      matrixRows,
      availability?.buckets ?? null
    );
    if (typeof expanded !== 'string') {
      onMatrixRowsChanged(expanded.rows);
      return;
    }
    const concreteRows: ExamMatrixRowInput[] = matrixRows
      .filter(
        (r) =>
          Boolean(r.question_type_id) &&
          r.question_type_id !== 'ALL' &&
          r.difficulty_level !== 'ALL'
      )
      .map((r) => ({
        chapter_id: r.chapter_id || null,
        lesson_id: r.lesson_id || null,
        question_type_id: r.question_type_id,
        difficulty_level: r.difficulty_level as QuestionDifficulty,
        num_questions: Number.parseInt(r.num_questions, 10) || 0,
        score_per_question: Number.parseFloat(r.score_per_question) || 0,
        max_questions_per_topic: r.max_questions_per_topic.trim()
          ? Number.parseInt(r.max_questions_per_topic, 10)
          : null,
      }));
    onMatrixRowsChanged(concreteRows);
  }, [exam.id, matrixRows, availability, onMatrixRowsChanged, user?.id, isDraft]);

  const matrixTotals = matrixRows.reduce(
    (acc, row) => {
      const count = Number.parseInt(row.num_questions, 10);
      const score = Number.parseFloat(row.score_per_question);
      const validCount = Number.isFinite(count) && count > 0 ? count : 0;
      const validScore = Number.isFinite(score) && score > 0 ? score : 0;
      return {
        questions: acc.questions + validCount,
        score: acc.score + validCount * validScore,
      };
    },
    { questions: 0, score: 0 }
  );

  const updateMatrixRow = (
    localId: string,
    patch: Partial<MatrixRowDraft>
  ) => {
    setMatrixRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row))
    );
    setMatrixDirty(true);
    setMatrixSuccessMsg(null);
  };

  const handleAddMatrixRow = () => {
    const remainingQ = Math.max(1, exam.total_questions - matrixTotals.questions);
    const defaultScore =
      matrixRows[0]?.score_per_question ||
      String(
        computeEvenScorePerQuestion(exam.total_score, exam.total_questions)
      );
    setMatrixRows((prev) => [
      ...prev,
      {
        localId: createMatrixRowId(),
        chapter_id: '',
        lesson_id: '',
        question_type_id: getPreferredDefaultQuestionTypeId(questionTypes),
        difficulty_level: 'ALL',
        num_questions: String(remainingQ),
        score_per_question: defaultScore,
        max_questions_per_topic: '2',
      },
    ]);
    setMatrixDirty(true);
    setMatrixSuccessMsg(null);
  };

  const handleDistributeMatrixScoresEvenly = () => {
    setMatrixError(null);
    setMatrixSuccessMsg(null);
    const totalQ = matrixTotals.questions;
    if (totalQ <= 0) {
      setMatrixError(
        new Error('Cần có ít nhất 1 câu hỏi trong ma trận để chia đều điểm.')
      );
      return;
    }
    const evenScore = computeEvenScorePerQuestion(exam.total_score, totalQ);
    setMatrixRows((prev) =>
      prev.map((row) => ({
        ...row,
        score_per_question: String(evenScore),
      }))
    );
    setMatrixDirty(true);
    setMatrixSuccessMsg(
      `Đã chia đều ${formatScore(evenScore)} điểm/câu cho ${totalQ} câu hỏi.`
    );
  };

  const handleApplyQuickMatrix = () => {
    setMatrixError(null);
    setMatrixSuccessMsg(null);
    if (!availability) {
      setMatrixError(
        new Error(
          'Đang tải dữ liệu ngân hàng câu hỏi. Vui lòng thử lại sau giây lát.'
        )
      );
      return;
    }
    const generated = generateQuickMatrixRows({
      totalQuestions: exam.total_questions,
      totalScore: exam.total_score,
      scope: quickScope,
      difficultyPreset: quickDifficulty,
      questionTypeId: quickTypeId,
      buckets: availability.buckets,
      chapterOrder: chapters.map((c) => c.id),
    });
    setMatrixRows(generated);
    setMatrixDirty(true);
    setMatrixResult(null);
    setShowQuickBuilder(false);
    setMatrixSuccessMsg(
      `Đã tạo nhanh ma trận gồm ${generated.length} dòng (${exam.total_questions} câu — ${formatScore(exam.total_score)} điểm).`
    );
  };

  const handleRemoveMatrixRow = (localId: string) => {
    setMatrixRows((prev) => prev.filter((row) => row.localId !== localId));
    setMatrixDirty(true);
    setMatrixSuccessMsg(null);
  };

  const handleSaveMatrix = async (): Promise<boolean> => {
    setMatrixError(null);
    setMatrixSuccessMsg(null);

    const expanded = buildAndExpandMatrixPayload(
      matrixRows,
      availability?.buckets ?? null
    );
    if (typeof expanded === 'string') {
      setMatrixError(new Error(expanded));
      return false;
    }

    setMatrixSaving(true);
    try {
      await replaceExamMatrixApi(exam.id, expanded.rows);
      setLastExpandedSourceMap(expanded.sourceRowIndices);
      setMatrixDirty(false);
      setMatrixSuccessMsg(
        'Đã lưu ma trận. Chọn "Kiểm tra ma trận" để đối chiếu với ngân hàng câu hỏi.'
      );
      return true;
    } catch (err) {
      setMatrixError(err);
      return false;
    } finally {
      setMatrixSaving(false);
    }
  };

  const handleValidateMatrix = async () => {
    setMatrixError(null);
    setMatrixSuccessMsg(null);

    if (isDraft && matrixDirty) {
      const savedOk = await handleSaveMatrix();
      if (!savedOk) return;
    }

    setMatrixValidating(true);
    try {
      const res = await validateExamMatrixApi(exam.id, {
        strict_topic_balance: strictTopicBalance,
        prevent_duplicate_topic: preventDuplicateTopic,
      });
      const result = res.data;
      if (result.issues && lastExpandedSourceMap.length > 0) {
        result.issues = result.issues.map((issue) => {
          if (
            typeof issue.row_index === 'number' &&
            lastExpandedSourceMap[issue.row_index] !== undefined
          ) {
            return {
              ...issue,
              row_index: lastExpandedSourceMap[issue.row_index],
            };
          }
          return issue;
        });
      }
      setMatrixResult(result);
    } catch (err) {
      setMatrixError(err);
    } finally {
      setMatrixValidating(false);
    }
  };

  const handleDrawRootFromMatrix = async () => {
    setMatrixError(null);
    setMatrixSuccessMsg(null);
    setRootError(null);

    if (isDraft && matrixDirty) {
      const savedOk = await handleSaveMatrix();
      if (!savedOk) return;
    }

    setIsDrawingRoot(true);
    try {
      const res = await generateDraftRootFromMatrixApi(exam.id, {
        strict_topic_balance: strictTopicBalance,
        prevent_duplicate_topic: preventDuplicateTopic,
      });
      onRootDataUpdated(res.data);
      sessionStorage.removeItem(makeRootDraftKey(user?.id, exam.id));
      setIsRootDirty(false);
      setRootSuccessMsg(
        `Đã rút ${res.data.items.length} câu. Kiểm tra đề gốc trước khi tạo mã đề.`
      );
    } catch (err) {
      setMatrixError(err);
    } finally {
      setIsDrawingRoot(false);
    }
  };

  // Root editor calculations & handlers
  const rootTotals = rootItems.reduce(
    (acc, item) => {
      const score = Number.parseFloat(item.score);
      return {
        count: acc.count + 1,
        score: acc.score + (Number.isFinite(score) && score > 0 ? score : 0),
      };
    },
    { count: 0, score: 0 }
  );

  const handleAddPickedQuestions = (picked: QuestionRecord[]) => {
    const avgScore =
      Math.round((exam.total_score / Math.max(1, exam.total_questions)) * 100) /
      100;
    setRootItems((prev) => {
      const existing = new Set(prev.map((i) => i.question_id));
      const appended: RootItemDraft[] = picked
        .filter((q) => !existing.has(q.id))
        .map((q) => ({
          question_id: q.id,
          type_id: q.type_id,
          difficulty_level: q.difficulty_level,
          lesson_id: q.lesson_id,
          topic_tag: q.topic_tag,
          content: q.content,
          score: String(avgScore > 0 ? avgScore : 1),
        }));
      return [...prev, ...appended];
    });
    setIsRootDirty(true);
    setRootSuccessMsg(null);
    setRootError(null);
  };

  const handleMoveRootItem = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= rootItems.length) return;
    setIsRootDirty(true);
    setRootItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveRootItem = (questionId: string) => {
    setIsRootDirty(true);
    setRootItems((prev) => prev.filter((item) => item.question_id !== questionId));
  };

  const handleDistributeScoresEvenly = () => {
    if (rootItems.length === 0) return;
    setIsRootDirty(true);
    const count = rootItems.length;
    const baseScore = Math.floor((exam.total_score / count) * 100) / 100;
    const remainder =
      Math.round((exam.total_score - baseScore * (count - 1)) * 100) / 100;

    setRootItems((prev) =>
      prev.map((item, idx) => ({
        ...item,
        score: String(idx === count - 1 ? remainder : baseScore),
      }))
    );
  };

  const handleSaveRootQuestions = async () => {
    setRootError(null);
    setRootSuccessMsg(null);

    if (rootItems.length !== exam.total_questions) {
      setRootError(
        new Error(
          `Đề gốc cần đúng ${exam.total_questions} câu hỏi (hiện đang có ${rootItems.length} câu).`
        )
      );
      return;
    }

    const itemsPayload = [];
    for (let i = 0; i < rootItems.length; i++) {
      const scoreNum = Number.parseFloat(rootItems[i].score);
      if (!Number.isFinite(scoreNum) || scoreNum <= 0) {
        setRootError(
          new Error(`Câu số ${i + 1}: điểm câu hỏi phải lớn hơn 0.`)
        );
        return;
      }
      itemsPayload.push({
        question_id: rootItems[i].question_id,
        score: Math.round(scoreNum * 100) / 100,
      });
    }

    if (Math.abs(rootTotals.score - exam.total_score) > 0.01) {
      setRootError(
        new Error(
          `Tổng điểm đề gốc (${formatScore(rootTotals.score)}) phải bằng tổng điểm kỳ thi (${formatScore(exam.total_score)}). Có thể bấm "Chia đều điểm".`
        )
      );
      return;
    }

    setRootSaving(true);
    try {
      const res = await replaceRootQuestionsApi(exam.id, {
        items: itemsPayload,
        variant_code: 'ROOT',
      });
      onRootDataUpdated(res.data);
      sessionStorage.removeItem(makeRootDraftKey(user?.id, exam.id));
      setIsRootDirty(false);
      setRootSuccessMsg(
        `Đã lưu ${res.data.items.length} câu. Mở mục Mã đề để trộn đề.`
      );
    } catch (err) {
      setRootError(err);
    } finally {
      setRootSaving(false);
    }
  };

  const typeLabelMap = new Map(
    questionTypes.map((qt) => [qt.id, KIND_LABELS[qt.code] || qt.name])
  );
  const existingQuestionIds = new Set(rootItems.map((item) => item.question_id));
  const topicWarnings = evaluateTopicWarnings(
    matrixRows,
    availability?.topic_buckets,
    strictTopicBalance,
    preventDuplicateTopic
  );

  return (
    <div className="space-y-4">
      <Card className="border-surface-border bg-surface-card shadow-sm">
        <CardHeader className="border-b border-surface-border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-semantic-info-bg text-brand-700 dark:text-brand-200">
                <Layers aria-hidden="true" className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-text-primary">{isDraft ? 'Ma trận đề' : 'Cấu trúc đề thi'}</h2>
                {isDraft ? (
                  <p className="text-xs text-text-secondary">
                    {availability ? <>Ngân hàng khả dụng: {availability.total_available} câu</> : 'Phân bổ câu hỏi theo nội dung và độ khó.'}
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs text-text-secondary">
                    <Lock aria-hidden="true" className="size-3.5" /> Đã khóa đề và quy tắc chấm điểm
                  </p>
                )}
              </div>
            </div>
            {isDraft && <ExamTotals exam={exam} questions={matrixTotals.questions} score={matrixTotals.score} />}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4 sm:p-5">
          {matrixError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-semantic-error/30 bg-semantic-error-bg px-3.5 py-2.5 text-xs text-semantic-error dark:text-rose-300"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium leading-relaxed">
                  {matrixError instanceof ApiError
                    ? matrixError.message
                    : matrixError instanceof Error
                    ? matrixError.message
                    : 'Không thể xử lý ma trận đề thi.'}
                </p>
                {matrixError instanceof ApiError ? (
                  <TechnicalDetails
                    code={matrixError.code}
                    traceId={matrixError.traceId}
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          {matrixSuccessMsg ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-semantic-success/30 bg-semantic-success-bg px-3.5 py-2.5 text-xs font-medium text-semantic-success"
            >
              <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
              <span>{matrixSuccessMsg}</span>
            </div>
          ) : null}

          {showQuickBuilder && isDraft ? (
            <div className="rounded-lg border border-brand-500/25 bg-semantic-info-bg p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                  <Wand2 aria-hidden="true" className="size-5 text-brand-600 dark:text-brand-300" />
                  <span>Tạo nhanh ma trận từ ngân hàng hiện có</span>
                </div>
                <span className="text-[12px] text-text-secondary">
                  Tự động chia {exam.total_questions} câu ({formatScore(exam.total_score)} điểm) theo dữ liệu thực tế
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-[12px] font-medium text-text-secondary">
                    Phạm vi chương
                  </label>
                  <Select
                    value={quickScope}
                    onValueChange={(val) =>
                      setQuickScope(val as QuickMatrixScope)
                    }
                  >
                    <SelectTrigger
                      aria-label="Phạm vi tạo nhanh"
                      className="min-h-9 bg-surface-card text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL_SUBJECT">Gộp toàn môn học</SelectItem>
                      <SelectItem value="BY_CHAPTER">
                        Chia đều theo các chương
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-medium text-text-secondary">
                    Tỷ lệ độ khó
                  </label>
                  <Select
                    value={quickDifficulty}
                    onValueChange={(val) =>
                      setQuickDifficulty(val as QuickMatrixDifficultyPreset)
                    }
                  >
                    <SelectTrigger
                      aria-label="Tỷ lệ độ khó tạo nhanh"
                      className="min-h-9 bg-surface-card text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="STANDARD">
                        Chuẩn (40% Dễ — 40% TB — 20% Khó)
                      </SelectItem>
                      <SelectItem value="BALANCED">
                        Cân đều (33% — 34% — 33%)
                      </SelectItem>
                      <SelectItem value="BANK_RATIO">
                        Gộp tất cả độ khó
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-medium text-text-secondary">
                    Dạng câu hỏi
                  </label>
                  <Select
                    value={quickTypeId}
                    onValueChange={(val) => setQuickTypeId(val)}
                  >
                    <SelectTrigger
                      aria-label="Dạng câu hỏi tạo nhanh"
                      className="min-h-9 bg-surface-card text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">
                        Tất cả dạng có sẵn
                      </SelectItem>
                      {questionTypes.map((qt) => (
                        <SelectItem key={qt.id} value={qt.id}>
                          {KIND_LABELS[qt.code] || qt.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleApplyQuickMatrix}
                    className="min-h-9 flex-1 text-xs font-semibold"
                  >
                    Áp dụng mẫu
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowQuickBuilder(false)}
                    className="min-h-9 text-xs text-text-secondary"
                  >
                    Đóng
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {isDraft ? (
            <div className="divide-y divide-surface-border">
              {matrixRows.map((row, idx) => (
                <ExamMatrixRow
                  key={row.localId}
                  number={idx + 1}
                  row={row}
                  chapters={chapters}
                  lessons={lessonsByChapter[row.chapter_id] || []}
                  questionTypes={questionTypes}
                  available={countAvailableForMatrixRow(row, availability?.buckets ?? null)}
                  onChange={(patch) => updateMatrixRow(row.localId, patch)}
                  onRemove={matrixRows.length > 1 ? () => handleRemoveMatrixRow(row.localId) : undefined}
                />
              ))}
            </div>
          ) : null}

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 [&_svg]:size-4 max-xl:[&_button]:px-2">
              {!isDraft && rootItems.length > 0 && (
                <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                  {Object.entries(DIFFICULTY_LABELS).map(([level, label]) => (
                    <div key={level} className="flex gap-2">
                      <dt className="text-text-secondary">{label}</dt>
                      <dd className="font-semibold tabular-nums">{rootItems.filter((item) => item.difficulty_level === level).length} câu</dd>
                    </div>
                  ))}
                </dl>
              )}
              {isDraft && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddMatrixRow}
                    className="min-h-10 gap-1.5 bg-surface-card px-3 py-1.5 text-xs shadow-none"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    <span>Thêm dòng</span>
                  </Button>
                  <Button
                    type="button"
                    variant={showQuickBuilder ? 'secondary' : 'outline'}
                    size="sm"
                    aria-expanded={showQuickBuilder}
                    onClick={() => setShowQuickBuilder((prev) => !prev)}
                    className="min-h-10 gap-1.5 bg-surface-card px-3 py-1.5 text-xs shadow-none"
                  >
                    <Wand2 aria-hidden="true" className="size-4" />
                    <span>Tạo nhanh</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={matrixRows.length === 0}
                    onClick={handleDistributeMatrixScoresEvenly}
                    className="min-h-10 gap-1.5 bg-surface-card px-3 py-1.5 text-xs shadow-none"
                  >
                    <Divide aria-hidden="true" className="size-4" />
                    <span>Chia đều điểm</span>
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={matrixValidating || matrixSaving}
                onClick={handleValidateMatrix}
                className="sm:ml-auto min-h-10 gap-1.5 bg-surface-card px-2.5 py-1.5 text-xs shadow-none"
              >
                {matrixValidating ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <ClipboardCheck aria-hidden="true" className="size-5" />
                )}
                <span>Kiểm tra ma trận</span>
              </Button>
              {isDraft && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={matrixSaving}
                  onClick={handleSaveMatrix}
                  className="min-h-10 gap-1.5 border-brand-500/30 bg-surface-card text-brand-700 dark:text-brand-200 px-3 py-1.5 text-xs shadow-none"
                >
                  {matrixSaving ? (
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <Save aria-hidden="true" className="size-5" />
                  )}
                  <span>Lưu ma trận</span>
                </Button>
              )}
            </div>
            {isDraft ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-surface-border pt-3">
                <label
                  title="Phân bổ đều số câu giữa các chủ đề thay vì lấy dồn vào một chủ đề"
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-text-primary"
                >
                  <Checkbox
                    checked={strictTopicBalance}
                    onCheckedChange={(v) => setStrictTopicBalance(Boolean(v))}
                  />
                  <span>Cân bằng chủ đề</span>
                </label>
                <label
                  title="Tránh rút nhiều câu có cùng nhãn chủ đề (topic) trong đề gốc"
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-text-primary"
                >
                  <Checkbox
                    checked={preventDuplicateTopic}
                    onCheckedChange={(v) => setPreventDuplicateTopic(Boolean(v))}
                  />
                  <span>Chống trùng chủ đề</span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={isDrawingRoot || matrixSaving}
                  onClick={handleDrawRootFromMatrix}
                  className="min-h-10 w-full gap-1.5 px-3 text-xs sm:ml-auto sm:w-auto"
                >
                  {isDrawingRoot ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-4 animate-spin"
                    />
                  ) : (
                    <Sparkles aria-hidden="true" className="size-4" />
                  )}
                  <span>Rút đề gốc từ ma trận</span>
                </Button>
              </div>
            ) : null}
          </div>

          {/* Live Topic Capacity Warnings */}
          {isDraft && topicWarnings.length > 0 ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-semantic-warning/35 bg-semantic-warning-bg px-3.5 py-2.5 text-xs text-semantic-warning"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold">
                  Cảnh báo giới hạn chủ đề khi rút đề gốc:
                </p>
                <ul className="list-disc space-y-0.5 pl-4 text-text-primary">
                  {topicWarnings.slice(0, 4).map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                  {topicWarnings.length > 4 ? (
                    <li>
                      ...và {topicWarnings.length - 4} dòng khác có thể thiếu chủ đề.
                    </li>
                  ) : null}
                </ul>
              </div>
            </div>
          ) : null}

          {/* Matrix Feasibility Report */}
          {matrixResult ? (
            <div
              role="status"
              className={`rounded-lg border p-3.5 text-xs ${
                matrixResult.valid
                  ? 'border-semantic-success/30 bg-semantic-success-bg'
                  : 'border-semantic-warning/35 bg-semantic-warning-bg'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`font-semibold ${
                    matrixResult.valid
                      ? 'text-semantic-success'
                      : 'text-semantic-warning'
                  }`}
                >
                  {matrixResult.valid
                    ? 'Ma trận hợp lệ và đủ nguồn câu hỏi trong ngân hàng.'
                    : 'Ma trận chưa đạt điều kiện khả thi — cần điều chỉnh trước khi sinh đề:'}
                </p>
                <span className="font-mono text-[12px] tabular-nums text-text-secondary">
                  Câu: {matrixResult.matrix_questions}/{matrixResult.expected_questions} — Điểm:{' '}
                  {formatScore(matrixResult.matrix_score)}/
                  {formatScore(matrixResult.expected_score)}
                </span>
              </div>
              {matrixResult.issues && matrixResult.issues.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-text-primary">
                  {matrixResult.issues.map((issue, idx) => (
                    <li key={idx}>
                      {typeof issue.row_index === 'number'
                        ? `Dòng ${issue.row_index + 1}: `
                        : ''}
                      {issue.message}
                      {typeof issue.requested === 'number' &&
                      typeof issue.available === 'number'
                        ? ` (Cần ${issue.requested}, hiện có ${issue.available})`
                        : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="border-surface-border bg-surface-card shadow-sm">
        <CardHeader className="border-b border-surface-border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-semantic-info-bg text-brand-700 dark:text-brand-200">
                <FilePlus2 aria-hidden="true" className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-text-primary">Đề gốc</h2>
                <p className="text-xs text-text-secondary">
                  {isDraft ? 'Rút câu từ ma trận hoặc chọn trực tiếp từ ngân hàng.' : 'Danh sách câu hỏi theo thứ tự đề gốc.'}
                </p>
              </div>
            </div>
            {rootData && <ExamTotals exam={exam} questions={rootItems.length} score={rootTotals.score} />}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4 sm:p-5">
          {rootError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-semantic-error/30 bg-semantic-error-bg px-3.5 py-2.5 text-xs text-semantic-error dark:text-rose-300"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium leading-relaxed">
                  {rootError instanceof ApiError
                    ? rootError.message
                    : rootError instanceof Error
                    ? rootError.message
                    : 'Không thể lưu đề gốc.'}
                </p>
                {rootError instanceof ApiError ? (
                  <TechnicalDetails
                    code={rootError.code}
                    traceId={rootError.traceId}
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          {rootSuccessMsg ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-semantic-success/30 bg-semantic-success-bg px-3.5 py-2.5 text-xs font-medium text-semantic-success"
            >
              <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
              <span>{rootSuccessMsg}</span>
            </div>
          ) : null}

          {isDraft && isRootDirty ? (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="size-6 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Đang hiển thị bản nháp chưa lưu ({rootItems.length} câu). Dữ liệu trên máy chủ hiện có {rootData?.items?.length || 0} câu.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 h-auto py-1 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900/50"
                onClick={() => {
                  if (rootData?.items) {
                    setRootItems(mapRootItemsToDraft(rootData.items));
                  } else {
                    setRootItems([]);
                  }
                  sessionStorage.removeItem(makeRootDraftKey(user?.id, exam.id));
                  setIsRootDirty(false);
                  setRootSuccessMsg('Đã hủy bản nháp và tải lại đề gốc từ máy chủ.');
                }}
              >
                Hủy bản nháp, tải từ máy chủ
              </Button>
            </div>
          ) : null}

          {isDraft && rootItems.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPickerOpen(true)}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  <Plus aria-hidden="true" className="size-5" />
                  <span>Chọn câu hỏi từ ngân hàng</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={rootItems.length === 0}
                  onClick={handleDistributeScoresEvenly}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  <Divide aria-hidden="true" className="size-5" />
                  <span>Chia đều điểm ({formatScore(exam.total_score)})</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {rootItems.length < exam.total_questions ? (
                  <span className="text-[12px] text-text-secondary">
                    Còn thiếu {exam.total_questions - rootItems.length} câu
                  </span>
                ) : rootItems.length > exam.total_questions ? (
                  <span className="text-[12px] font-medium text-semantic-error dark:text-rose-300">
                    Thừa {rootItems.length - exam.total_questions} câu
                  </span>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  disabled={rootSaving || rootItems.length === 0}
                  onClick={handleSaveRootQuestions}
                  className="min-h-9 gap-1.5 text-xs font-semibold"
                >
                  {rootSaving ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-5 animate-spin"
                    />
                  ) : (
                    <Save aria-hidden="true" className="size-5" />
                  )}
                  <span>Lưu đề gốc</span>
                </Button>
              </div>
            </div>
          ) : null}

          {rootData === null ? (
            <div className="space-y-3 py-6" role="status" aria-label="Đang tải dữ liệu đề gốc">
              <Skeleton className="h-10 w-full rounded-md" />
              <Skeleton className="h-14 w-full rounded-md" />
              <Skeleton className="h-14 w-full rounded-md" />
            </div>
          ) : rootItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-4 text-center text-xs text-text-secondary">
              <p>{isDraft ? 'Đề gốc chưa có câu hỏi.' : 'Kỳ thi này không có đề gốc.'}</p>
              {isDraft && (
                <Button size="sm" variant="outline" onClick={() => setIsPickerOpen(true)}
                  className="min-h-10 bg-surface-card text-brand-700 shadow-none dark:text-brand-200">
                  <Plus aria-hidden="true" /> Chọn câu hỏi từ ngân hàng
                </Button>
              )}
            </div>
          ) : (
            <div role="region" aria-label="Danh sách câu hỏi đề gốc" tabIndex={0} className="overflow-x-auto rounded-lg border border-surface-border">
              <table className="w-full min-w-[680px] table-fixed text-left text-xs">
                <thead className="border-b border-surface-border bg-surface-muted/50 text-[12px] font-semibold text-text-secondary">
                  <tr>
                    <th scope="col" className="w-12 px-3 py-2.5 whitespace-nowrap">
                      STT
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Nội dung câu hỏi
                    </th>
                    <th scope="col" className="w-56 px-3 py-2.5 whitespace-nowrap">
                      Dạng / Độ khó
                    </th>
                    <th scope="col" className="w-28 px-3 py-2.5 whitespace-nowrap">
                      Điểm câu
                    </th>
                    {isDraft ? (
                      <th scope="col" className="w-32 px-3 py-2.5 text-right whitespace-nowrap">
                        Sắp xếp
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {(() => {
                    const totalRootPages = Math.max(1, Math.ceil(rootItems.length / rootPageSize));
                    const safeRootPage = Math.min(rootPage, totalRootPages);
                    const startIdx = (safeRootPage - 1) * rootPageSize;
                    return rootItems.slice(startIdx, startIdx + rootPageSize).map((item, localIdx) => {
                      const idx = startIdx + localIdx;
                      return (
                    <tr key={item.question_id}>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-text-secondary tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <TruncatedText
                          as="p"
                          text={item.content}
                          className="text-sm text-text-primary"
                        />
                        {item.topic_tag ? (
                          <Tooltip content={`#${item.topic_tag}`}>
                            <span className="mt-1 inline-block max-w-full truncate rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-text-secondary">
                              #{item.topic_tag}
                            </span>
                          </Tooltip>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="outline" className="text-[11px]">
                            {typeLabelMap.get(item.type_id) || 'Dạng câu'}
                          </Badge>
                          <Badge variant="secondary" className="text-[11px]">
                            {DIFFICULTY_LABELS[item.difficulty_level] ||
                              item.difficulty_level}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {!isDraft ? <span className="tabular-nums">{item.score}</span> : (
                          <Input
                            type="number"
                            min={0.1}
                            step={0.01}
                            aria-label={`Điểm câu ${idx + 1}`}
                            value={item.score}
                            onChange={(e) => {
                              const val = e.target.value;
                              setIsRootDirty(true);
                              setRootItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, score: val } : row
                                )
                              );
                            }}
                            className="min-h-10 min-w-24 bg-surface-card pl-2 text-xs tabular-nums"
                          />
                        )}
                      </td>
                      {isDraft ? (
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={idx === 0}
                              onClick={() => handleMoveRootItem(idx, -1)}
                              aria-label={`Đưa câu ${idx + 1} lên trên`}
                              className="h-10 w-10 p-0"
                            >
                              <ArrowUp aria-hidden="true" className="size-5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={idx === rootItems.length - 1}
                              onClick={() => handleMoveRootItem(idx, 1)}
                              aria-label={`Đưa câu ${idx + 1} xuống dưới`}
                              className="h-10 w-10 p-0"
                            >
                              <ArrowDown
                                aria-hidden="true"
                                className="size-5"
                              />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                handleRemoveRootItem(item.question_id)
                              }
                              aria-label={`Bỏ câu ${idx + 1} khỏi đề gốc`}
                              className="h-10 w-10 p-0 text-text-secondary hover:text-semantic-error dark:hover:text-rose-300"
                            >
                              <Trash2 aria-hidden="true" className="size-5" />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
              <ExamPaginationFooter
                page={Math.min(rootPage, Math.max(1, Math.ceil(rootItems.length / rootPageSize)))}
                pageSize={rootPageSize}
                meta={{
                  page: Math.min(rootPage, Math.max(1, Math.ceil(rootItems.length / rootPageSize))),
                  page_size: rootPageSize,
                  total_items: rootItems.length,
                  total_pages: Math.max(1, Math.ceil(rootItems.length / rootPageSize)),
                }}
                itemLabel="câu hỏi"
                onPageChange={setRootPage}
                onPageSizeChange={(nextSize) => {
                  setRootPageSize(nextSize);
                  setRootPage(1);
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <RootQuestionPickerModal
        isOpen={isPickerOpen}
        subjectId={exam.subject_id}
        chapters={chapters}
        questionTypes={questionTypes}
        existingQuestionIds={existingQuestionIds}
        onClose={() => setIsPickerOpen(false)}
        onConfirmAdd={handleAddPickedQuestions}
      />
    </div>
  );
}
