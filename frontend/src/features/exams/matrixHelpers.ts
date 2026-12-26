import type { QuestionDifficulty, QuestionType } from '../questions/types';
import type {
  ExamMatrixRowInput,
  MatrixAvailabilityBucket,
  MatrixTopicBucket,
} from './types';

export type MatrixQuestionTypeSelection = string; // UUID or 'ALL'
export type MatrixDifficultySelection = QuestionDifficulty | 'ALL';

export interface MatrixRowDraft {
  localId: string;
  chapter_id: string;
  lesson_id: string;
  question_type_id: MatrixQuestionTypeSelection;
  difficulty_level: MatrixDifficultySelection;
  num_questions: string;
  score_per_question: string;
  max_questions_per_topic: string;
}

export type QuickMatrixScope = 'ALL_SUBJECT' | 'BY_CHAPTER';
export type QuickMatrixDifficultyPreset = 'STANDARD' | 'BALANCED' | 'BANK_RATIO';

export function createMatrixRowId(): string {
  return `row-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Prefer SINGLE_CHOICE as the default concrete question type instead of the
 * alphabetically first type (which is often DROPDOWN).
 */
export function getPreferredDefaultQuestionTypeId(
  questionTypes: QuestionType[]
): string {
  if (questionTypes.length === 0) return '';
  const singleChoice = questionTypes.find((qt) => qt.code === 'SINGLE_CHOICE');
  return singleChoice?.id || questionTypes[0].id;
}

/**
 * Compute uniform per-question score rounded to 4 decimal places so that
 * `totalQuestions * scorePerQuestion` matches `totalScore` within 0.01.
 */
export function computeEvenScorePerQuestion(
  totalScore: number,
  totalQuestions: number
): number {
  const safeQ = Math.max(1, totalQuestions);
  const raw = totalScore / safeQ;
  const rounded = Math.round(raw * 10000) / 10000;
  return rounded > 0 ? rounded : 0.1;
}

/**
 * Count how many active questions in the subject bank match a single matrix row.
 */
export function countAvailableForMatrixRow(
  row: Pick<
    MatrixRowDraft,
    'chapter_id' | 'lesson_id' | 'question_type_id' | 'difficulty_level'
  >,
  buckets: MatrixAvailabilityBucket[] | null
): number | null {
  if (!buckets) return null;
  let total = 0;
  for (const b of buckets) {
    if (row.chapter_id && b.chapter_id !== row.chapter_id) continue;
    if (row.lesson_id && b.lesson_id !== row.lesson_id) continue;
    if (
      row.question_type_id !== 'ALL' &&
      b.question_type_id !== row.question_type_id
    ) {
      continue;
    }
    if (
      row.difficulty_level !== 'ALL' &&
      b.difficulty_level !== row.difficulty_level
    ) {
      continue;
    }
    total += b.count;
  }
  return total;
}

/**
 * Largest-remainder integer allocation matching weights proportionally to `total`.
 */
export function allocateProportionally(
  total: number,
  weights: number[]
): number[] {
  if (weights.length === 0 || total <= 0) {
    return weights.map(() => 0);
  }
  const weightSum = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (weightSum <= 0) {
    // Equal fallback if all weights are 0
    const base = Math.floor(total / weights.length);
    const rem = total - base * weights.length;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }

  const exact = weights.map((w) => (Math.max(0, w) / weightSum) * total);
  const floors = exact.map((val) => Math.floor(val));
  let remaining = total - floors.reduce((sum, v) => sum + v, 0);

  const remainders = exact
    .map((val, idx) => ({ idx, rem: val - floors[idx] }))
    .sort((a, b) => b.rem - a.rem);

  for (let i = 0; i < remainders.length && remaining > 0; i++) {
    floors[remainders[i].idx] += 1;
    remaining -= 1;
  }

  return floors;
}

export interface ExpandedMatrixPayloadResult {
  rows: ExamMatrixRowInput[];
  /** Maps each expanded payload index -> source UI row index (0-based). */
  sourceRowIndices: number[];
}

/**
 * Validate UI rows and expand any `'ALL'` wildcard rows into concrete
 * `(question_type_id, difficulty_level)` rows expected by the backend API.
 */
export function buildAndExpandMatrixPayload(
  matrixRows: MatrixRowDraft[],
  buckets: MatrixAvailabilityBucket[] | null
): ExpandedMatrixPayloadResult | string {
  if (matrixRows.length === 0) {
    return 'Ma trận cần có ít nhất 1 dòng cấu hình.';
  }

  const expandedRows: ExamMatrixRowInput[] = [];
  const sourceRowIndices: number[] = [];

  for (let i = 0; i < matrixRows.length; i++) {
    const row = matrixRows[i];
    if (!row.question_type_id) {
      return `Dòng ${i + 1}: vui lòng chọn dạng câu hỏi.`;
    }
    if (row.lesson_id && !row.chapter_id) {
      return `Dòng ${i + 1}: phải chọn Chương trước khi chọn Bài học.`;
    }
    const numQ = Number.parseInt(row.num_questions, 10);
    if (!Number.isInteger(numQ) || numQ < 1) {
      return `Dòng ${i + 1}: số câu hỏi phải là số nguyên >= 1.`;
    }
    const scorePerQ = Number.parseFloat(row.score_per_question);
    if (!Number.isFinite(scorePerQ) || scorePerQ <= 0) {
      return `Dòng ${i + 1}: điểm mỗi câu phải lớn hơn 0.`;
    }

    let maxPerTopic: number | null = null;
    if (row.max_questions_per_topic.trim()) {
      const parsedMax = Number.parseInt(row.max_questions_per_topic, 10);
      if (!Number.isInteger(parsedMax) || parsedMax < 1) {
        return `Dòng ${i + 1}: giới hạn số câu/chủ đề phải là số nguyên >= 1 hoặc để trống.`;
      }
      maxPerTopic = parsedMax;
    }

    const needsExpansion =
      row.question_type_id === 'ALL' || row.difficulty_level === 'ALL';

    if (!needsExpansion) {
      expandedRows.push({
        chapter_id: row.chapter_id || null,
        lesson_id: row.lesson_id || null,
        question_type_id: row.question_type_id,
        difficulty_level: row.difficulty_level as QuestionDifficulty,
        num_questions: numQ,
        score_per_question: scorePerQ,
        max_questions_per_topic: maxPerTopic,
      });
      sourceRowIndices.push(i);
      continue;
    }

    if (!buckets) {
      return 'Đang tải dữ liệu ngân hàng câu hỏi. Vui lòng thử lại sau giây lát.';
    }

    // Aggregate matching buckets by (question_type_id, difficulty_level)
    const comboMap = new Map<
      string,
      {
        question_type_id: string;
        difficulty_level: QuestionDifficulty;
        available: number;
      }
    >();

    for (const b of buckets) {
      if (row.chapter_id && b.chapter_id !== row.chapter_id) continue;
      if (row.lesson_id && b.lesson_id !== row.lesson_id) continue;
      if (
        row.question_type_id !== 'ALL' &&
        b.question_type_id !== row.question_type_id
      ) {
        continue;
      }
      if (
        row.difficulty_level !== 'ALL' &&
        b.difficulty_level !== row.difficulty_level
      ) {
        continue;
      }
      if (b.count <= 0) continue;

      const key = `${b.question_type_id}|${b.difficulty_level}`;
      const existing = comboMap.get(key);
      if (existing) {
        existing.available += b.count;
      } else {
        comboMap.set(key, {
          question_type_id: b.question_type_id,
          difficulty_level: b.difficulty_level,
          available: b.count,
        });
      }
    }

    const combos = Array.from(comboMap.values());
    if (combos.length === 0) {
      return `Dòng ${i + 1}: ngân hàng chưa có câu hỏi khả dụng khớp với điều kiện đã chọn.`;
    }

    const allocatedCounts = allocateProportionally(
      numQ,
      combos.map((c) => c.available)
    );

    combos.forEach((combo, comboIdx) => {
      const count = allocatedCounts[comboIdx];
      if (count <= 0) return;
      expandedRows.push({
        chapter_id: row.chapter_id || null,
        lesson_id: row.lesson_id || null,
        question_type_id: combo.question_type_id,
        difficulty_level: combo.difficulty_level,
        num_questions: count,
        score_per_question: scorePerQ,
        max_questions_per_topic: maxPerTopic,
      });
      sourceRowIndices.push(i);
    });
  }

  return { rows: expandedRows, sourceRowIndices };
}

/**
 * Generate quick matrix rows based on subject bank availability, target total
 * questions, total score, scope, difficulty preset, and question type filter.
 */
export function generateQuickMatrixRows(params: {
  totalQuestions: number;
  totalScore: number;
  scope: QuickMatrixScope;
  difficultyPreset: QuickMatrixDifficultyPreset;
  questionTypeId: MatrixQuestionTypeSelection;
  buckets: MatrixAvailabilityBucket[];
  chapterOrder: string[];
}): MatrixRowDraft[] {
  const {
    totalQuestions,
    totalScore,
    scope,
    difficultyPreset,
    questionTypeId,
    buckets,
    chapterOrder,
  } = params;

  const scorePerQ = String(
    computeEvenScorePerQuestion(totalScore, totalQuestions)
  );

  const filteredBuckets = buckets.filter(
    (b) =>
      b.count > 0 &&
      (questionTypeId === 'ALL' || b.question_type_id === questionTypeId)
  );

  if (filteredBuckets.length === 0) {
    return [
      {
        localId: createMatrixRowId(),
        chapter_id: '',
        lesson_id: '',
        question_type_id: questionTypeId,
        difficulty_level: 'ALL',
        num_questions: String(Math.max(1, totalQuestions)),
        score_per_question: scorePerQ,
        max_questions_per_topic: '2',
      },
    ];
  }

  // Group chapters if BY_CHAPTER, or single '' group if ALL_SUBJECT
  const scopeGroups: Array<{ chapter_id: string; available: number }> = [];
  if (scope === 'BY_CHAPTER') {
    const byChapter = new Map<string, number>();
    for (const b of filteredBuckets) {
      if (!b.chapter_id) continue;
      byChapter.set(b.chapter_id, (byChapter.get(b.chapter_id) || 0) + b.count);
    }
    const orderedIds = [
      ...chapterOrder.filter((id) => byChapter.has(id)),
      ...Array.from(byChapter.keys()).filter((id) => !chapterOrder.includes(id)),
    ];
    for (const cid of orderedIds) {
      scopeGroups.push({ chapter_id: cid, available: byChapter.get(cid) || 0 });
    }
  }

  if (scopeGroups.length === 0) {
    const totalAvail = filteredBuckets.reduce((sum, b) => sum + b.count, 0);
    scopeGroups.push({ chapter_id: '', available: totalAvail });
  }

  const chapterCounts = allocateProportionally(
    Math.max(1, totalQuestions),
    scopeGroups.map((g) => g.available)
  );

  const difficultyRatios: Record<
    'STANDARD' | 'BALANCED',
    Array<{ level: QuestionDifficulty; weight: number }>
  > = {
    STANDARD: [
      { level: 'EASY', weight: 40 },
      { level: 'MEDIUM', weight: 40 },
      { level: 'HARD', weight: 20 },
    ],
    BALANCED: [
      { level: 'EASY', weight: 1 },
      { level: 'MEDIUM', weight: 1 },
      { level: 'HARD', weight: 1 },
    ],
  };

  const rows: MatrixRowDraft[] = [];

  scopeGroups.forEach((group, groupIdx) => {
    const groupTarget = chapterCounts[groupIdx];
    if (groupTarget <= 0) return;

    if (difficultyPreset === 'BANK_RATIO') {
      rows.push({
        localId: createMatrixRowId(),
        chapter_id: group.chapter_id,
        lesson_id: '',
        question_type_id: questionTypeId,
        difficulty_level: 'ALL',
        num_questions: String(groupTarget),
        score_per_question: scorePerQ,
        max_questions_per_topic: '2',
      });
      return;
    }

    // Only allocate across difficulties that actually exist in this scope group
    const groupBuckets = filteredBuckets.filter(
      (b) => !group.chapter_id || b.chapter_id === group.chapter_id
    );
    const availByDiff: Record<QuestionDifficulty, number> = {
      EASY: 0,
      MEDIUM: 0,
      HARD: 0,
    };
    for (const b of groupBuckets) {
      availByDiff[b.difficulty_level] += b.count;
    }

    const activeDiffs = difficultyRatios[difficultyPreset].filter(
      (d) => availByDiff[d.level] > 0
    );

    if (activeDiffs.length === 0) {
      rows.push({
        localId: createMatrixRowId(),
        chapter_id: group.chapter_id,
        lesson_id: '',
        question_type_id: questionTypeId,
        difficulty_level: 'ALL',
        num_questions: String(groupTarget),
        score_per_question: scorePerQ,
        max_questions_per_topic: '2',
      });
      return;
    }

    const diffCounts = allocateProportionally(
      groupTarget,
      activeDiffs.map((d) => d.weight)
    );

    activeDiffs.forEach((d, dIdx) => {
      const count = diffCounts[dIdx];
      if (count <= 0) return;
      rows.push({
        localId: createMatrixRowId(),
        chapter_id: group.chapter_id,
        lesson_id: '',
        question_type_id: questionTypeId,
        difficulty_level: d.level,
        num_questions: String(count),
        score_per_question: scorePerQ,
        max_questions_per_topic: '2',
      });
    });
  });

  return rows;
}

/**
 * Evaluate live topic-capacity warnings for `strictTopicBalance` and
 * `preventDuplicateTopic` against the subject's `topic_buckets`.
 */
export function evaluateTopicWarnings(
  matrixRows: MatrixRowDraft[],
  topicBuckets: MatrixTopicBucket[] | null | undefined,
  strictTopicBalance: boolean,
  preventDuplicateTopic: boolean
): string[] {
  if (!strictTopicBalance && !preventDuplicateTopic) return [];
  if (!topicBuckets || topicBuckets.length === 0 || matrixRows.length === 0) {
    return [];
  }

  const warnings: string[] = [];
  const usedPerTopic = new Map<string, number>();

  const sortedEntries = matrixRows
    .map((row, idx) => ({
      row,
      idx,
      specificity: row.lesson_id ? 3 : row.chapter_id ? 2 : 1,
    }))
    .sort((a, b) => b.specificity - a.specificity);

  for (const { row, idx } of sortedEntries) {
    const requested = Number.parseInt(row.num_questions, 10);
    if (!Number.isFinite(requested) || requested <= 0) continue;

    const parsedMax = Number.parseInt(row.max_questions_per_topic, 10);
    const maxPerTopic = preventDuplicateTopic
      ? 1
      : Number.isInteger(parsedMax) && parsedMax >= 1
      ? parsedMax
      : 2;

    const byTopic = new Map<string, number>();
    for (const b of topicBuckets) {
      if (row.chapter_id && b.chapter_id !== row.chapter_id) continue;
      if (row.lesson_id && b.lesson_id !== row.lesson_id) continue;
      if (
        row.question_type_id !== 'ALL' &&
        b.question_type_id !== row.question_type_id
      ) {
        continue;
      }
      if (
        row.difficulty_level !== 'ALL' &&
        b.difficulty_level !== row.difficulty_level
      ) {
        continue;
      }
      byTopic.set(b.topic_key, (byTopic.get(b.topic_key) || 0) + b.count);
    }

    let maxDrawable = 0;
    let remainingNeed = requested;
    for (const [topicKey, topicAvail] of byTopic.entries()) {
      const cap =
        topicKey === 'UNTAGGED'
          ? topicAvail
          : Math.max(0, maxPerTopic - (usedPerTopic.get(topicKey) || 0));
      const canTake = Math.min(topicAvail, cap);
      maxDrawable += canTake;
      if (remainingNeed > 0 && canTake > 0) {
        const take = Math.min(remainingNeed, canTake);
        remainingNeed -= take;
        if (topicKey !== 'UNTAGGED') {
          usedPerTopic.set(topicKey, (usedPerTopic.get(topicKey) || 0) + take);
        }
      }
    }

    if (maxDrawable < requested) {
      if (preventDuplicateTopic) {
        warnings.push(
          `Dòng ${idx + 1}: cần ${requested} câu nhưng bật "Chống trùng chủ đề" (tối đa 1 câu/chủ đề) chỉ còn ${maxDrawable} chủ đề khả dụng.`
        );
      } else {
        warnings.push(
          `Dòng ${idx + 1}: cần ${requested} câu nhưng bật "Cân bằng chủ đề" (tối đa ${maxPerTopic} câu/chủ đề) chỉ rút được tối đa ${maxDrawable} câu.`
        );
      }
    }
  }

  return warnings;
}
