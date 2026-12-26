const express = require('express');
const multer = require('multer');
const fs = require('node:fs');
const path = require('node:path');
const supabase = require('../config/supabase');
const authenticate = require('../middlewares/authenticate');
const requireAdminOrTeacher = require('../middlewares/require-admin-or-teacher');
const omrService = require('../services/omr.service');
const omrPrintService = require('../services/omr-print.service');
const omrZipGradeService = require('../services/omr-zipgrade.service');
const omrStorageService = require('../services/omr-storage.service');
const { STANDARD_40_TEMPLATE } = require('../constants/omr-templates');

const router = express.Router();

const uploadImages = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 15 * 1024 * 1024, // 15MB per scan image
        files: 50
    }
});

const uploadCsv = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB CSV
    }
});

function sendSuccess(res, req, status, code, message, data) {
    return res.status(status).json({
        success: true,
        code,
        message,
        data,
        trace_id: req.traceId,
        timestamp: new Date().toISOString()
    });
}

function sendError(res, req, status, code, message) {
    return res.status(status).json({
        success: false,
        code,
        message,
        data: null,
        trace_id: req.traceId,
        timestamp: new Date().toISOString()
    });
}

// =====================================================================
// 0. GET /omr/templates - Danh mục mẫu phiếu OMR
// =====================================================================
router.get('/omr/templates', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { data: dbTemplates, error } = await supabase
            .from('form_templates')
            .select('id, code, name, version, num_questions, is_active, layout_config')
            .is('deleted_at', null)
            .order('code', { ascending: true });

        if (error) {
            return sendError(res, req, 500, 'DATABASE_ERROR', 'Không thể truy vấn danh mục mẫu phiếu từ cơ sở dữ liệu: ' + error.message);
        }

        const templates = (dbTemplates || []).map(t => ({
            id: t.id,
            code: t.code,
            name: t.name,
            version: t.version,
            num_questions: t.num_questions,
            num_choices: t.layout_config?.num_choices || 4,
            student_code_digits: t.layout_config?.roi?.student_code?.digits || 6,
            variant_code_digits: t.layout_config?.roi?.variant_code?.digits || 3,
            is_active: Boolean(t.is_active)
        }));

        return sendSuccess(res, req, 200, 'TEMPLATES_RETRIEVED', 'Danh mục mẫu phiếu OMR thành công.', templates);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'TEMPLATES_FAILED', err.message);
    }
});

// =====================================================================
// 1. POST /exams/:examId/print-files
// =====================================================================
router.post('/exams/:examId/print-files', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { examId } = req.params;
        const options = req.body || {};
        const currentUser = req.currentUser || req.user;
        await omrService.checkExamAccess(examId, currentUser);
        const result = await omrPrintService.generatePrintFiles(examId, options);
        return sendSuccess(res, req, 200, 'PRINT_FILES_GENERATED', 'Print files generated successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'PRINT_GENERATION_FAILED', err.message);
    }
});

// =====================================================================
// 1b. GET /exams/:examId/print-files - List existing generated print files
// =====================================================================
router.get('/exams/:examId/print-files', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { examId } = req.params;
        const currentUser = req.currentUser || req.user;
        await omrService.checkExamAccess(examId, currentUser);
        const result = await omrPrintService.listPrintFiles(examId);
        return sendSuccess(res, req, 200, 'SUCCESS', 'Print files retrieved successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'PRINT_LIST_FAILED', err.message);
    }
});

// =====================================================================
// 2. GET /exams/:examId/print-files/download
// =====================================================================
router.get('/exams/:examId/print-files/download', async (req, res) => {
    try {
        const { examId } = req.params;
        const { token, file } = req.query;

        if (!token) {
            return sendError(res, req, 401, 'TOKEN_REQUIRED', 'Download token is required.');
        }

        const payload = omrStorageService.verifyDownloadToken(token);
        if (payload.exam_id !== examId) {
            return sendError(res, req, 403, 'FORBIDDEN', 'Token does not match requested exam.');
        }

        const safeFileName = path.basename(file || payload.file_name || 'document.pdf');
        const artifactPath = omrStorageService.resolveArtifactPath(examId, safeFileName);

        if (!fs.existsSync(artifactPath)) {
            return sendError(res, req, 404, 'FILE_NOT_FOUND', 'Requested file does not exist on disk.');
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
        const stream = fs.createReadStream(artifactPath);
        return stream.pipe(res);
    } catch (err) {
        return sendError(res, req, err.status || 401, err.code || 'DOWNLOAD_FAILED', err.message);
    }
});

// =====================================================================
// 3. POST /exams/:examId/omr/scans
// =====================================================================
router.post('/exams/:examId/omr/scans', authenticate, requireAdminOrTeacher, uploadImages.array('files', 50), async (req, res) => {
    try {
        const { examId } = req.params;
        const files = req.files || [];
        const options = {
            templateCode: req.body?.template_code || 'OLMS_STANDARD_40',
            asyncProcess: req.body?.async_process === 'true' || req.body?.async_process === true
        };

        const currentUser = req.currentUser || req.user;
        const result = await omrService.uploadScans(examId, files, currentUser, options);
        return sendSuccess(res, req, 201, 'SCANS_UPLOADED', 'Scans uploaded and processed successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'UPLOAD_FAILED', err.message);
    }
});

// =====================================================================
// 4. GET /exams/:examId/omr/scans
// =====================================================================
router.get('/exams/:examId/omr/scans', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { examId } = req.params;
        const currentUser = req.currentUser || req.user;
        const result = await omrService.listScans(examId, req.query, currentUser);
        return sendSuccess(res, req, 200, 'SCANS_LISTED', 'Scans retrieved successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'LIST_SCANS_FAILED', err.message);
    }
});

// =====================================================================
// 5. GET /omr/scans/:scanId
// =====================================================================
router.get('/omr/scans/:scanId', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { scanId } = req.params;
        const currentUser = req.currentUser || req.user;
        const result = await omrService.getScanForReview(scanId, currentUser);
        return sendSuccess(res, req, 200, 'SCAN_RETRIEVED', 'Scan retrieved successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'SCAN_RETRIEVAL_FAILED', err.message);
    }
});

