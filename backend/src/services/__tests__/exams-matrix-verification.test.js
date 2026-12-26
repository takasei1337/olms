const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });

const examsService = require('../exams.service');
const { evaluateMatrixValidation, selectQuestionsForVariant } = examsService._internals;

describe('Exams Matrix 40-Question Feasibility & Overlap Verification', () => {
    const singleChoiceTypeId = '02dc896b-51c3-4add-a369-40c817c9f0f5';
    const chapter1Id = 'chapter-001-uuid';
    const chapter2Id = 'chapter-002-uuid';
    const lesson1Id = 'lesson-001-uuid';
    const lesson2Id = 'lesson-002-uuid';

    function buildCandidate(id, chapterId, lessonId, topic = 'TopicA') {
        return {
            id,
            lesson_id: lessonId,
            topic_tag: topic,
            question_versions: [
                {
                    id: `ver-${id}`,
                    type_id: singleChoiceTypeId,
                    difficulty_level: 'MEDIUM',
                    content: `Câu hỏi ${id}`,
                    options_snapshot: { choices: [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }] }
                }
            ]
        };
    }

    function buildMockPool(chapter1Count, chapter2Count) {
        const poolQuestions = [];
        for (let i = 1; i <= chapter1Count; i++) {
            poolQuestions.push(buildCandidate(`q-c1-${i}`, chapter1Id, lesson1Id, `Topic-C1-${i % 4}`));
        }
        for (let i = 1; i <= chapter2Count; i++) {
            poolQuestions.push(buildCandidate(`q-c2-${i}`, chapter2Id, lesson2Id, `Topic-C2-${i % 4}`));
        }
        return {
            lessonIdsByChapter: new Map([
                [chapter1Id, new Set([lesson1Id])],
                [chapter2Id, new Set([lesson2Id])]
            ]),
            chapterByLessonId: new Map([
                [lesson1Id, chapter1Id],
                [lesson2Id, chapter2Id]
            ]),
            allLessonIds: new Set([lesson1Id, lesson2Id]),
            poolQuestions
        };
    }

    const exam40 = {
        id: 'exam-40-uuid',
        total_questions: 40,
        total_score: 10.0
    };

    it('1. Thất bại khả thi khi tổng ứng viên riêng biệt ít hơn 40 (39 câu)', () => {
        // 8 câu Chương 1 + 31 câu Chương 2 = 39 câu (< 40)
        const pool39 = buildMockPool(8, 31);
        const matrixRows = [
            {
                chapter_id: '',
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 32,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            },
            {
                chapter_id: chapter1Id,
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 8,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            }
        ];

        const result = evaluateMatrixValidation(exam40, matrixRows, pool39);
        assert.equal(result.valid, false, 'Ma trận phải không hợp lệ khi thiếu câu hỏi');
        const issue = result.issues.find(i => i.code === 'EXAM_QUESTION_POOL_INSUFFICIENT');
        assert.ok(issue, 'Phải có issue EXAM_QUESTION_POOL_INSUFFICIENT');
        assert.equal(issue.available, 31, 'Dòng mọi chương chỉ còn 31 câu sau khi dòng Chương 1 đã lấy 8 câu');
    });

    it('2. Phân bổ thành công và không trùng lặp khi có đủ 40 câu (8 câu Chương 1, 32 câu Chương 2)', () => {
        const pool40 = buildMockPool(8, 32);
        // Thứ tự: Dòng 1 mọi chương (32), Dòng 2 Chương 1 (8)
        const matrixRowsOrderA = [
            {
                chapter_id: '',
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 32,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            },
            {
                chapter_id: chapter1Id,
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 8,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            }
        ];

        const validationA = evaluateMatrixValidation(exam40, matrixRowsOrderA, pool40);
        assert.equal(validationA.valid, true, `Validation phải PASS: ${JSON.stringify(validationA.issues)}`);

        const selectionA = selectQuestionsForVariant(matrixRowsOrderA, pool40, exam40, {
            strictTopicBalance: false,
            preventDuplicateTopic: false,
            selectionSeed: 'seed-test-a',
            variantIndex: 0,
            globalQuestionUsageCount: new Map()
        });

        assert.equal(selectionA.selectedQuestions.length, 40, 'Đề phải có đủ 40 câu');
        const uniqueIdsA = new Set(selectionA.selectedQuestions.map(q => q.question_id));
        assert.equal(uniqueIdsA.size, 40, 'Toàn bộ 40 câu hỏi phải là duy nhất, không có câu nào bị trùng');

        const chapter1ChosenA = selectionA.selectedQuestionObjects.filter(q => pool40.chapterByLessonId.get(q.lesson_id) === chapter1Id);
        assert.equal(chapter1ChosenA.length, 8, 'Phải có đúng 8 câu thuộc Chương 1');
    });

    it('3. Đảo thứ tự dòng ma trận vẫn cho kết quả nhất quán không trùng lặp', () => {
        const pool40 = buildMockPool(8, 32);
        // Thứ tự B: Dòng 1 Chương 1 (8 câu), Dòng 2 mọi chương (32 câu)
        const matrixRowsOrderB = [
            {
                chapter_id: chapter1Id,
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 8,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            },
            {
                chapter_id: '',
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 32,
                score_per_question: '0.25',
                max_questions_per_topic: 10
            }
        ];

        const validationB = evaluateMatrixValidation(exam40, matrixRowsOrderB, pool40);
        assert.equal(validationB.valid, true, `Validation phải PASS khi đảo dòng: ${JSON.stringify(validationB.issues)}`);

        const selectionB = selectQuestionsForVariant(matrixRowsOrderB, pool40, exam40, {
            strictTopicBalance: false,
            preventDuplicateTopic: false,
            selectionSeed: 'seed-test-b',
            variantIndex: 0,
            globalQuestionUsageCount: new Map()
        });

        assert.equal(selectionB.selectedQuestions.length, 40, 'Đề phải có đủ 40 câu');
        const uniqueIdsB = new Set(selectionB.selectedQuestions.map(q => q.question_id));
        assert.equal(uniqueIdsB.size, 40, 'Toàn bộ 40 câu hỏi phải duy nhất, không trùng lặp');

        const chapter1ChosenB = selectionB.selectedQuestionObjects.filter(q => pool40.chapterByLessonId.get(q.lesson_id) === chapter1Id);
        assert.equal(chapter1ChosenB.length, 8, 'Phải có đúng 8 câu thuộc Chương 1');
    });

    it('4. Kiểm tra giới hạn chủ đề (Strict topic balance)', () => {
        // Chỉ có 2 chủ đề khác nhau, mỗi chủ đề có 20 câu.
        // Yêu cầu: max 1 câu / chủ đề, nhưng cần 8 câu -> Phải ném TOPIC_POOL_INSUFFICIENT
        const poolLimitedTopic = {
            lessonIdsByChapter: new Map([[chapter1Id, new Set([lesson1Id])]]),
            chapterByLessonId: new Map([[lesson1Id, chapter1Id]]),
            allLessonIds: new Set([lesson1Id]),
            poolQuestions: [
                ...Array.from({ length: 20 }, (_, i) => buildCandidate(`q-t1-${i}`, chapter1Id, lesson1Id, 'OnlyTopic1')),
                ...Array.from({ length: 20 }, (_, i) => buildCandidate(`q-t2-${i}`, chapter1Id, lesson1Id, 'OnlyTopic2'))
            ]
        };

        const strictMatrixRows = [
            {
                chapter_id: chapter1Id,
                lesson_id: '',
                question_type_id: singleChoiceTypeId,
                difficulty_level: 'MEDIUM',
                num_questions: 8,
                score_per_question: '1.25',
                max_questions_per_topic: 1
            }
        ];

        assert.throws(
            () => {
                selectQuestionsForVariant(strictMatrixRows, poolLimitedTopic, { total_questions: 8, total_score: 10 }, {
                    strictTopicBalance: true,
                    preventDuplicateTopic: true,
                    selectionSeed: 'seed-strict',
                    variantIndex: 0,
                    globalQuestionUsageCount: new Map()
                });
            },
            (err) => {
                assert.equal(err.code, 'TOPIC_POOL_INSUFFICIENT');
                return true;
            },
            'Phải báo lỗi TOPIC_POOL_INSUFFICIENT khi không đủ chủ đề khác nhau theo cấu hình strict'
        );
    });
});
