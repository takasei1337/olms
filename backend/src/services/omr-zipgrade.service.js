const crypto = require('node:crypto');
const supabase = require('../config/supabase');
const gradingService = require('./grading.service');
const { matchParticipantByCode } = require('./student-mapping.helper');
const { recordAuditLog } = require('./audit-logs.service');

class OmrZipGradeService {
    /**
     * Parse CSV text respecting quoted fields.
     */
    parseCsv(csvText) {
        const rows = [];
        let currentRow = [];
        let currentField = '';
        let insideQuotes = false;

        for (let i = 0; i < csvText.length; i++) {
            const char = csvText[i];
            const nextChar = csvText[i + 1];

            if (char === '"') {
                if (insideQuotes && nextChar === '"') {
                    currentField += '"';
                    i++; // skip escaped quote
                } else {
                    insideQuotes = !insideQuotes;
                }
            } else if (char === ',' && !insideQuotes) {
                currentRow.push(currentField.trim());
                currentField = '';
            } else if ((char === '\r' || char === '\n') && !insideQuotes) {
                if (char === '\r' && nextChar === '\n') {
                    i++; // handle CRLF
                }
                currentRow.push(currentField.trim());
                if (currentRow.some(col => col.length > 0)) {
                    rows.push(currentRow);
                }
                currentRow = [];
                currentField = '';
            } else {
                currentField += char;
            }
        }

        if (currentField.length > 0 || currentRow.length > 0) {
            currentRow.push(currentField.trim());
            if (currentRow.some(col => col.length > 0)) {
                rows.push(currentRow);
            }
        }

        return rows;
    }

    /**
     * Normalize column header string.
     */
    normalizeHeader(header) {
        return String(header || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/gi, 'd')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
    }

