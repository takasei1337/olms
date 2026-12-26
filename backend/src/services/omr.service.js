const fs = require('node:fs');
const crypto = require('node:crypto');
const supabase = require('../config/supabase');
const omrStorageService = require('./omr-storage.service');
const omrEngineService = require('./omr-engine.service');
const gradingService = require('./grading.service');
const { recordAuditLog } = require('./audit-logs.service');
const { matchParticipantByCode } = require('./student-mapping.helper');

function checkHasSourceImage(filePath) {
    if (!filePath || typeof filePath !== 'string') return false;
    if (filePath.endsWith('.csv') || filePath.includes('zipgrade-import')) return false;
    return fs.existsSync(filePath);
}

function normalizeDetectedAnswerRecord(row) {
    if (!row || typeof row !== 'object') return row;
    const origMeta = row.original_detection && typeof row.original_detection === 'object'
        ? row.original_detection
        : null;
    const manualNote = row.manual_override_note ?? origMeta?.manual_override_note ?? null;
    const history = Array.isArray(row.correction_history)
        ? row.correction_history
        : (Array.isArray(origMeta?.correction_history) ? origMeta.correction_history : []);

    return {
        ...row,
        manual_override_note: manualNote,
        correction_history: history
    };
}

function resolveCorrectionOptions(correction = {}) {
    if (Array.isArray(correction.corrected_options)) {
        return correction.corrected_options
            .map(v => String(v ?? '').trim().toUpperCase())
            .filter(Boolean);
    }
    if (Array.isArray(correction.selected_options)) {
        return correction.selected_options
            .map(v => String(v ?? '').trim().toUpperCase())
            .filter(Boolean);
    }
    if (correction.selected_value !== undefined && correction.selected_value !== null) {
        const trimmed = String(correction.selected_value).trim().toUpperCase();
        return trimmed ? [trimmed] : [];
    }
    return [];
}

class OmrService {
    constructor() {
        this._bgQueue = [];
        this._bgRunning = false;
    }

    /**
     * Enqueue a newly ingested scan for sequential background OMR grading
     * so rapid camera uploads return immediately without exhausting RAM.
     */
    enqueueBackgroundProcessing(job) {
        this._bgQueue.push(job);
        if (!this._bgRunning) {
            this._bgRunning = true;
            setImmediate(() => {
                void this._drainBackgroundQueue();
            });
        }
    }

    async _drainBackgroundQueue() {
        try {
            while (this._bgQueue.length > 0) {
                const job = this._bgQueue.shift();
                try {
                    await this.processSingleScan(
                        job.scanRow,
                        job.filePath,
                        job.templateCode,
                        job.totalQuestions,
                        job.examParticipants
                    );
                } catch (err) {
                    console.error('[OMR BG Worker] Unexpected error processing scan:', job?.scanRow?.id, err);
                }
            }
        } finally {
            this._bgRunning = false;
            if (this._bgQueue.length > 0) {
                this._bgRunning = true;
                setImmediate(() => {
                    void this._drainBackgroundQueue();
                });
            }
        }
    }

