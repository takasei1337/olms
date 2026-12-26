import { describe, expect, it } from 'vitest';
import {
  buildAndExpandMatrixPayload,
  computeEvenScorePerQuestion,
  countAvailableForMatrixRow,
  evaluateTopicWarnings,
  generateQuickMatrixRows,
  getPreferredDefaultQuestionTypeId,
  type MatrixRowDraft,
} from '../matrixHelpers';
import type { QuestionType } from '@/features/questions/types';
import type { MatrixAvailabilityBucket, MatrixTopicBucket } from '../types';

const MOCK_TYPES: QuestionType[] = [
  {
    id: 'type-dropdown',
    code: 'DROPDOWN',
    name: 'Chọn vào chỗ trống',
    description: '',
  },
  {
    id: 'type-single',
    code: 'SINGLE_CHOICE',
    name: 'Trắc nghiệm 1 đáp án',
    description: '',
  },
  {
    id: 'type-multi',
    code: 'MULTI_CHOICE',
    name: 'Trắc nghiệm nhiều đáp án',
    description: '',
  },
];

const MOCK_BUCKETS: MatrixAvailabilityBucket[] = [
  {
    chapter_id: 'ch-1',
    lesson_id: 'l-1',
    question_type_id: 'type-single',
    difficulty_level: 'EASY',
    count: 40,
  },
  {
    chapter_id: 'ch-1',
    lesson_id: 'l-1',
    question_type_id: 'type-single',
    difficulty_level: 'MEDIUM',
    count: 40,
  },
  {
    chapter_id: 'ch-2',
    lesson_id: 'l-2',
    question_type_id: 'type-multi',
    difficulty_level: 'HARD',
    count: 20,
  },
];

describe('matrixHelpers', () => {
  it('prefers SINGLE_CHOICE over alphabetically first DROPDOWN', () => {
    expect(getPreferredDefaultQuestionTypeId(MOCK_TYPES)).toBe('type-single');
  });

  it('computes even score per question accurately', () => {
    expect(computeEvenScorePerQuestion(10, 100)).toBe(0.1);
    expect(computeEvenScorePerQuestion(10, 40)).toBe(0.25);
    expect(computeEvenScorePerQuestion(10, 30)).toBe(0.3333);
  });

  it('counts matching available questions across ALL wildcards', () => {
    expect(
      countAvailableForMatrixRow(
        {
          chapter_id: '',
          lesson_id: '',
          question_type_id: 'ALL',
          difficulty_level: 'ALL',
        },
        MOCK_BUCKETS
      )
    ).toBe(100);

    expect(
      countAvailableForMatrixRow(
        {
          chapter_id: 'ch-1',
          lesson_id: '',
          question_type_id: 'ALL',
          difficulty_level: 'EASY',
        },
        MOCK_BUCKETS
      )
    ).toBe(40);
  });

  it('expands ALL type/difficulty row proportionally across available buckets', () => {
    const rows: MatrixRowDraft[] = [
      {
        localId: 'r1',
        chapter_id: '',
        lesson_id: '',
        question_type_id: 'ALL',
        difficulty_level: 'ALL',
        num_questions: '50',
        score_per_question: '0.2',
        max_questions_per_topic: '2',
      },
    ];

    const result = buildAndExpandMatrixPayload(rows, MOCK_BUCKETS);
    expect(typeof result).not.toBe('string');
    if (typeof result === 'string') return;

    const totalExpanded = result.rows.reduce(
      (sum, r) => sum + r.num_questions,
      0
    );
    expect(totalExpanded).toBe(50);
    expect(result.rows).toHaveLength(3);
    expect(result.sourceRowIndices).toEqual([0, 0, 0]);
  });

  it('generates quick matrix matching target question count and score', () => {
    const generated = generateQuickMatrixRows({
      totalQuestions: 50,
      totalScore: 10,
      scope: 'BY_CHAPTER',
      difficultyPreset: 'STANDARD',
      questionTypeId: 'ALL',
      buckets: MOCK_BUCKETS,
      chapterOrder: ['ch-1', 'ch-2'],
    });

    const sumQ = generated.reduce(
      (sum, r) => sum + Number.parseInt(r.num_questions, 10),
      0
    );
    expect(sumQ).toBe(50);
    expect(generated.every((r) => r.score_per_question === '0.2')).toBe(true);
  });

  it('warns on insufficient topic capacity for strictTopicBalance and preventDuplicateTopic', () => {
    const topicBuckets: MatrixTopicBucket[] = [
      {
        chapter_id: 'ch-1',
        lesson_id: 'l-1',
        question_type_id: 'type-single',
        difficulty_level: 'EASY',
        topic_key: 'l-1::topic-a',
        count: 5,
      },
      {
        chapter_id: 'ch-1',
        lesson_id: 'l-1',
        question_type_id: 'type-single',
        difficulty_level: 'EASY',
        topic_key: 'l-1::topic-b',
        count: 5,
      },
    ];
    const rows: MatrixRowDraft[] = [
      {
        localId: 'r1',
        chapter_id: 'ch-1',
        lesson_id: '',
        question_type_id: 'type-single',
        difficulty_level: 'EASY',
        num_questions: '6',
        score_per_question: '1',
        max_questions_per_topic: '2',
      },
    ];

    // strictTopicBalance with max 2/topic -> 2 topics * 2 = 4 < 6
    const balanceWarnings = evaluateTopicWarnings(rows, topicBuckets, true, false);
    expect(balanceWarnings).toHaveLength(1);
    expect(balanceWarnings[0]).toContain('Cân bằng chủ đề');

    // preventDuplicateTopic with max 1/topic -> 2 topics * 1 = 2 < 6
    const dupWarnings = evaluateTopicWarnings(rows, topicBuckets, false, true);
    expect(dupWarnings).toHaveLength(1);
    expect(dupWarnings[0]).toContain('Chống trùng chủ đề');

    // Neither enabled -> no warnings
    expect(evaluateTopicWarnings(rows, topicBuckets, false, false)).toHaveLength(0);
  });
});