// =====================================================================
// 6. GET /omr/scans/:scanId/image
// =====================================================================
router.get('/omr/scans/:scanId/image', async (req, res) => {
    try {
        const { scanId } = req.params;
        const { token } = req.query;

        if (!token) {
            return sendError(res, req, 401, 'TOKEN_REQUIRED', 'Image download token is required.');
        }

        const payload = omrStorageService.verifyDownloadToken(token);
        if (payload.scan_id !== scanId) {
            return sendError(res, req, 403, 'FORBIDDEN', 'Token does not match requested scan.');
        }

        const filePath = payload.file_path;
        if (!filePath || !fs.existsSync(filePath)) {
            return sendError(res, req, 404, 'IMAGE_NOT_FOUND', 'Image file does not exist on disk.');
        }

        const ext = path.extname(filePath).toLowerCase();
        const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        const stream = fs.createReadStream(filePath);
        return stream.pipe(res);
    } catch (err) {
        return sendError(res, req, err.status || 401, err.code || 'IMAGE_FAILED', err.message);
    }
});

// =====================================================================
// 7. POST /omr/scans/:scanId/rescan
// =====================================================================
router.post('/omr/scans/:scanId/rescan', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { scanId } = req.params;
        const options = req.body || {};
        const currentUser = req.currentUser || req.user;
        const result = await omrService.rescan(scanId, options, currentUser);
        return sendSuccess(res, req, 200, 'SCAN_RESCANNED', 'Scan re-scanned successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'RESCAN_FAILED', err.message);
    }
});

// =====================================================================
// 8. PATCH /omr/scans/:scanId/detected-answers/:detectedAnswerId
// =====================================================================
router.patch('/omr/scans/:scanId/detected-answers/:detectedAnswerId', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { scanId, detectedAnswerId } = req.params;
        const currentUser = req.currentUser || req.user;
        const result = await omrService.correctDetectedAnswer(scanId, detectedAnswerId, req.body || {}, currentUser);
        return sendSuccess(res, req, 200, 'ANSWER_CORRECTED', 'Detected answer corrected successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'CORRECTION_FAILED', err.message);
    }
});

// =====================================================================
// 9. POST /omr/scans/:scanId/resolve
// =====================================================================
router.post('/omr/scans/:scanId/resolve', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { scanId } = req.params;
        const currentUser = req.currentUser || req.user;
        const result = await omrService.resolveScan(scanId, req.body || {}, currentUser);
        return sendSuccess(res, req, 200, 'SCAN_RESOLVED', 'Scan linked to participant submission successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'RESOLVE_FAILED', err.message);
    }
});

// =====================================================================
// 10. POST /omr/scans/:scanId/approve
// =====================================================================
router.post('/omr/scans/:scanId/approve', authenticate, requireAdminOrTeacher, async (req, res) => {
    try {
        const { scanId } = req.params;
        const currentUser = req.currentUser || req.user;
        const result = await omrService.approveScan(scanId, req.body || {}, currentUser);
        return sendSuccess(res, req, 200, 'SCAN_APPROVED', 'Scan approved and graded successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'APPROVE_FAILED', err.message);
    }
});

// =====================================================================
// 11. POST /exams/:examId/omr/zipgrade/import
// =====================================================================
router.post('/exams/:examId/omr/zipgrade/import', authenticate, requireAdminOrTeacher, uploadCsv.single('file'), async (req, res) => {
    try {
        const { examId } = req.params;

        let csvText = '';
        if (req.file && req.file.buffer) {
            csvText = req.file.buffer.toString('utf-8');
        } else if (req.body && req.body.csv_text) {
            csvText = req.body.csv_text;
        } else {
            return sendError(res, req, 400, 'CSV_REQUIRED', 'Please upload a CSV file or provide csv_text in body.');
        }

        const currentUser = req.currentUser || req.user;
        await omrService.checkExamAccess(examId, currentUser);

        const result = await omrZipGradeService.importZipGradeCsv(examId, csvText, currentUser?.id);
        return sendSuccess(res, req, 200, 'ZIPGRADE_IMPORTED', 'ZipGrade CSV imported and processed successfully.', result);
    } catch (err) {
        return sendError(res, req, err.status || 500, err.code || 'ZIPGRADE_IMPORT_FAILED', err.message);
    }
});

module.exports = router;