    /**
     * Execute OMR recognition & participant matching for a single scan_images row.
     */
    async processSingleScan(scanRow, filePath, effectiveTemplateCode, totalQuestions, examParticipants) {
        try {
            const result = await omrEngineService.processScan(filePath, {
                templateCode: effectiveTemplateCode,
                maxQuestions: totalQuestions
            });

            const observedStudentCode = result.observed_student_code || null;
            const pageNo = result.observed_page_no || 1;

            // Drop duplicate scans with the same observed MSSV/SBD and page in this exam.
            if (observedStudentCode) {
                const { data: existingDup } = await supabase
                    .from('scan_images')
                    .select('id, file_path, checksum, observed_student_code, page_no, association_status, processing_status, approval_status, created_at')
                    .eq('exam_id', scanRow.exam_id)
                    .eq('observed_student_code', observedStudentCode)
                    .eq('page_no', pageNo)
                    .neq('id', scanRow.id)
                    .not('processing_status', 'in', '(REJECTED,FAILED)')
                    .order('created_at', { ascending: true })
                    .limit(1)
                    .maybeSingle();

                if (existingDup) {
                    await supabase
                        .from('scan_images')
                        .delete()
                        .eq('id', scanRow.id);

                    if (filePath && filePath !== existingDup.file_path) {
                        try {
                            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                        } catch (_) {
                            // Ignore disk cleanup failure for discarded duplicate
                        }
                    }

                    return {
                        ...existingDup,
                        is_duplicate: true,
                        duplicate_reason: 'DUPLICATE_STUDENT_CODE'
                    };
                }
            }

            // Deterministic participant matching (no guessing)
            const matchRes = matchParticipantByCode(examParticipants || [], observedStudentCode);
            const autoAssociationStatus = matchRes.associationStatus;

            // Processing status per contract: PROCESSED vs NEEDS_REVIEW
            const summary = result.recognition_payload?.summary || {};
            const hasQualityIssue = !result.quality?.is_usable
                || (summary.multiple_count > 0)
                || (summary.ambiguous_count > 0)
                || (summary.blank_count === summary.total_questions)
                || (autoAssociationStatus === 'UNMATCHED');
            const processingStatus = hasQualityIssue ? 'NEEDS_REVIEW' : 'PROCESSED';

            // Normalize sharpness score to 0.00..1.00 for database constraint
            const normalizedSharpness = result.sharpness_score != null
                ? Math.min(1.0, Math.max(0, Number((result.sharpness_score / 100).toFixed(2))))
                : null;

            const now = new Date().toISOString();
            const { data: updatedScan, error: updateErr } = await supabase
                .from('scan_images')
                .update({
                    page_no: pageNo,
                    processing_status: processingStatus,
                    association_status: autoAssociationStatus,
                    sharpness_score: normalizedSharpness,
                    observed_student_code: observedStudentCode,
                    observed_variant_code: result.observed_variant_code,
                    recognition_payload: result.recognition_payload,
                    processed_at: now,
                    last_attempt_at: now
                })
                .eq('id', scanRow.id)
                .select('*')
                .single();

            if (!updateErr && updatedScan) {
                return updatedScan;
            }
            return scanRow;
        } catch (engineErr) {
            await supabase
                .from('scan_images')
                .update({
                    processing_status: 'REJECTED',
                    error_code: engineErr.code || 'OMR_PROCESSING_ERROR',
                    error_detail: engineErr.message,
                    last_attempt_at: new Date().toISOString()
                })
                .eq('id', scanRow.id);

            return {
                ...scanRow,
                processing_status: 'REJECTED',
                error_detail: engineErr.message
            };
        }
    }

    /**
     * Verify caller has ADMIN or TEACHER exam creator access (P-02 Ownership).
     */
    async checkExamAccess(examId, currentUser) {
        const { data: exam, error } = await supabase
            .from('exams')
            .select('id, code, name, total_questions, created_by, delivery_mode, deleted_at')
            .eq('id', examId)
            .is('deleted_at', null)
            .maybeSingle();

        if (error) throw error;
        if (!exam) {
            const err = new Error('Exam not found.');
            err.code = 'EXAM_NOT_FOUND';
            err.status = 404;
            throw err;
        }

        if (currentUser && currentUser.role !== 'ADMIN' && exam.created_by !== currentUser.id) {
            const err = new Error('You do not have permission to access or manage scans for this exam.');
            err.code = 'FORBIDDEN';
            err.status = 403;
            throw err;
        }

        return exam;
    }

    /**
     * Upload one or multiple OMR scan images for an exam.
     */
    async uploadScans(examId, files, currentUser, options = {}) {
        if (!Array.isArray(files) || files.length === 0) {
            const err = new Error('No image files provided.');
            err.code = 'NO_FILES_PROVIDED';
            err.status = 400;
            throw err;
        }

        const exam = await this.checkExamAccess(examId, currentUser);
        const totalQuestions = Number(exam?.total_questions || 0) || null;
        const effectiveTemplateCode = options.templateCode
            || (totalQuestions && totalQuestions > 40 ? 'OLMS_STANDARD_MULTI' : 'OLMS_STANDARD_40');

        // Fetch all active participants once for unambiguous student matching
        const { data: examParticipants } = await supabase
            .from('participants')
            .select('id, student_code, student_user_id, variant_id')
            .eq('exam_id', examId)
            .is('deleted_at', null);

        const uploadedScans = [];

        for (const file of files) {
            // Save image securely to disk
            const saved = await omrStorageService.saveScanImage(examId, file.originalname, file.buffer);

            // Check for duplicate scan image in this exam
            const { data: existingScan } = await supabase
                .from('scan_images')
                .select('id, checksum, association_status, processing_status, approval_status, created_at')
                .eq('exam_id', examId)
                .eq('checksum', saved.checksum)
                .maybeSingle();

            if (existingScan) {
                uploadedScans.push({
                    ...existingScan,
                    is_duplicate: true,
                    original_filename: file.originalname
                });
                continue;
            }

            // Insert initial scan record per OpenAPI contract
            const { data: scanRow, error: insErr } = await supabase
                .from('scan_images')
                .insert({
                    exam_id: examId,
                    file_path: saved.filePath,
                    checksum: saved.checksum,
                    page_no: 1,
                    processing_status: 'QUEUED',
                    association_status: 'UNMATCHED',
                    approval_status: 'PENDING',
                    image_revision: 1
                })
                .select('*')
                .single();

            if (insErr) throw insErr;

            if (options.asyncProcess) {
                this.enqueueBackgroundProcessing({
                    scanRow,
                    filePath: saved.filePath,
                    templateCode: effectiveTemplateCode,
                    totalQuestions,
                    examParticipants: examParticipants || []
                });
                uploadedScans.push(scanRow);
            } else {
                const processedScan = await this.processSingleScan(
                    scanRow,
                    saved.filePath,
                    effectiveTemplateCode,
                    totalQuestions,
                    examParticipants || []
                );
                uploadedScans.push(processedScan);
            }
        }

        return {
            uploaded_count: uploadedScans.length,
            scans: uploadedScans
        };
    }

