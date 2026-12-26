const { test, describe, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const jwt = require('jsonwebtoken');

require('dotenv').config({ path: path.join(__dirname, '../../../.env') });
if (!process.env.SUPABASE_URL) process.env.SUPABASE_URL = 'https://mock.supabase.co';
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key-12345';
if (!process.env.JWT_ACCESS_SECRET) process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-12345';

const authService = require('../../services/auth.service');
const lessonsService = require('../../services/lessons.service');
const chaptersService = require('../../services/chapters.service');
const subjectsService = require('../../services/subjects.service');
const lessonTopicsService = require('../../services/lesson-topics.service');
const questionTypesService = require('../../services/question-types.service');
const questionsService = require('../../services/questions.service');

const ADMIN_ID = '00000000-0000-0000-0000-000000000010';
const OWNER_TEACHER_ID = '00000000-0000-0000-0000-000000000011';
const OTHER_TEACHER_ID = '00000000-0000-0000-0000-000000000012';
const SUBJECT_ID = '11111111-1111-4111-8111-111111111111';
const CHAPTER_ID = '22222222-2222-4222-8222-222222222222';
const LESSON_ID = '33333333-3333-4333-8333-333333333333';
const TOPIC_ID = '44444444-4444-4444-8444-444444444444';
const TYPE_ID = '55555555-5555-4555-8555-555555555555';
const QUESTION_ID = '66666666-6666-4666-8666-666666666666';

const origFindActiveUserById = authService.findActiveUserById;
authService.findActiveUserById = async (id) => {
    if (id === ADMIN_ID) return { id, role: 'ADMIN', status: 'ACTIVE' };
    if (id === OWNER_TEACHER_ID) return { id, role: 'TEACHER', status: 'ACTIVE' };
    if (id === OTHER_TEACHER_ID) return { id, role: 'TEACHER', status: 'ACTIVE' };
    return null;
};

const app = require('../../app');

describe('Lesson Topics Catalog & Question Topic Enforcement Routes', () => {
    let server;
    let baseUrl;

    const adminToken = jwt.sign({ sub: ADMIN_ID, role: 'ADMIN' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ sub: OWNER_TEACHER_ID, role: 'TEACHER' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const otherToken = jwt.sign({ sub: OTHER_TEACHER_ID, role: 'TEACHER' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

    const originals = {
        findLessonById: lessonsService.findLessonById,
        findChapterById: chaptersService.findChapterById,
        findSubjectById: subjectsService.findSubjectById,
        listTopicsByLesson: lessonTopicsService.listTopicsByLesson,
        createTopic: lessonTopicsService.createTopic,
        findTopicById: lessonTopicsService.findTopicById,
        findTopicByLessonAndCode: lessonTopicsService.findTopicByLessonAndCode,
        updateTopic: lessonTopicsService.updateTopic,
        countActiveQuestionsByTopic: lessonTopicsService.countActiveQuestionsByTopic,
        softDeleteTopic: lessonTopicsService.softDeleteTopic,
        findQuestionTypeById: questionTypesService.findQuestionTypeById,
        createQuestion: questionsService.createQuestion,
        findQuestionById: questionsService.findQuestionById,
        updateQuestion: questionsService.updateQuestion
    };

    before(async () => {
        await new Promise((resolve) => {
            server = app.listen(0, () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });
        });
    });

    afterEach(() => {
        Object.assign(lessonsService, { findLessonById: originals.findLessonById });
        Object.assign(chaptersService, { findChapterById: originals.findChapterById });
        Object.assign(subjectsService, { findSubjectById: originals.findSubjectById });
        Object.assign(lessonTopicsService, {
            listTopicsByLesson: originals.listTopicsByLesson,
            createTopic: originals.createTopic,
            findTopicById: originals.findTopicById,
            findTopicByLessonAndCode: originals.findTopicByLessonAndCode,
            updateTopic: originals.updateTopic,
            countActiveQuestionsByTopic: originals.countActiveQuestionsByTopic,
            softDeleteTopic: originals.softDeleteTopic
        });
        Object.assign(questionTypesService, { findQuestionTypeById: originals.findQuestionTypeById });
        Object.assign(questionsService, {
            createQuestion: originals.createQuestion,
            findQuestionById: originals.findQuestionById,
            updateQuestion: originals.updateQuestion
        });
    });

    after(async () => {
        authService.findActiveUserById = origFindActiveUserById;
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    function stubHierarchy() {
        lessonsService.findLessonById = async (id) => (id === LESSON_ID ? { id: LESSON_ID, chapter_id: CHAPTER_ID, name: 'Bài 1' } : null);
        chaptersService.findChapterById = async (id) => (id === CHAPTER_ID ? { id: CHAPTER_ID, subject_id: SUBJECT_ID, name: 'Chương 1' } : null);
        subjectsService.findSubjectById = async (id) => (id === SUBJECT_ID ? { id: SUBJECT_ID, created_by: OWNER_TEACHER_ID, name: 'Môn 1' } : null);
    }

    test('POST /lessons/:lessonId/topics enforces P-02 ownership and creates canonical topic', async () => {
        stubHierarchy();
        lessonTopicsService.createTopic = async ({ lessonId, code, name, orderNo }) => ({
            id: TOPIC_ID,
            lesson_id: lessonId,
            code,
            name,
            order_no: orderNo,
            topic_tag: code,
            total_questions: 0,
            active_questions: 0
        });

        const forbiddenRes = await fetch(`${baseUrl}/api/v1/lessons/${LESSON_ID}/topics`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${otherToken}`
            },
            body: JSON.stringify({ code: 'gioi_han', name: 'Giới hạn' })
        });
        assert.equal(forbiddenRes.status, 403);

        const okRes = await fetch(`${baseUrl}/api/v1/lessons/${LESSON_ID}/topics`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${ownerToken}`
            },
            body: JSON.stringify({ code: 'gioi_han', name: 'Giới hạn' })
        });
        assert.equal(okRes.status, 201);
        const okJson = await okRes.json();
        assert.equal(okJson.data.code, 'gioi_han');
        assert.equal(okJson.data.name, 'Giới hạn');
    });

    test('DELETE /topics/:topicId rejects when topic is referenced by active questions (409)', async () => {
        stubHierarchy();
        lessonTopicsService.findTopicById = async () => ({ id: TOPIC_ID, lesson_id: LESSON_ID, code: 'gioi_han', name: 'Giới hạn' });
        lessonTopicsService.countActiveQuestionsByTopic = async () => 2;

        const res = await fetch(`${baseUrl}/api/v1/topics/${TOPIC_ID}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        assert.equal(res.status, 409);
        const json = await res.json();
        assert.equal(json.code, 'TOPIC_HAS_QUESTIONS');
    });

    test('POST /questions requires valid topic from lesson_topics and normalizes canonical code', async () => {
        stubHierarchy();
        questionTypesService.findQuestionTypeById = async () => ({ id: TYPE_ID, code: 'SINGLE_CHOICE' });
        lessonTopicsService.findTopicByLessonAndCode = async (_lessonId, code) =>
            String(code).trim().toLowerCase() === 'gioi_han'
                ? { id: TOPIC_ID, lesson_id: LESSON_ID, code: 'gioi_han', name: 'Giới hạn' }
                : null;

        let capturedPayload = null;
        questionsService.createQuestion = async (payload) => {
            capturedPayload = payload;
            return { id: QUESTION_ID, ...payload, status: 'ACTIVE' };
        };

        const validBody = {
            lesson_id: LESSON_ID,
            type_id: TYPE_ID,
            difficulty_level: 'EASY',
            topic_tag: 'GIOI_HAN',
            content: 'Câu hỏi kiểm tra topic chuẩn',
            answer_spec: {
                schema_version: 1,
                kind: 'SINGLE_CHOICE',
                choices: [
                    { id: '11111111-1111-4111-8111-11111111111a', text: 'A', order_no: 1, is_correct: true },
                    { id: '11111111-1111-4111-8111-11111111111b', text: 'B', order_no: 2, is_correct: false }
                ]
            }
        };

        const invalidTopicRes = await fetch(`${baseUrl}/api/v1/questions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${otherToken}`
            },
            body: JSON.stringify({ ...validBody, topic_tag: 'tu_tao_ngoai_danh_sach' })
        });
        assert.equal(invalidTopicRes.status, 400);
        const invalidJson = await invalidTopicRes.json();
        assert.equal(invalidJson.code, 'TOPIC_NOT_IN_LESSON');

        const okRes = await fetch(`${baseUrl}/api/v1/questions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${otherToken}`
            },
            body: JSON.stringify(validBody)
        });
        assert.equal(okRes.status, 201);
        assert.equal(capturedPayload.topic_tag, 'gioi_han');
    });
});
