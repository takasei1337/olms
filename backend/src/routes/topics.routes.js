const express = require('express');
const router = express.Router();
const authenticate = require('../middlewares/authenticate');
const requireAdminOrTeacher = require('../middlewares/require-admin-or-teacher');
const lessonTopicsService = require('../services/lesson-topics.service');
const lessonsService = require('../services/lessons.service');
const chaptersService = require('../services/chapters.service');
const subjectsService = require('../services/subjects.service');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

router.use(authenticate);
router.use(requireAdminOrTeacher);

function validatePatchTopicInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return 'Request body must be a JSON object.';
    }

    const allowedFields = ['code', 'name', 'description', 'order_no'];
    const unsupportedFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
    if (unsupportedFields.length > 0) {
        return 'Request contains unsupported fields.';
    }

    if (Object.keys(body).length === 0) {
        return 'At least one field is required for update.';
    }

    if (Object.prototype.hasOwnProperty.call(body, 'code')) {
        if (typeof body.code !== 'string' || !body.code.trim()) {
            return 'code must be a non-empty string.';
        }
        if (body.code.trim().length > 100) {
            return 'code must not exceed 100 characters.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'name')) {
        if (typeof body.name !== 'string' || !body.name.trim()) {
            return 'name must be a non-empty string.';
        }
        if (body.name.trim().length > 150) {
            return 'name must not exceed 150 characters.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'description') && body.description !== null) {
        if (typeof body.description !== 'string') {
            return 'description must be a string or null.';
        }
        if (body.description.trim().length > 1000) {
            return 'description must not exceed 1000 characters.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'order_no')) {
        if (!Number.isInteger(body.order_no) || body.order_no < 0) {
            return 'order_no must be a non-negative integer.';
        }
    }

    return null;
}

async function resolveOwnedTopic(req, res, actionLabel) {
    const { topicId } = req.params;
    if (!UUID_REGEX.test(topicId)) {
        res.status(400).json({
            success: false,
            code: 'VALIDATION_ERROR',
            message: 'Invalid topic ID format.',
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    const existingTopic = await lessonTopicsService.findTopicById(topicId);
    if (!existingTopic) {
        res.status(404).json({
            success: false,
            code: 'TOPIC_NOT_FOUND',
            message: 'Topic not found.',
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    const lesson = await lessonsService.findLessonById(existingTopic.lesson_id);
    const chapter = lesson ? await chaptersService.findChapterById(lesson.chapter_id) : null;
    const subject = chapter ? await subjectsService.findSubjectById(chapter.subject_id) : null;

    if (req.currentUser.role === 'TEACHER' && (!subject || subject.created_by !== req.currentUser.id)) {
        res.status(403).json({
            success: false,
            code: 'FORBIDDEN',
            message: `You do not have permission to ${actionLabel} this topic.`,
            data: null,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
        return null;
    }

    return existingTopic;
}

// 1. PATCH /api/v1/topics/:topicId - Cập nhật chủ đề chuẩn
router.patch('/:topicId', async (req, res, next) => {
    try {
        const validationError = validatePatchTopicInput(req.body);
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

        const existingTopic = await resolveOwnedTopic(req, res, 'update');
        if (!existingTopic) return;

        const updatedTopic = await lessonTopicsService.updateTopic(
            existingTopic.id,
            req.body,
            existingTopic
        );

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Topic updated successfully.',
            data: updatedTopic,
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                success: false,
                code: 'CONFLICT',
                message: 'Topic with this code already exists in this lesson.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }
        next(error);
    }
});

// 2. DELETE /api/v1/topics/:topicId - Xóa mềm chủ đề chuẩn
router.delete('/:topicId', async (req, res, next) => {
    try {
        const existingTopic = await resolveOwnedTopic(req, res, 'delete');
        if (!existingTopic) return;

        const activeQuestionsCount = await lessonTopicsService.countActiveQuestionsByTopic(
            existingTopic.lesson_id,
            existingTopic.code
        );
        if (activeQuestionsCount > 0) {
            return res.status(409).json({
                success: false,
                code: 'TOPIC_HAS_QUESTIONS',
                message: 'Cannot delete topic that contains active questions.',
                data: null,
                trace_id: req.traceId,
                timestamp: new Date().toISOString()
            });
        }

        await lessonTopicsService.softDeleteTopic(existingTopic.id, req.currentUser.id);

        return res.status(200).json({
            success: true,
            code: 'SUCCESS',
            message: 'Topic deleted successfully.',
            data: { id: existingTopic.id },
            trace_id: req.traceId,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