    /**
     * List scan images for an exam with pagination and filtering.
     */
    async listScans(examId, query = {}, currentUser) {
        await this.checkExamAccess(examId, currentUser);

        const page = Math.max(1, parseInt(query.page, 10) || 1);
        const pageSize = Math.min(100, Math.max(1, parseInt(query.page_size, 10) || 20));
        const offset = (page - 1) * pageSize;

        let baseQuery = supabase
            .from('scan_images')
            .select(`
                id,
                exam_id,
                submission_id,
                page_no,
                file_path,
                checksum,
                sharpness_score,
                uploaded_at,
                created_at,
                association_status,
                processing_status,
                approval_status,
                approved_at,
                image_revision,
                observed_student_code,
                observed_variant_code,
                binding_at,
                binding_note,
                submissions!fk_scan_images_submission_id (
                    id,
                    participant_id,
                    variant_id,
                    status,
                    raw_score,
                    participants (
                        id,
                        student_code,
                        full_name_snapshot
                    ),
                    exam_variants (
                        id,
                        variant_code
                    )
                )
            `, { count: 'exact' })
            .eq('exam_id', examId);

        if (query.association_status) {
            baseQuery = baseQuery.eq('association_status', query.association_status);
        }
        if (query.processing_status) {
            baseQuery = baseQuery.eq('processing_status', query.processing_status);
        }
        if (query.approval_status) {
            baseQuery = baseQuery.eq('approval_status', query.approval_status);
        }
        if (query.search) {
            baseQuery = baseQuery.or(`observed_student_code.ilike.%${query.search}%,observed_variant_code.ilike.%${query.search}%`);
        }

        const { data: rows, count, error } = await baseQuery
            .order('uploaded_at', { ascending: false })
            .range(offset, offset + pageSize - 1);

        if (error) throw error;

        const total = count || 0;
        const totalPages = Math.ceil(total / pageSize);

        // Add signed image preview URLs only if source image actually exists
        const mappedData = (rows || []).map(row => {
            const hasSourceImage = checkHasSourceImage(row.file_path);
            let imageUrl = null;
            if (hasSourceImage) {
                const signed = omrStorageService.generateDownloadToken({
                    scan_id: row.id,
                    file_path: row.file_path,
                    expires_in_sec: 7200
                });
                imageUrl = `/api/v1/omr/scans/${row.id}/image?token=${signed.token}`;
            }
            return {
                ...row,
                has_source_image: hasSourceImage,
                image_url: imageUrl
            };
        });

        return {
            total,
            page,
            page_size: pageSize,
            total_pages: totalPages,
            data: mappedData
        };
    }

