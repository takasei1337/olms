const express = require('express');
const router = express.Router();
const authenticate = require('../middlewares/authenticate');
const requireAdminOrTeacher = require('../middlewares/require-admin-or-teacher');
const questionsService = require('../services/questions.service');
const questionTypesService = require('../services/question-types.service');
const lessonsService = require('../services/lessons.service');
const lessonTopicsService = require('../services/lesson-topics.service');
const {validateAnswerSpec, UUID_REGEX} = require('../validators/answer-spec.validator');

router.use(authenticate);
router.use(requireAdminOrTeacher);

const VALID_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'];
const VALID_DIFFICULTY_LEVELS = ['EASY', 'MEDIUM', 'HARD'];

function validateCreateQuestionBody(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return 'Request body must be a JSON object.';
    }

    const allowedFields = [
        'lesson_id',
        'type_id',
        'difficulty_level',
        'topic_tag',
        'content',
        'media_url',
        'explanation',
        'requested_status',
        'answer_spec'
    ];

    const unsupported = Object.keys(body).filter(k => !allowedFields.includes(k));
    if (unsupported.length > 0) {
        return 'Request contains unsupported fields.';
    }

    if (typeof body.lesson_id !== 'string' || !UUID_REGEX.test(body.lesson_id)) {
        return 'lesson_id is required and must be a valid UUID.';
    }

    if (typeof body.type_id !== 'string' || !UUID_REGEX.test(body.type_id)) {
        return 'type_id is required and must be a valid UUID.';
    }

    if (typeof body.difficulty_level !== 'string' || !VALID_DIFFICULTY_LEVELS.includes(body.difficulty_level)) {
        return `difficulty_level is required and must be one of: ${VALID_DIFFICULTY_LEVELS.join(', ')}.`;
    }

    if (typeof body.topic_tag !== 'string' || !body.topic_tag.trim()) {
        return 'topic_tag is required and must be selected from the lesson topic catalog.';
    }
    if (body.topic_tag.trim().length > 100) {
        return 'topic_tag must not exceed 100 characters.';
    }

    if (typeof body.content !== 'string' || !body.content.trim()) {
        return 'content is required and must be a non-empty string.';
    }

    if (Object.prototype.hasOwnProperty.call(body, 'media_url') && body.media_url !== null) {
        if (typeof body.media_url !== 'string') {
            return 'media_url must be a string or null.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'explanation') && body.explanation !== null) {
        if (typeof body.explanation !== 'string') {
            return 'explanation must be a string or null.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'requested_status')) {
        if (!['DRAFT', 'ACTIVE'].includes(body.requested_status)) {
            return 'requested_status must be DRAFT or ACTIVE.';
        }
    }

    if (!body.answer_spec || typeof body.answer_spec !== 'object' || Array.isArray(body.answer_spec)) {
        return 'answer_spec is required and must be an object.';
    }

    return null;
}

function validatePatchQuestionBody(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return 'Request body must be a JSON object.';
    }

    const allowedFields = [
        'lesson_id',
        'type_id',
        'difficulty_level',
        'topic_tag',
        'content',
        'media_url',
        'explanation',
        'requested_status',
        'answer_spec'
    ];

    const unsupported = Object.keys(body).filter(k => !allowedFields.includes(k));
    if (unsupported.length > 0) {
        return 'Request contains unsupported fields.';
    }

    if (Object.keys(body).length === 0) {
        return 'At least one field is required for update.';
    }

    if (Object.prototype.hasOwnProperty.call(body, 'lesson_id')) {
        if (typeof body.lesson_id !== 'string' || !UUID_REGEX.test(body.lesson_id)) {
            return 'lesson_id must be a valid UUID.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'type_id')) {
        if (typeof body.type_id !== 'string' || !UUID_REGEX.test(body.type_id)) {
            return 'type_id must be a valid UUID.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'difficulty_level')) {
        if (typeof body.difficulty_level !== 'string' || !VALID_DIFFICULTY_LEVELS.includes(body.difficulty_level)) {
            return `difficulty_level must be one of: ${VALID_DIFFICULTY_LEVELS.join(', ')}.`;
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'topic_tag')) {
        if (typeof body.topic_tag !== 'string' || !body.topic_tag.trim()) {
            return 'topic_tag must be a non-empty string selected from the lesson topic catalog.';
        }
        if (body.topic_tag.trim().length > 100) {
            return 'topic_tag must not exceed 100 characters.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'content')) {
        if (typeof body.content !== 'string' || !body.content.trim()) {
            return 'content must be a non-empty string.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'media_url') && body.media_url !== null) {
        if (typeof body.media_url !== 'string') {
            return 'media_url must be a string or null.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'explanation') && body.explanation !== null) {
        if (typeof body.explanation !== 'string') {
            return 'explanation must be a string or null.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'requested_status')) {
        if (!['DRAFT', 'ACTIVE'].includes(body.requested_status)) {
            return 'requested_status must be DRAFT or ACTIVE.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'answer_spec')) {
        if (!body.answer_spec || typeof body.answer_spec !== 'object' || Array.isArray(body.answer_spec)) {
            return 'answer_spec must be an object.';
        }
    }

    return null;
}

// 1. GET /api/v1/questions - Tìm kiếm, lọc, phân trang câu hỏi
router.get('/', async (req, res, next) => {
    try {
        const {
            q = '',
            subject_id,
            chapter_id,
            lesson_id,
            topic_tag,
            type_id,
            difficulty_level,
            status,
            page: rawPage = 1,
            page_size: rawPageSize = 20
        } = req.query;

        if (subject_id && !UUID_REGEX.test(subject_id)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid subject_id format.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (chapter_id && !UUID_REGEX.test(chapter_id)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid chapter_id format.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (lesson_id && !UUID_REGEX.test(lesson_id)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid lesson_id format.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (topic_tag !== undefined && (typeof topic_tag !== 'string' || topic_tag.trim().length > 100)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'topic_tag must be a string with at most 100 characters.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (type_id && !UUID_REGEX.test(type_id)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid type_id format.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (difficulty_level && !VALID_DIFFICULTY_LEVELS.includes(difficulty_level)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: `difficulty_level must be one of: ${VALID_DIFFICULTY_LEVELS.join(', ')}.`,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (status && !VALID_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: `status must be one of: ${VALID_STATUSES.join(', ')}.`,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const page = Number(rawPage);
        const pageSize = Number(rawPageSize);

        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'page must be a positive integer and page_size must be an integer between 1 and 100.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        const normalizedTopicTag = typeof topic_tag === 'string' && topic_tag.trim()
            ? topic_tag.trim()
            : null;

        const {questions, total} = await questionsService.findQuestions({
            from,
            to,
            q: String(q).trim(),
            subject_id,
            chapter_id,
            lesson_id,
            topic_tag: normalizedTopicTag,
            type_id,
            difficulty_level,
            status
        });

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Questions retrieved successfully.',
            data: questions,
            meta: {
                page,
                page_size: pageSize,
                total_items: total,
                total_pages: Math.ceil(total / pageSize)
            },
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 2. POST /api/v1/questions - Tạo câu hỏi
router.post('/', async (req, res, next) => {
    try {
        const validationError = validateCreateQuestionBody(req.body);
        if (validationError) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: validationError,
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const {
            lesson_id,
            type_id,
            difficulty_level,
            topic_tag,
            content,
            media_url,
            explanation,
            requested_status,
            answer_spec
        } = req.body;

        const questionType = await questionTypesService.findQuestionTypeById(type_id);
        if (!questionType) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid type_id or question type not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const answerSpecError = validateAnswerSpec(answer_spec, questionType.code, content);
        if (answerSpecError) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: answerSpecError,
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingLesson = await lessonsService.findLessonById(lesson_id);
        if (!existingLesson) {
            return res.status(404).json({
                success: false,
                code: 'LESSON_NOT_FOUND',
                message: 'Lesson not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const matchedTopic = await lessonTopicsService.findTopicByLessonAndCode(lesson_id, topic_tag);
        if (!matchedTopic) {
            return res.status(400).json({
                success: false,
                code: 'TOPIC_NOT_IN_LESSON',
                message: 'Chủ đề không thuộc danh sách chủ đề chuẩn của bài học này.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const createdQuestion = await questionsService.createQuestion({
            lesson_id,
            type_id,
            difficulty_level,
            topic_tag: matchedTopic.code,
            content: content.trim(),
            media_url: media_url ?? null,
            explanation: explanation ?? null,
            requested_status: requested_status ?? 'DRAFT',
            answer_spec,
            created_by: req.currentUser.id
        });

        return res.status(201).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question created successfully.',
            data: createdQuestion,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 3. GET /api/v1/questions/:questionId - Chi tiết câu hỏi
router.get('/:questionId', async (req, res, next) => {
    try {
        const {questionId} = req.params;

        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const question = await questionsService.findQuestionById(questionId);
        if (!question) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        delete question._rawVersion;

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question retrieved successfully.',
            data: question,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 4. PATCH /api/v1/questions/:questionId - Cập nhật câu hỏi
router.patch('/:questionId', async (req, res, next) => {
    try {
        const {questionId} = req.params;

        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const validationError = validatePatchQuestionBody(req.body);
        if (validationError) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: validationError,
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await questionsService.findQuestionById(questionId);
        if (!existingQuestion) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Ownership check: TEACHER can only update their own question
        if (req.currentUser.role === 'TEACHER' && existingQuestion.created_by !== req.currentUser.id) {
            return res.status(403).json({
                success: false,
                code: 'FORBIDDEN',
                message: 'You do not have permission to update this question.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const targetTypeId = req.body.type_id || existingQuestion.type_id;
        const targetContent = req.body.content || existingQuestion.content;

        if (req.body.type_id || req.body.answer_spec) {
            const questionType = await questionTypesService.findQuestionTypeById(targetTypeId);
            if (!questionType) {
                return res.status(400).json({
                    success: false,
                    code: 'VALIDATION_ERROR',
                    message: 'Invalid type_id or question type not found.',
                    data: null,
                    trace_id: req.traceId,
                    timestamp: new Date().toISOString()
                });
            }

            const specToValidate = req.body.answer_spec || existingQuestion.answer_spec;
            const answerSpecError = validateAnswerSpec(specToValidate, questionType.code, targetContent);
            if (answerSpecError) {
                return res.status(400).json({
                    success: false,
                    code: 'VALIDATION_ERROR',
                    message: answerSpecError,
                    data: null,
                    trace_id: req.traceId,
                    timestamp: new Date().toISOString()
                });
            }
        }

        const targetLessonId = Object.prototype.hasOwnProperty.call(req.body, 'lesson_id')
            ? req.body.lesson_id
            : existingQuestion.lesson_id;
        const targetTopicTag = Object.prototype.hasOwnProperty.call(req.body, 'topic_tag')
            ? req.body.topic_tag.trim()
            : existingQuestion.topic_tag;

        if (!targetLessonId) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'lesson_id is required.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }
        if (!targetTopicTag || !String(targetTopicTag).trim()) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'topic_tag is required and must be selected from the lesson topic catalog.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingLesson = await lessonsService.findLessonById(targetLessonId);
        if (!existingLesson) {
            return res.status(404).json({
                success: false,
                code: 'LESSON_NOT_FOUND',
                message: 'Lesson not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const matchedTopic = await lessonTopicsService.findTopicByLessonAndCode(targetLessonId, targetTopicTag);
        if (!matchedTopic) {
            return res.status(400).json({
                success: false,
                code: 'TOPIC_NOT_IN_LESSON',
                message: 'Chủ đề không thuộc danh sách chủ đề chuẩn của bài học này.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const normalizedUpdates = {
            ...req.body,
            topic_tag: matchedTopic.code
        };

        const updatedQuestion = await questionsService.updateQuestion(
            questionId,
            normalizedUpdates,
            existingQuestion,
            req.currentUser.id
        );

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question updated successfully.',
            data: updatedQuestion,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 5. PATCH /api/v1/questions/:questionId/status - Chuyển trạng thái câu hỏi
router.patch('/:questionId/status', async (req, res, next) => {
    try {
        const {questionId} = req.params;

        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Request body must be a JSON object.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const allowedFields = ['status'];
        const unsupported = Object.keys(req.body).filter(k => !allowedFields.includes(k));
        if (unsupported.length > 0) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Request contains unsupported fields.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (!req.body.status || !VALID_STATUSES.includes(req.body.status)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: `status is required and must be one of: ${VALID_STATUSES.join(', ')}.`,
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await questionsService.findQuestionById(questionId);
        if (!existingQuestion) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Ownership check
        if (req.currentUser.role === 'TEACHER' && existingQuestion.created_by !== req.currentUser.id) {
            return res.status(403).json({
                success: false,
                code: 'FORBIDDEN',
                message: 'You do not have permission to update status for this question.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Prevent activating a question flagged as potential duplicate unless overridden
        if (req.body.status === 'ACTIVE' && questionsService.isDuplicateBlocked(existingQuestion)) {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Cannot activate question flagged as potential duplicate without AI override.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const updated = await questionsService.updateQuestionStatus(questionId, req.body.status);

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question status updated successfully.',
            data: updated,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 6. DELETE /api/v1/questions/:questionId - Xóa mềm câu hỏi
router.delete('/:questionId', async (req, res, next) => {
    try {
        const {questionId} = req.params;

        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await questionsService.findQuestionById(questionId);
        if (!existingQuestion) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Ownership check
        if (req.currentUser.role === 'TEACHER' && existingQuestion.created_by !== req.currentUser.id) {
            return res.status(403).json({
                success: false,
                code: 'FORBIDDEN',
                message: 'You do not have permission to delete this question.',
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Cannot delete questions used in exams
        const isUsed = await questionsService.isQuestionUsedInExams(questionId);
        if (isUsed) {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Cannot delete question that is already used in exams.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        await questionsService.softDeleteQuestion(questionId, req.currentUser.id);

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question deleted successfully.',
            data: {},
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 7. POST /api/v1/questions/:questionId/ai-recheck - Kiểm tra lại trùng lặp AI (MVP Extension)
router.post('/:questionId/ai-recheck', async (req, res, next) => {
    try {
        const {questionId} = req.params;

        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await questionsService.findQuestionById(questionId);
        if (!existingQuestion) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Ownership check: TEACHER can only recheck their own question, ADMIN can recheck any
        if (req.currentUser.role === 'TEACHER' && existingQuestion.created_by !== req.currentUser.id) {
            return res.status(403).json({
                success: false,
                code: 'FORBIDDEN',
                message: 'You do not have permission to recheck AI for this question.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Status check: Only questions in DRAFT status can be rechecked
        if (existingQuestion.status !== 'DRAFT') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Only questions in DRAFT status can be rechecked for AI duplicates.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        // Override check: Cannot recheck questions that have already been overridden
        if (existingQuestion.is_duplicate_overridden === true || existingQuestion.ai_check_status === 'OVERRIDDEN') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Cannot recheck question that has already been overridden.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const updated = await questionsService.recheckQuestionAi(questionId);

        const isTimeout = updated.ai_check_status === 'SKIPPED_TIMEOUT';
        const message = isTimeout
            ? 'AI duplicate check timed out. Please try again later.'
            : 'AI duplicate check completed successfully.';

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message,
            data: updated,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        if (error.code === 'ERR_VERSION_MISMATCH_DISCARDED') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Question version was updated concurrently. AI check result discarded.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }
        if (error.code === 'ERR_OVERRIDE_PROTECTED') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Question has been overridden concurrently. Cannot overwrite override.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }
        next(error);
    }
});

async function resolveQuestionForMutation(req, res, actionLabel) {
    const {questionId} = req.params;
    if (!UUID_REGEX.test(questionId)) {
        res.status(400).json({
            success: false,
            code: 'VALIDATION_ERROR',
            message: 'Invalid question ID format.',
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    const existingQuestion = await questionsService.findQuestionById(questionId);
    if (!existingQuestion) {
        res.status(404).json({
            success: false,
            code: 'QUESTION_NOT_FOUND',
            message: 'Question not found.',
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    if (req.currentUser.role === 'TEACHER' && existingQuestion.created_by !== req.currentUser.id) {
        res.status(403).json({
            success: false,
            code: 'FORBIDDEN',
            message: `You do not have permission to ${actionLabel} this question.`,
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    return existingQuestion;
}

// 8. POST /api/v1/questions/:questionId/ai-override - Duyệt bỏ qua cảnh báo trùng AI
router.post('/:questionId/ai-override', async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Request body must be a JSON object.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const unsupported = Object.keys(req.body).filter(k => k !== 'reason');
        if (unsupported.length > 0) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Request contains unsupported fields.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        if (typeof req.body.reason !== 'string' || !req.body.reason.trim()) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'reason is required and must be a non-empty string.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await resolveQuestionForMutation(req, res, 'override AI warning for');
        if (!existingQuestion) return;

        if (existingQuestion.is_duplicate_overridden === true || existingQuestion.ai_check_status === 'OVERRIDDEN') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Question AI warning has already been overridden.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const updated = await questionsService.overrideQuestionAi(req.params.questionId, {
            reason: req.body.reason,
            overriddenBy: req.currentUser.id,
            existingQuestion,
            requestMeta: {
                ip: req.ip,
                userAgent: req.get('user-agent')
            }
        });

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question AI warning overridden successfully.',
            data: updated,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 9. POST /api/v1/questions/:questionId/clone - Nhân bản câu hỏi thành câu mới DRAFT
router.post('/:questionId/clone', async (req, res, next) => {
    try {
        const existingQuestion = await resolveQuestionForMutation(req, res, 'clone');
        if (!existingQuestion) return;

        const cloned = await questionsService.cloneQuestion(existingQuestion, req.currentUser.id);

        return res.status(201).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question cloned successfully.',
            data: cloned,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

// 10. GET /api/v1/questions/:questionId/versions - Tra cứu các phiên bản câu hỏi
router.get('/:questionId/versions', async (req, res, next) => {
    try {
        const {questionId} = req.params;
        if (!UUID_REGEX.test(questionId)) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_ERROR',
                message: 'Invalid question ID format.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const existingQuestion = await questionsService.findQuestionById(questionId);
        if (!existingQuestion) {
            return res.status(404).json({
                success: false,
                code: 'QUESTION_NOT_FOUND',
                message: 'Question not found.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        const versions = await questionsService.findQuestionVersions(questionId);

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Question versions retrieved successfully.',
            data: versions,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;