    /**
     * Import ZipGrade CSV data for an exam.
     */
    async importZipGradeCsv(examId, csvText, actorId = null) {
        const rawRows = this.parseCsv(csvText);
        if (rawRows.length < 2) {
            const err = new Error('INVALID_CSV_FORMAT: CSV file is empty or missing headers.');
            err.code = 'INVALID_CSV_FORMAT';
            err.status = 400;
            throw err;
        }

        const headers = rawRows[0];
        const dataRows = rawRows.slice(1);

        // Identify key columns
        let studentIdIdx = -1;
        let variantKeyIdx = -1;
        const questionColIndices = []; // { position: number, colIdx: number }

        headers.forEach((h, idx) => {
            const norm = this.normalizeHeader(h);
            if (norm === 'zipgradeid' || norm === 'studentid' || norm === 'mssv' || norm === 'sbd' || norm === 'id') {
                if (studentIdIdx === -1) studentIdIdx = idx;
            } else if (norm === 'key' || norm === 'quizkey' || norm === 'version' || norm === 'variant' || norm === 'made') {
                if (variantKeyIdx === -1) variantKeyIdx = idx;
            } else {
                // Check if column is a question number like '1', '2', 'Q1', 'Q2'
                const match = h.trim().match(/^(?:q|câu)?\s*(\d+)$/i);
                if (match) {
                    questionColIndices.push({
                        position: parseInt(match[1], 10),
                        colIdx: idx
                    });
                }
            }
        });

        // Enforce student ID and question columns existence
        if (studentIdIdx === -1) {
            const err = new Error('INVALID_CSV_FORMAT: Không tìm thấy cột định danh thí sinh (ZipGrade ID, Student ID, MSSV, SBD).');
            err.code = 'INVALID_CSV_FORMAT';
            err.status = 400;
            throw err;
        }

        if (questionColIndices.length === 0) {
            const err = new Error('INVALID_CSV_FORMAT: Không tìm thấy cột câu hỏi nào trong tệp CSV (ví dụ: Q1, Q2 hoặc 1, 2, ...).');
            err.code = 'INVALID_CSV_FORMAT';
            err.status = 400;
            throw err;
        }

        // Fetch Exam
        const { data: exam, error: examErr } = await supabase
            .from('exams')
            .select('id, code, name, delivery_mode')
            .eq('id', examId)
            .single();

        if (examErr || !exam) {
            const err = new Error('Exam not found.');
            err.code = 'EXAM_NOT_FOUND';
            err.status = 404;
            throw err;
        }

        if (exam.delivery_mode === 'ONLINE') {
            const err = new Error('Kỳ thi trực tuyến (ONLINE) không hỗ trợ nhập dữ liệu chấm ZipGrade/OMR.');
            err.code = 'INVALID_DELIVERY_MODE';
            err.status = 422;
            throw err;
        }

        // Fetch Participants
        const { data: participants, error: partErr } = await supabase
            .from('participants')
            .select('id, exam_id, student_user_id, student_code, status, full_name_snapshot')
            .eq('exam_id', examId);

        if (partErr) throw partErr;

        const participantMap = new Map();
        for (const p of participants || []) {
            if (p.student_code) participantMap.set(String(p.student_code).trim().toLowerCase(), p);
            if (p.student_user_id) participantMap.set(String(p.student_user_id).trim().toLowerCase(), p);
        }

        // Fetch Variants
        const { data: variants, error: varErr } = await supabase
            .from('exam_variants')
            .select('id, exam_id, variant_code')
            .eq('exam_id', examId);

        if (varErr) throw varErr;
        const variantMap = new Map();
        for (const v of variants || []) {
            variantMap.set(String(v.variant_code).trim().toLowerCase(), v);
        }

        const errors = [];
        let importedCount = 0;
        let skippedCount = 0;
        const seenInFile = new Set();

        for (let rowIndex = 0; rowIndex < dataRows.length; rowIndex++) {
            const row = dataRows[rowIndex];
            const rawStudentId = (row[studentIdIdx] || '').trim();

            if (!rawStudentId) {
                errors.push({
                    row: rowIndex + 2,
                    student_code: '',
                    reason: 'MISSING_STUDENT_ID'
                });
                skippedCount++;
                continue;
            }

            const lowerStudentId = rawStudentId.toLowerCase();
            if (seenInFile.has(lowerStudentId)) {
                errors.push({
                    row: rowIndex + 2,
                    student_code: rawStudentId,
                    reason: `Trùng lặp mã thí sinh "${rawStudentId}" trong cùng tệp CSV nhập.`
                });
                skippedCount++;
                continue;
            }
            seenInFile.add(lowerStudentId);

            // Find matching participant using deterministic, unambiguous rule
            const matchRes = matchParticipantByCode(participants || [], rawStudentId);
            if (!matchRes.matchedParticipant) {
                const reason = matchRes.matchType === 'AMBIGUOUS'
                    ? `Trùng mã thí sinh sau chuẩn hóa ("${rawStudentId}"): có ${matchRes.candidateCount} thí sinh phù hợp trong phòng thi.`
                    : `Participant not found in exam: ${rawStudentId}`;
                errors.push({
                    row: rowIndex + 2,
                    student_code: rawStudentId,
                    reason
                });
                skippedCount++;
                continue;
            }
            const participant = matchRes.matchedParticipant;

            // Determine variant (strict - no silent fallback)
            let variant = null;
            if (variantKeyIdx !== -1 && row[variantKeyIdx]) {
                const keyVal = row[variantKeyIdx].trim().toLowerCase();
                variant = variantMap.get(keyVal);
                if (!variant) {
                    errors.push({
                        row: rowIndex + 2,
                        student_code: rawStudentId,
                        reason: `Mã đề "${row[variantKeyIdx].trim()}" không tồn tại trong kỳ thi.`
                    });
                    skippedCount++;
                    continue;
                }
            } else if (participant.variant_id) {
                variant = (variants || []).find(v => v.id === participant.variant_id);
            }

            if (!variant) {
                errors.push({
                    row: rowIndex + 2,
                    student_code: rawStudentId,
                    reason: `Không xác định được mã đề thi cho thí sinh "${rawStudentId}". Vui lòng cung cấp cột Key hoặc gán mã đề cho thí sinh.`
                });
                skippedCount++;
                continue;
            }

            try {
                const now = new Date().toISOString();

                // Ensure participant has variant_id set to match submission variant (required by DB trigger trg_check_olms_scan_binding)
                if (participant.variant_id !== variant.id) {
                    await supabase
                        .from('participants')
                        .update({ variant_id: variant.id, updated_at: now })
                        .eq('id', participant.id);
                    participant.variant_id = variant.id;
                }

                // Check if submission already exists for this participant
                let submissionId = null;
                const { data: existingSub } = await supabase
                    .from('submissions')
                    .select('id, source, status')
                    .eq('participant_id', participant.id)
                    .maybeSingle();
                if (existingSub) {
                    submissionId = existingSub.id;
                    const { data: existingScan } = await supabase
                        .from('scan_images')
                        .select('id, file_path, approval_status')
                        .eq('submission_id', submissionId)
                        .eq('page_no', 1)
                        .maybeSingle();

                    if (existingScan && (existingScan.approval_status === 'APPROVED' || !String(existingScan.file_path || '').includes('zipgrade-import'))) {
                        errors.push({
                            row: rowIndex + 2,
                            student_code: rawStudentId,
                            reason: `Thí sinh "${rawStudentId}" đã có bài thi OMR ${existingScan.approval_status === 'APPROVED' ? 'đã được duyệt' : 'từ ảnh gốc'}, từ chối ghi đè bằng ZipGrade.`
                        });
                        skippedCount++;
                        continue;
                    }

                    await supabase
                        .from('submissions')
                        .update({
                            variant_id: variant.id,
                            source: 'PAPER',
                            status: 'SUBMITTED',
                            submitted_at: now,
                            updated_at: now
                        })
                        .eq('id', submissionId);
                } else {
                    const { data: newSub, error: subInsErr } = await supabase
                        .from('submissions')
                        .insert({
                            participant_id: participant.id,
                            exam_id: examId,
                            variant_id: variant.id,
                            source: 'PAPER',
                            status: 'SUBMITTED',
                            started_at: now,
                            submitted_at: now
                        })
                        .select('id')
                        .single();

                    if (subInsErr) throw subInsErr;
                    submissionId = newSub.id;
                }

                // Check or create scan_images entry for this paper submission
                const rowHash = crypto.createHash('sha256').update(`${examId}:${submissionId}:${row.join(',')}`).digest('hex');
                let scanImageId = null;

                const { data: existingScan } = await supabase
                    .from('scan_images')
                    .select('id')
                    .eq('submission_id', submissionId)
                    .eq('page_no', 1)
                    .maybeSingle();

                if (existingScan) {
                    scanImageId = existingScan.id;
                } else {
                    const { data: newScan, error: scanErr } = await supabase
                        .from('scan_images')
                        .insert({
                            exam_id: examId,
                            submission_id: submissionId,
                            page_no: 1,
                            file_path: `zipgrade-import/${examId}/${submissionId}.csv`,
                            checksum: rowHash,
                            sharpness_score: 1.0,
                            association_status: 'LINKED',
                            processing_status: 'PROCESSED',
                            approval_status: 'APPROVED',
                            approved_by: actorId,
                            approved_at: now,
                            observed_student_code: rawStudentId,
                            observed_variant_code: variant.variant_code,
                            binding_actor: actorId,
                            binding_at: now,
                            binding_note: 'Imported from ZipGrade CSV'
                        })
                        .select('id')
                        .single();

                    if (scanErr) throw scanErr;
                    scanImageId = newScan.id;
                }

                // Delete old detected_answers for this submission before re-importing
                await supabase
                    .from('detected_answers')
                    .delete()
                    .eq('submission_id', submissionId);

                // Insert detected_answers for each question column
                const detectedInserts = [];
                for (const qCol of questionColIndices) {
                    const answerStr = (row[qCol.colIdx] || '').trim().toUpperCase();
                    let detectionStatus = 'BLANK';
                    let detectedOptions = [];

                    if (!answerStr || answerStr === '-' || answerStr === '?') {
                        detectionStatus = 'BLANK';
                    } else if (answerStr.length === 1 && ['A', 'B', 'C', 'D'].includes(answerStr)) {
                        detectionStatus = 'SELECTED';
                        detectedOptions = [answerStr];
                    } else if (answerStr.length > 1) {
                        detectionStatus = 'MULTIPLE';
                        detectedOptions = answerStr.split('').filter(c => ['A', 'B', 'C', 'D'].includes(c));
                    } else {
                        detectionStatus = 'AMBIGUOUS';
                    }

                    detectedInserts.push({
                        submission_id: submissionId,
                        scan_image_id: scanImageId,
                        question_position: qCol.position,
                        detected_options: detectedOptions,
                        fill_scores: { [answerStr]: 1.0 },
                        confidence: 0.99,
                        detection_status: detectionStatus
                    });
                }

                if (detectedInserts.length > 0) {
                    const { error: detErr } = await supabase
                        .from('detected_answers')
                        .insert(detectedInserts);

                    if (detErr) throw detErr;
                }

                // Auto-grade submission
                await gradingService.gradeSubmission(submissionId, {
                    gradedBy: actorId,
                    forceRegrade: true
                });

                importedCount++;
            } catch (err) {
                errors.push({
                    row: rowIndex + 2,
                    student_code: rawStudentId,
                    reason: err.message
                });
                skippedCount++;
            }
        }

        await recordAuditLog({
            actorUserId: actorId,
            action: 'ZIPGRADE_CSV_IMPORTED',
            entityName: 'exams',
            entityId: examId,
            newValue: {
                total_rows: dataRows.length,
                imported_count: importedCount,
                skipped_count: skippedCount
            }
        });

        return {
            total_rows: dataRows.length,
            imported_count: importedCount,
            skipped_count: skippedCount,
            errors
        };
    }
}

module.exports = new OmrZipGradeService();