    /**
     * Get detail of a single scan including answers and image url.
     */
    async getScanDetail(scanId, currentUser) {
        const { data: scan, error } = await supabase
            .from('scan_images')
            .select(`
                *,
                submissions!fk_scan_images_submission_id (
                    id,
                    participant_id,
                    variant_id,
                    status,
                    raw_score,
                    participants (
                        id,
                        student_code,
                        full_name_snapshot
                    ),
                    exam_variants (
                        id,
                        variant_code
                    ),
                    grades (
                        total_score,
                        correct_count,
                        wrong_count,
                        blank_count,
                        graded_at
                    )
                )
            `)
            .eq('id', scanId)
            .maybeSingle();

        if (error) throw error;
        if (!scan) {
            const err = new Error('Scan image not found.');
            err.code = 'SCAN_NOT_FOUND';
            err.status = 404;
            throw err;
        }

        const exam = await this.checkExamAccess(scan.exam_id, currentUser);

        // Generate signed token for viewing image only if source image actually exists
        const hasSourceImage = checkHasSourceImage(scan.file_path);
        let imageUrl = null;
        if (hasSourceImage) {
            const signed = omrStorageService.generateDownloadToken({
                scan_id: scan.id,
                file_path: scan.file_path,
                expires_in_sec: 7200
            });
            imageUrl = `/api/v1/omr/scans/${scan.id}/image?token=${signed.token}`;
        }

        // Answers resolution:
        // If linked to a submission, detected_answers table is the single source of truth (no silent fallback to recognition_payload).
        // If unlinked, read from scan.recognition_payload.detected_answers.
        let answers = [];
        let dataInconsistency = null;
        if (scan.submission_id) {
            const { data: dbAnswers, error: ansErr } = await supabase
                .from('detected_answers')
                .select('*')
                .eq('submission_id', scan.submission_id)
                .order('question_position', { ascending: true });

            if (ansErr) throw ansErr;

            answers = (dbAnswers || []).map(normalizeDetectedAnswerRecord);
            if (answers.length === 0) {
                dataInconsistency = 'Dữ liệu đáp án chi tiết trong CSDL đang trống hoặc chưa đồng bộ với bài làm đã liên kết.';
            } else if (hasSourceImage && exam?.total_questions && answers.length < Number(exam.total_questions)) {
                dataInconsistency = `Dữ liệu đáp án chi tiết bị thiếu (${answers.length}/${exam.total_questions} câu) so với cấu hình đề thi.`;
            }
        } else {
            answers = (scan.recognition_payload?.detected_answers || []).map(normalizeDetectedAnswerRecord);
        }

        return {
            ...scan,
            exam_total_questions: exam?.total_questions || null,
            has_source_image: hasSourceImage,
            image_url: imageUrl,
            data_inconsistency: dataInconsistency,
            detected_answers: answers
        };
    }

    // Older scans did not store bubble locations. Reconstruct them for display
    // only, never rewriting the scan, manual corrections, or linked answers.
    async getScanForReview(scanId, currentUser) {
        const scan = await this.getScanDetail(scanId, currentUser);
        const saved = scan.recognition_payload;
        if (!scan.has_source_image || Array.isArray(saved?.marks) ||
            !saved?.form_template_code || !Array.isArray(saved.detected_answers) || !saved.detected_answers.length) {
            return scan;
        }

        let fresh;
        try {
            const result = await omrEngineService.processScan(scan.file_path, {
                templateCode: saved.form_template_code,
                maxQuestions: scan.exam_total_questions
            });
            fresh = result.recognition_payload;
        } catch {
            // A missing or unreadable image must not block access to saved results.
            return scan;
        }

        const matches = fresh.observed_student_code === saved.observed_student_code
            && fresh.observed_variant_code === saved.observed_variant_code
            && fresh.observed_page_no === saved.observed_page_no
            && fresh.detected_answers.length === saved.detected_answers.length
            && fresh.detected_answers.every((row, i) => {
                const original = saved.detected_answers[i];
                return row.question_position === original?.question_position
                    && (original.manually_corrected || row.detection_status === original.detection_status)
                    && Array.isArray(original.detected_options)
                    && row.detected_options.join() === original.detected_options.join();
            });
        if (!matches) return scan;
        return { ...scan, recognition_payload: { ...saved, marks: fresh.marks } };
    }

    /**
     * Re-trigger OMR recognition on an existing scan.
     */
    async rescan(scanId, options = {}, currentUser) {
        const scan = await this.getScanDetail(scanId, currentUser);

        const hasSourceImage = checkHasSourceImage(scan.file_path);
        if (!hasSourceImage) {
            const err = new Error('Bản ghi nhập từ CSV không có ảnh nguồn');
            err.code = 'SOURCE_IMAGE_MISSING';
            err.status = 400;
            throw err;
        }

        if (scan.approval_status === 'APPROVED' && !options.force) {
            const err = new Error('Không thể nhận dạng lại: bài thi đã được duyệt và tính điểm.');
            err.code = 'SCAN_ALREADY_APPROVED';
            err.status = 409;
            throw err;
        }

        // Only replace manually corrected answers when explicitly confirmed via overwrite_manual = true
        const overwriteManual = options.overwrite_manual === true;

        const nextRevision = (scan.image_revision || 1) + 1;
        const totalQuestions = Number(scan.exam_total_questions || 0) || null;
        const effectiveTemplateCode = options.templateCode
            || scan.recognition_payload?.form_template_code
            || (totalQuestions && totalQuestions > 40 ? 'OLMS_STANDARD_MULTI' : 'OLMS_STANDARD_40');
        const result = await omrEngineService.processScan(scan.file_path, {
            templateCode: effectiveTemplateCode,
            maxQuestions: totalQuestions
        });

        const normalizedSharpness = result.sharpness_score != null
            ? Math.min(1.0, Math.max(0, Number((result.sharpness_score / 100).toFixed(2))))
            : null;
        const rescanSummary = result.recognition_payload?.summary || {};
        const rescanHasIssues = !result.quality?.is_usable
            || (rescanSummary.multiple_count > 0)
            || (rescanSummary.ambiguous_count > 0)
            || (rescanSummary.blank_count === rescanSummary.total_questions);
        const nextProcessingStatus = rescanHasIssues ? 'NEEDS_REVIEW' : 'PROCESSED';

        const now = new Date().toISOString();
        let preservedManualCount = 0;
        let overwrittenManualCount = 0;

        // Collect existing manual corrections from authoritative source before modifying anything
        const manualMap = new Map();
        if (scan.submission_id) {
            const { data: existingAnswers, error: existingErr } = await supabase
                .from('detected_answers')
                .select('*')
                .eq('submission_id', scan.submission_id);
            if (existingErr) throw existingErr;

            for (const a of existingAnswers || []) {
                if (a.manually_corrected) {
                    manualMap.set(a.question_position, normalizeDetectedAnswerRecord(a));
                }
            }
        } else {
            for (const a of scan.recognition_payload?.detected_answers || []) {
                if (a.manually_corrected) {
                    manualMap.set(a.question_position, normalizeDetectedAnswerRecord(a));
                }
            }
        }

        if (overwriteManual) {
            overwrittenManualCount = manualMap.size;
        } else {
            preservedManualCount = manualMap.size;
        }

        const freshAnswers = Array.isArray(result.recognition_payload?.detected_answers)
            ? result.recognition_payload.detected_answers
            : [];

        // Prepare updated recognition payload (preserving manual edits when unlinked or when !overwriteManual)
        const mergedPayloadAnswers = freshAnswers.map(ans => {
            const manual = manualMap.get(ans.question_position);
            if (manual && !overwriteManual) {
                return {
                    ...ans,
                    detection_status: manual.detection_status || ans.detection_status,
                    manually_corrected: true,
                    corrected_options: manual.corrected_options || [],
                    corrected_by: manual.corrected_by || null,
                    corrected_at: manual.corrected_at || null,
                    manual_override_note: manual.manual_override_note || null,
                    correction_history: manual.correction_history || []
                };
            }
            return { ...ans };
        });

        const nextRecognitionPayload = {
            ...(result.recognition_payload || {}),
            detected_answers: mergedPayloadAnswers
        };

        // Persist linked detected_answers first atomically with uniform object keys (prevents PostgREST null-fill 23502 violation)
        if (scan.submission_id && freshAnswers.length > 0) {
            const inserts = freshAnswers.map(ans => {
                const manual = manualMap.get(ans.question_position);
                const keepManual = Boolean(manual && !overwriteManual);
                const origDetection = keepManual
                    ? {
                        detected_options: ans.detected_options || [],
                        detection_status: ans.detection_status,
                        confidence: ans.confidence ?? null,
                        manual_override_note: manual.manual_override_note || null,
                        correction_history: manual.correction_history || []
                    }
                    : null;

                return {
                    submission_id: scan.submission_id,
                    scan_image_id: scanId,
                    question_position: ans.question_position,
                    detected_options: ans.detected_options || [],
                    fill_scores: ans.fill_scores || {},
                    confidence: ans.confidence ?? null,
                    detection_status: keepManual ? (manual.detection_status || ans.detection_status) : ans.detection_status,
                    manually_corrected: keepManual,
                    original_detection: origDetection,
                    corrected_options: keepManual ? (manual.corrected_options || []) : null,
                    corrected_by: keepManual ? (manual.corrected_by || null) : null,
                    corrected_at: keepManual ? (manual.corrected_at || null) : null
                };
            });

            const { error: upsertErr } = await supabase
                .from('detected_answers')
                .upsert(inserts, { onConflict: 'submission_id,question_position' });
            if (upsertErr) throw upsertErr;
        }

        const { error: updateErr } = await supabase
            .from('scan_images')
            .update({
                page_no: result.observed_page_no || scan.page_no || 1,
                processing_status: nextProcessingStatus,
                image_revision: nextRevision,
                sharpness_score: normalizedSharpness,
                observed_student_code: result.observed_student_code,
                observed_variant_code: result.observed_variant_code,
                recognition_payload: nextRecognitionPayload,
                processed_at: now,
                last_attempt_at: now
            })
            .eq('id', scanId)
            .select('*')
            .single();

        if (updateErr) throw updateErr;

        await recordAuditLog({
            actorUserId: currentUser?.id || null,
            action: 'OMR_RESCANNED',
            entityName: 'scan_images',
            entityId: scanId,
            oldValue: {
                image_revision: scan.image_revision || 1,
                processing_status: scan.processing_status
            },
            newValue: {
                image_revision: nextRevision,
                processing_status: nextProcessingStatus,
                overwrite_manual: overwriteManual,
                preserved_manual_count: preservedManualCount,
                overwritten_manual_count: overwrittenManualCount
            }
        });

        return this.getScanDetail(scanId, currentUser);
    }

    /**
     * Manually correct a single question answer on a scan.
     */
    async correctDetectedAnswer(scanId, detectedAnswerIdOrPos, correction, currentUser) {
        const scan = await this.getScanDetail(scanId, currentUser);

        if (scan.approval_status === 'APPROVED') {
            const err = new Error('Cannot correct answers on an approved scan.');
            err.code = 'SCAN_ALREADY_APPROVED';
            err.status = 409;
            throw err;
        }

        const updatedOptions = resolveCorrectionOptions(correction);
        const reason = String(correction.manual_override_note || correction.reason || '').trim() || 'Sửa đáp án qua giao diện giáo viên';
        const now = new Date().toISOString();
        const newStatus = updatedOptions.length > 0 ? 'SELECTED' : 'BLANK';
        let targetPos = null;

        if (scan.submission_id) {
            // Check if detectedAnswerIdOrPos is a UUID or question position number
            let query = supabase
                .from('detected_answers')
                .select('*')
                .eq('submission_id', scan.submission_id);

            if (/^[0-9a-f-]{36}$/i.test(String(detectedAnswerIdOrPos))) {
                query = query.eq('id', detectedAnswerIdOrPos);
            } else {
                targetPos = parseInt(detectedAnswerIdOrPos, 10);
                query = query.eq('question_position', targetPos);
            }

            const { data: existingAns, error: findErr } = await query.maybeSingle();
            if (findErr) throw findErr;
            if (!existingAns) {
                const err = new Error('Detected answer item not found.');
                err.code = 'ANSWER_NOT_FOUND';
                err.status = 404;
                throw err;
            }

            targetPos = existingAns.question_position;
            const prevOriginal = existingAns.original_detection && typeof existingAns.original_detection === 'object'
                ? existingAns.original_detection
                : {
                    detected_options: existingAns.detected_options || [],
                    detection_status: existingAns.detection_status,
                    confidence: existingAns.confidence ?? null
                };
            const prevHistory = Array.isArray(prevOriginal.correction_history) ? prevOriginal.correction_history : [];
            const historyEntry = {
                question_position: existingAns.question_position,
                previous_options: existingAns.manually_corrected ? (existingAns.corrected_options || []) : (existingAns.detected_options || []),
                corrected_options: updatedOptions,
                manual_override_note: reason,
                corrected_by: currentUser.id,
                corrected_at: now
            };
            const nextOriginalDetection = {
                ...prevOriginal,
                manual_override_note: reason,
                correction_history: [...prevHistory, historyEntry]
            };

            const { data: updated, error: updErr } = await supabase
                .from('detected_answers')
                .update({
                    corrected_options: updatedOptions,
                    manually_corrected: true,
                    corrected_by: currentUser.id,
                    corrected_at: now,
                    detection_status: newStatus,
                    original_detection: nextOriginalDetection
                })
                .eq('id', existingAns.id)
                .select('*')
                .single();

            if (updErr) throw updErr;

            return {
                message: 'Answer corrected successfully.',
                answer: normalizeDetectedAnswerRecord(updated)
            };
        } else {
            // Unlinked scan: update in recognition_payload JSON
            const payload = scan.recognition_payload || {};
            const answers = payload.detected_answers || [];
            targetPos = parseInt(detectedAnswerIdOrPos, 10);

            const ansItem = answers.find(a => a.question_position === targetPos);
            if (!ansItem) {
                const err = new Error(`Question position ${targetPos} not found in recognition payload.`);
                err.code = 'ANSWER_NOT_FOUND';
                err.status = 404;
                throw err;
            }

            const prevHistory = Array.isArray(ansItem.correction_history) ? ansItem.correction_history : [];
            const historyEntry = {
                question_position: ansItem.question_position,
                previous_options: ansItem.manually_corrected ? (ansItem.corrected_options || []) : (ansItem.detected_options || []),
                corrected_options: updatedOptions,
                manual_override_note: reason,
                corrected_by: currentUser.id,
                corrected_at: now
            };

            ansItem.manually_corrected = true;
            ansItem.corrected_options = updatedOptions;
            ansItem.corrected_by = currentUser.id;
            ansItem.corrected_at = now;
            ansItem.detection_status = newStatus;
            ansItem.manual_override_note = reason;
            ansItem.correction_history = [...prevHistory, historyEntry];

            const { error: payloadUpdErr } = await supabase
                .from('scan_images')
                .update({
                    recognition_payload: payload,
                    association_status: 'NEEDS_REVIEW'
                })
                .eq('id', scanId);
            if (payloadUpdErr) throw payloadUpdErr;

            return {
                message: 'Answer corrected in recognition payload.',
                answer: normalizeDetectedAnswerRecord(ansItem)
            };
        }
    }

    /**
     * Resolve candidate student identity and link scan image to a submission.
     */
    async resolveScan(scanId, resolution, currentUser) {
        const scan = await this.getScanDetail(scanId, currentUser);

        if (scan.association_status === 'LINKED') {
            const err = new Error('Scan is already linked to a submission.');
            err.code = 'SCAN_ALREADY_LINKED';
            err.status = 409;
            throw err;
        }

        const {
            student_id,
            participant_id,
            variant_id,
            binding_note
        } = resolution;

        if (!binding_note || binding_note.trim().length < 8) {
            const err = new Error('A binding_note of at least 8 characters is required.');
            err.code = 'BINDING_NOTE_TOO_SHORT';
            err.status = 400;
            throw err;
        }

        // 1. Resolve participant
        let resolvedParticipant = null;
        if (participant_id) {
            const { data: part } = await supabase
                .from('participants')
                .select('id, exam_id, student_user_id, student_code, variant_id')
                .eq('id', participant_id)
                .eq('exam_id', scan.exam_id)
                .is('deleted_at', null)
                .maybeSingle();
            resolvedParticipant = part;
        } else if (student_id) {
            const { data: allExamParticipants } = await supabase
                .from('participants')
                .select('id, exam_id, student_user_id, student_code, variant_id')
                .eq('exam_id', scan.exam_id)
                .is('deleted_at', null);

            const matchRes = matchParticipantByCode(allExamParticipants || [], student_id);
            if (matchRes.matchedParticipant) {
                resolvedParticipant = matchRes.matchedParticipant;
            } else if (matchRes.matchType === 'AMBIGUOUS') {
                const err = new Error(`Trùng mã thí sinh: tìm thấy ${matchRes.candidateCount} thí sinh phù hợp với mã "${student_id}". Vui lòng chọn thí sinh theo ID cụ thể.`);
                err.code = 'AMBIGUOUS_STUDENT_MATCH';
                err.status = 400;
                throw err;
            } else if (/^[0-9a-f-]{36}$/i.test(String(student_id))) {
                // If student_id is user_id UUID
                resolvedParticipant = (allExamParticipants || []).find(p => p.student_user_id === student_id) || null;
            }
        }

        if (!resolvedParticipant) {
            const err = new Error(`Không tìm thấy thí sinh với mã "${student_id || participant_id}" trong danh sách phòng thi của kỳ thi.`);
            err.code = 'PARTICIPANT_NOT_FOUND';
            err.status = 404;
            throw err;
        }

        // 2. Resolve variant
        let resolvedVariantId = variant_id || resolvedParticipant.variant_id;
        if (!resolvedVariantId && scan.observed_variant_code) {
            const { data: v } = await supabase
                .from('exam_variants')
                .select('id')
                .eq('exam_id', scan.exam_id)
                .eq('variant_code', scan.observed_variant_code)
                .is('deleted_at', null)
                .maybeSingle();
            if (v) resolvedVariantId = v.id;
        }

        if (!resolvedVariantId) {
            const err = new Error(`Mã đề thi "${scan.observed_variant_code || 'Chưa nhận dạng'}" không tồn tại trong kỳ thi này. Vui lòng kiểm tra hoặc chọn mã đề cụ thể.`);
            err.code = 'VARIANT_NOT_FOUND';
            err.status = 400;
            throw err;
        }

        // Ensure participant has variant_id set
        if (!resolvedParticipant.variant_id || resolvedParticipant.variant_id !== resolvedVariantId) {
            await supabase
                .from('participants')
                .update({ variant_id: resolvedVariantId })
                .eq('id', resolvedParticipant.id);
        }

        // 3. Ensure submission exists with source = 'PAPER'
        let submissionId = null;
        const { data: existingSub } = await supabase
            .from('submissions')
            .select('id, source, status')
            .eq('participant_id', resolvedParticipant.id)
            .maybeSingle();

        const now = new Date().toISOString();
        if (existingSub) {
            submissionId = existingSub.id;
            await supabase
                .from('submissions')
                .update({
                    source: 'PAPER',
                    variant_id: resolvedVariantId,
                    status: 'SUBMITTED',
                    submitted_at: now,
                    updated_at: now
                })
                .eq('id', submissionId);
        } else {
            const { data: newSub, error: subErr } = await supabase
                .from('submissions')
                .insert({
                    participant_id: resolvedParticipant.id,
                    exam_id: scan.exam_id,
                    variant_id: resolvedVariantId,
                    source: 'PAPER',
                    status: 'SUBMITTED',
                    started_at: now,
                    submitted_at: now
                })
                .select('id')
                .single();

            if (subErr) throw subErr;
            submissionId = newSub.id;
        }

        // 4. Update scan_images with submission_id and association_status = 'LINKED'
        const { error: bindErr } = await supabase
            .from('scan_images')
            .update({
                submission_id: submissionId,
                association_status: 'LINKED',
                binding_actor: currentUser.id,
                binding_at: now,
                binding_note: binding_note.trim()
            })
            .eq('id', scanId);

        if (bindErr) throw bindErr;

        // 5. Transfer detected answers from recognition_payload into detected_answers table
        const answers = scan.recognition_payload?.detected_answers || [];
        if (answers.length > 0) {
            const inserts = answers.map(ans => {
                const isManual = Boolean(ans.manually_corrected);
                const origDetection = isManual
                    ? {
                        detected_options: ans.detected_options || [],
                        detection_status: ans.detection_status,
                        confidence: ans.confidence ?? null,
                        manual_override_note: ans.manual_override_note || null,
                        correction_history: Array.isArray(ans.correction_history) ? ans.correction_history : []
                    }
                    : null;

                return {
                    submission_id: submissionId,
                    scan_image_id: scanId,
                    question_position: ans.question_position,
                    detected_options: ans.detected_options || [],
                    fill_scores: ans.fill_scores || {},
                    confidence: ans.confidence ?? null,
                    detection_status: ans.detection_status,
                    manually_corrected: isManual,
                    original_detection: origDetection,
                    corrected_options: isManual ? (ans.corrected_options || []) : null,
                    corrected_by: isManual ? (ans.corrected_by || null) : null,
                    corrected_at: isManual ? (ans.corrected_at || null) : null
                };
            });

            const { error: detInsErr } = await supabase
                .from('detected_answers')
                .upsert(inserts, { onConflict: 'submission_id,question_position' });
            if (detInsErr) throw detInsErr;
        }

        return this.getScanForReview(scanId, currentUser);
    }

    /**
     * Approve scan and trigger final grading.
     */
    async approveScan(scanId, approvalData = {}, currentUser) {
        const scan = await this.getScanDetail(scanId, currentUser);

        if (scan.association_status !== 'LINKED' || !scan.submission_id) {
            const err = new Error('Cannot approve an unlinked scan. Resolve identity first.');
            err.code = 'SCAN_NOT_LINKED';
            err.status = 400;
            throw err;
        }

        // Idempotent response when already approved and graded (prevents duplicate grade iterations on retry/double-click)
        if (
            scan.approval_status === 'APPROVED' &&
            scan.submissions?.status === 'GRADED' &&
            scan.submissions?.grades
        ) {
            return {
                message: 'Scan is already approved and graded.',
                scan_id: scanId,
                submission_id: scan.submission_id,
                approval_status: 'APPROVED',
                already_approved: true,
                grade: scan.submissions.grades
            };
        }

        if (scan.data_inconsistency || !Array.isArray(scan.detected_answers) || scan.detected_answers.length === 0) {
            const err = new Error(
                scan.data_inconsistency || 'Dữ liệu đáp án chi tiết trong CSDL đang trống hoặc không đồng bộ. Không thể duyệt và chấm điểm.'
            );
            err.code = 'DETECTED_ANSWERS_INCONSISTENT';
            err.status = 409;
            throw err;
        }

        // Grade submission FIRST so an inconsistent/incomplete answer set can never mark scan_images APPROVED with 0.00 score
        const gradeResult = await gradingService.gradeSubmission(scan.submission_id, {
            gradedBy: currentUser.id,
            forceRegrade: true
        });

        const now = new Date().toISOString();
        const { error: appErr } = await supabase
            .from('scan_images')
            .update({
                approval_status: 'APPROVED',
                approved_by: currentUser.id,
                approved_at: now
            })
            .eq('submission_id', scan.submission_id)
            .eq('association_status', 'LINKED');

        if (appErr) throw appErr;

        return {
            message: 'Scan approved and graded successfully.',
            scan_id: scanId,
            submission_id: scan.submission_id,
            approval_status: 'APPROVED',
            grade: gradeResult
        };
    }
}

module.exports = new OmrService();
