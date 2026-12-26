const path = require('node:path');
const PDFDocument = require('pdfkit');
const supabase = require('../config/supabase');
const omrStorageService = require('./omr-storage.service');
const { STANDARD_40_TEMPLATE, STANDARD_MULTI_TEMPLATE, getFormTemplate } = require('../constants/omr-templates');
const {
    getOrderedChoices,
    getOrderedMatchingPairs,
    getOrderedDropdownBlanks,
    indexToDisplayLabel
} = require('./exam-render.helper');

function formatPrintScore(rawScore) {
    const num = Number(rawScore);
    if (!Number.isFinite(num) || num <= 0) return '';
    return String(Number(num.toFixed(2)));
}

function formatQuestionAnswerForKey(q) {
    const qv = Array.isArray(q.question_versions) ? q.question_versions[0] : q.question_versions;
    const snapshot = qv?.options_snapshot || {};
    const kind = snapshot.kind || 'SINGLE_CHOICE';

    if (kind === 'MATCHING') {
        const { left_items, right_items } = getOrderedMatchingPairs(snapshot, q.option_order);
        const pairs = Array.isArray(snapshot.pairs) ? snapshot.pairs : [];
        const rightIndexById = new Map(right_items.map((r, idx) => [String(r.id), idx]));
        const leftIndexById = new Map(left_items.map((l, idx) => [String(l.id), idx]));
        const formatted = pairs
            .map((p) => {
                const lIdx = leftIndexById.get(String(p.left_id));
                const rIdx = rightIndexById.get(String(p.right_id));
                if (lIdx === undefined || rIdx === undefined) return null;
                return { lIdx, text: `${lIdx + 1}-${String.fromCharCode(97 + rIdx)}` };
            })
            .filter(Boolean)
            .sort((a, b) => a.lIdx - b.lIdx)
            .map((item) => item.text);
        return formatted.join(', ') || '-';
    }

    if (kind === 'DROPDOWN') {
        const orderedBlanks = getOrderedDropdownBlanks(snapshot, q.option_order);
        const rawBlanks = Array.isArray(snapshot.blanks) ? snapshot.blanks : [];
        const correctByBlankId = new Map(
            rawBlanks.map((b) => [String(b.blank_id), String(b.correct_value_id)])
        );
        const formatted = orderedBlanks.map((b) => {
            const correctId = correctByBlankId.get(String(b.blank_id));
            const match = b.choices.find((c) => String(c.value_id) === correctId);
            const choiceText = match ? match.label : '?';
            return orderedBlanks.length === 1
                ? choiceText
                : `${b.blank_id}: ${choiceText}`;
        });
        return formatted.join('; ') || '-';
    }

    if (kind === 'INPUT') {
        const answers = Array.isArray(snapshot.equivalent_answers)
            ? snapshot.equivalent_answers.filter(Boolean)
            : [];
        return answers.join(' / ') || '-';
    }

    const orderedChoices = getOrderedChoices(snapshot, q.option_order);
    const correctLabels = [];
    orderedChoices.forEach((c, idx) => {
        if (c.is_correct) {
            correctLabels.push(indexToDisplayLabel(idx));
        }
    });
    return correctLabels.join(', ') || '-';
}

class OmrPrintService {
    constructor() {
        this.fontRegular = path.join(__dirname, '../../assets/fonts/DejaVuSans.ttf');
        this.fontBold = path.join(__dirname, '../../assets/fonts/DejaVuSans-Bold.ttf');
    }

    /**
     * Helper to accumulate a PDFDocument stream into a Buffer.
     */
    streamToBuffer(doc) {
        return new Promise((resolve, reject) => {
            const chunks = [];
            doc.on('data', chunk => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);
        });
    }

    /**
     * Generate Exam Booklet PDF (Đề thi trắc nghiệm) for a specific variant.
     */
    async generateBookletPdf(exam, variant, questions) {
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 40, bottom: 40, left: 45, right: 45 },
            bufferPages: true
        });
        const bufferPromise = this.streamToBuffer(doc);

        doc.registerFont('DejaVuSans', this.fontRegular);
        doc.registerFont('DejaVuSans-Bold', this.fontBold);

        // Formal University Exam Header
        const pageLeft = 45;
        const contentWidth = 505;
        const headerY = 36;
        const leftW = 362;
        const badgeX = 418;
        const badgeW = 132;
        const badgeH = 64;

        doc.font('DejaVuSans-Bold').fontSize(8).fillColor('#1E3A8A')
            .text('HỆ THỐNG KHẢO THÍ OLMS', pageLeft, headerY, { width: leftW });
        doc.font('DejaVuSans-Bold').fontSize(12.5).fillColor('#0F172A')
            .text(exam.name || exam.title || 'ĐỀ KIỂM TRA', pageLeft, headerY + 14, { width: leftW });
        const metaY = Math.max(headerY + 46, doc.y + 4);
        doc.font('DejaVuSans').fontSize(8.5).fillColor('#475569')
            .text(
                `Môn thi: ${exam.subjects?.name || 'Chung'}   ·   Thời gian: ${exam.duration_minutes || 45} phút   ·   Số câu: ${questions.length}`,
                pageLeft,
                metaY,
                { width: leftW }
            );

        // Right Variant Badge Box
        doc.save();
        doc.rect(badgeX, headerY, badgeW, 20).fill('#1E3A8A');
        doc.rect(badgeX, headerY + 20, badgeW, badgeH - 20).fill('#F8FAFC');
        doc.rect(badgeX, headerY, badgeW, badgeH).lineWidth(1).strokeColor('#1E3A8A').stroke();
        doc.font('DejaVuSans-Bold').fontSize(8).fillColor('#FFFFFF')
            .text('MÃ ĐỀ THI', badgeX, headerY + 6, { width: badgeW, align: 'center', lineBreak: false });
        doc.font('DejaVuSans-Bold').fontSize(15).fillColor('#1E3A8A')
            .text(String(variant.variant_code), badgeX, headerY + 32, { width: badgeW, align: 'center', lineBreak: false });
        doc.restore();

        // Candidate Info Strip
        const stripY = Math.max(headerY + badgeH + 10, doc.y + 8);
        doc.save();
        doc.rect(pageLeft, stripY, contentWidth, 24).fill('#F8FAFC');
        doc.rect(pageLeft, stripY, contentWidth, 24).lineWidth(0.6).strokeColor('#CBD5E1').stroke();
        doc.font('DejaVuSans').fontSize(8.5).fillColor('#334155')
            .text('Họ và tên: ..................................................   MSSV: .......................   Phòng: .........', pageLeft + 10, stripY + 7, { width: contentWidth - 20, lineBreak: false });
        doc.restore();

        // Divider + Instruction note
        const noteY = stripY + 32;
        doc.font('DejaVuSans').fontSize(8).fillColor('#475569')
            .text('Lưu ý: Ghi rõ mã đề thi vào phiếu trả lời. Với câu trắc nghiệm A–D, khoanh/tô đáp án đúng; câu ghép cặp, điền từ hoặc nhập đáp án ghi vào ô tương ứng.', pageLeft, noteY, { width: contentWidth });
        const ruleY = doc.y + 6;
        doc.moveTo(pageLeft, ruleY).lineTo(pageLeft + contentWidth, ruleY).lineWidth(1.2).strokeColor('#1E3A8A').stroke();
        doc.y = ruleY + 12;

        // Questions
        doc.fillColor('#0F172A');
        const sortedQuestions = [...questions].sort((a, b) => a.position_in_variant - b.position_in_variant);

        for (const q of sortedQuestions) {
            const qv = Array.isArray(q.question_versions) ? q.question_versions[0] : q.question_versions;
            const rawContent = qv?.content || '(Chưa có nội dung câu hỏi)';
            const formattedScore = formatPrintScore(q.score);
            const scoreText = formattedScore ? `[${formattedScore} đ]` : '';
            const snapshot = qv?.options_snapshot || {};
            const kind = snapshot.kind || 'SINGLE_CHOICE';

            let displayContent = rawContent;
            if (kind === 'DROPDOWN') {
                displayContent = rawContent.replace(/\{\{([^}]+)\}\}/g, '______($1)______');
            }
            const kindHint = kind === 'MULTI_CHOICE' ? ' (Chọn nhiều đáp án)' : '';
            const stemText = `Câu ${q.position_in_variant}. ${scoreText} ${displayContent}${kindHint}`;

            const choices = (kind === 'SINGLE_CHOICE' || kind === 'MULTI_CHOICE')
                ? getOrderedChoices(snapshot, q.option_order)
                : [];
            const useTwoCols = (kind === 'SINGLE_CHOICE' || kind === 'MULTI_CHOICE')
                && choices.length === 4
                && choices.every((c) => (c.text || '').length <= 30 && !(c.text || '').includes('\n'));
            const matchingData = kind === 'MATCHING'
                ? getOrderedMatchingPairs(snapshot, q.option_order)
                : null;
            const dropdownBlanks = kind === 'DROPDOWN'
                ? getOrderedDropdownBlanks(snapshot, q.option_order)
                : [];

            // Estimate full question height so stem & options never split across pages
            doc.font('DejaVuSans').fontSize(9.8);
            let estimatedHeight = doc.heightOfString(stemText, { width: contentWidth }) + 10;

            doc.font('DejaVuSans').fontSize(9.2);
            if (useTwoCols) {
                const colOptW = 238;
                const row1H = Math.max(
                    doc.heightOfString(`A. ${choices[0].text || ''}`, { width: colOptW }),
                    doc.heightOfString(`B. ${choices[1].text || ''}`, { width: colOptW })
                );
                const row2H = Math.max(
                    doc.heightOfString(`C. ${choices[2].text || ''}`, { width: colOptW }),
                    doc.heightOfString(`D. ${choices[3].text || ''}`, { width: colOptW })
                );
                estimatedHeight += row1H + row2H + 10;
            } else {
                for (let idx = 0; idx < choices.length; idx++) {
                    const line = `${indexToDisplayLabel(idx)}. ${choices[idx].text || ''}`;
                    estimatedHeight += doc.heightOfString(line, { width: contentWidth - 18 }) + 4;
                }
            }

            const matchingRows = [];
            if (matchingData) {
                const maxLen = Math.max(matchingData.left_items.length, matchingData.right_items.length);
                const mColW = 240;
                estimatedHeight += 20; // table header
                for (let idx = 0; idx < maxLen; idx++) {
                    const lStr = idx < matchingData.left_items.length ? `${idx + 1}. ${matchingData.left_items[idx].label || ''}` : '';
                    const rStr = idx < matchingData.right_items.length ? `${String.fromCharCode(97 + idx)}. ${matchingData.right_items[idx].label || ''}` : '';
                    const rH = Math.max(
                        18,
                        doc.heightOfString(lStr, { width: mColW - 12 }) + 8,
                        doc.heightOfString(rStr, { width: mColW - 12 }) + 8
                    );
                    matchingRows.push({ lStr, rStr, rH });
                    estimatedHeight += rH;
                }
                estimatedHeight += 22;
            }
            for (const blank of dropdownBlanks) {
                const optStr = blank.choices.map((c) => c.label).join('  |  ');
                const bLine = `Từ gợi ý (${blank.blank_id}): [ ${optStr} ]`;
                estimatedHeight += doc.heightOfString(bLine, { width: contentWidth - 20 }) + 10;
            }
            if (kind === 'INPUT') {
                estimatedHeight += 24;
            }

            const maxPageY = doc.page.height - doc.page.margins.bottom - 24;
            if (doc.y + estimatedHeight > maxPageY && doc.y > 110) {
                doc.addPage();
            }

            // Draw Question Stem
            doc.font('DejaVuSans-Bold').fontSize(9.8).fillColor('#1E3A8A')
                .text(`Câu ${q.position_in_variant}. `, pageLeft, doc.y, { continued: true });
            if (scoreText) {
                doc.font('DejaVuSans').fontSize(8.8).fillColor('#64748B')
                    .text(`${scoreText} `, { continued: true });
            }
            doc.font('DejaVuSans').fontSize(9.8).fillColor('#0F172A')
                .text(`${displayContent}${kindHint}`, { width: contentWidth });
            doc.y += 4;

            if (kind === 'SINGLE_CHOICE' || kind === 'MULTI_CHOICE') {
                if (useTwoCols) {
                    const colOptW = 238;
                    const optX1 = pageLeft + 14;
                    const optX2 = pageLeft + 262;
                    for (let rowIdx = 0; rowIdx < 2; rowIdx++) {
                        const iLeft = rowIdx * 2;
                        const iRight = iLeft + 1;
                        const yStart = doc.y;
                        const hLeft = doc.heightOfString(`${indexToDisplayLabel(iLeft)}. ${choices[iLeft].text || ''}`, { width: colOptW });
                        const hRight = doc.heightOfString(`${indexToDisplayLabel(iRight)}. ${choices[iRight].text || ''}`, { width: colOptW });

                        doc.font('DejaVuSans-Bold').fontSize(9.2).fillColor('#1E3A8A')
                            .text(`${indexToDisplayLabel(iLeft)}. `, optX1, yStart, { continued: true, width: colOptW });
                        doc.font('DejaVuSans').fontSize(9.2).fillColor('#0F172A')
                            .text(choices[iLeft].text || '', { width: colOptW });

                        doc.font('DejaVuSans-Bold').fontSize(9.2).fillColor('#1E3A8A')
                            .text(`${indexToDisplayLabel(iRight)}. `, optX2, yStart, { continued: true, width: colOptW });
                        doc.font('DejaVuSans').fontSize(9.2).fillColor('#0F172A')
                            .text(choices[iRight].text || '', { width: colOptW });

                        doc.y = yStart + Math.max(hLeft, hRight) + 3;
                    }
                } else {
                    for (let idx = 0; idx < choices.length; idx++) {
                        const label = indexToDisplayLabel(idx);
                        const text = choices[idx].text || '';
                        doc.font('DejaVuSans-Bold').fontSize(9.2).fillColor('#1E3A8A')
                            .text(`${label}. `, pageLeft + 14, doc.y, { continued: true, width: contentWidth - 14 });
                        doc.font('DejaVuSans').fontSize(9.2).fillColor('#0F172A')
                            .text(text, { width: contentWidth - 14 });
                        doc.y += 2;
                    }
                }
            } else if (kind === 'MATCHING' && matchingData) {
                const mLeftX = pageLeft + 12;
                const mColW = 242;
                const mTotalW = mColW * 2;
                let mY = doc.y + 2;

                doc.save();
                doc.rect(mLeftX, mY, mTotalW, 18).fill('#F1F5F9');
                doc.rect(mLeftX, mY, mTotalW, 18).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
                doc.moveTo(mLeftX + mColW, mY).lineTo(mLeftX + mColW, mY + 18).stroke();
                doc.font('DejaVuSans-Bold').fontSize(8.5).fillColor('#1E3A8A')
                    .text('Cột A (Mục)', mLeftX + 6, mY + 5, { width: mColW - 12, lineBreak: false })
                    .text('Cột B (Mô tả)', mLeftX + mColW + 6, mY + 5, { width: mColW - 12, lineBreak: false });
                doc.restore();
                mY += 18;

                for (const mr of matchingRows) {
                    doc.save();
                    doc.rect(mLeftX, mY, mTotalW, mr.rH).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
                    doc.moveTo(mLeftX + mColW, mY).lineTo(mLeftX + mColW, mY + mr.rH).stroke();
                    doc.font('DejaVuSans').fontSize(8.8).fillColor('#0F172A')
                        .text(mr.lStr, mLeftX + 6, mY + 4, { width: mColW - 12 })
                        .text(mr.rStr, mLeftX + mColW + 6, mY + 4, { width: mColW - 12 });
                    doc.restore();
                    mY += mr.rH;
                }

                const pairPrompts = matchingData.left_items.map((_, idx) => `${idx + 1} - [___]`).join('    ');
                doc.font('DejaVuSans-Bold').fontSize(8.8).fillColor('#334155')
                    .text(`Trả lời:  ${pairPrompts}`, mLeftX, mY + 5, { width: mTotalW });
                doc.y = mY + 20;
            } else if (kind === 'DROPDOWN') {
                for (const blank of dropdownBlanks) {
                    const optStr = blank.choices.map((c) => c.label).join('   |   ');
                    const boxX = pageLeft + 12;
                    const boxW = contentWidth - 12;
                    const boxText = `Từ gợi ý (${blank.blank_id}):  ${optStr}`;
                    const boxH = doc.heightOfString(boxText, { width: boxW - 14 }) + 8;
                    const boxY = doc.y + 2;
                    doc.save();
                    doc.rect(boxX, boxY, boxW, boxH).fill('#F8FAFC');
                    doc.rect(boxX, boxY, boxW, boxH).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
                    doc.font('DejaVuSans-Bold').fontSize(8.8).fillColor('#1E3A8A')
                        .text(`Từ gợi ý (${blank.blank_id}): `, boxX + 7, boxY + 4, { continued: true, width: boxW - 14 });
                    doc.font('DejaVuSans').fontSize(8.8).fillColor('#0F172A')
                        .text(optStr, { width: boxW - 14 });
                    doc.restore();
                    doc.y = boxY + boxH + 3;
                }
            } else if (kind === 'INPUT') {
                const ansY = doc.y + 3;
                doc.font('DejaVuSans-Bold').fontSize(8.8).fillColor('#475569')
                    .text('Trả lời: ', pageLeft + 12, ansY, { continued: true });
                doc.font('DejaVuSans').fontSize(9).fillColor('#64748B')
                    .text('................................................................................................................', { width: contentWidth - 16 });
                doc.y = ansY + 16;
            }

            doc.y += 7;
        }

        // Add clean academic page footer
        const pageRange = doc.bufferedPageRange();
        for (let i = 0; i < pageRange.count; i++) {
            doc.switchToPage(i);
            const savedBottom = doc.page.margins.bottom;
            doc.page.margins.bottom = 0;
            doc.moveTo(pageLeft, 796).lineTo(pageLeft + contentWidth, 796).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
            doc.font('DejaVuSans').fontSize(8).fillColor('#64748B')
                .text(`${exam.code || 'OLMS'} · Mã đề ${variant.variant_code}`, pageLeft, 802, { width: 320, align: 'left', lineBreak: false })
                .text(`Trang ${i + 1} / ${pageRange.count}`, pageLeft, 802, { width: contentWidth, align: 'right', lineBreak: false });
            doc.page.margins.bottom = savedBottom;
        }

        doc.end();
        return bufferPromise;
    }

    /**
     * Generate standard printable OMR Bubble Sheet PDF.
     * Supports single-page OLMS_STANDARD_40 and unlimited multi-page OLMS_STANDARD_MULTI (40 questions/page).
     */
    async generateBubbleSheetPdf(exam, variant = null, options = {}) {
        const requestedCode = options.templateCode || 'OLMS_STANDARD_40';
        const totalQuestions = Math.max(
            1,
            Number(options.totalQuestions || exam?.total_questions || (requestedCode === 'OLMS_STANDARD_MULTI' ? 40 : 40))
        );
        const isMulti = requestedCode === 'OLMS_STANDARD_MULTI' || totalQuestions > 40;
        const template = isMulti ? STANDARD_MULTI_TEMPLATE : getFormTemplate(requestedCode);
        const questionsPerPage = template.questions_per_page || 40;
        const totalPages = isMulti ? Math.ceil(totalQuestions / questionsPerPage) : 1;

        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 0, bottom: 0, left: 0, right: 0 }
        });
        const bufferPromise = this.streamToBuffer(doc);

        doc.registerFont('DejaVuSans', this.fontRegular);
        doc.registerFont('DejaVuSans-Bold', this.fontBold);

        const W = template.page.width_pt;
        const H = template.page.height_pt;
        const { markers, roi, bubble_dimensions: dimensions } = template.layout_config;

        const drawBubble = (cx, cy, radius, label, filled = false) => {
            if (filled) {
                doc.circle(cx, cy, radius).fillColor('#000000').fill();
            } else {
                doc.circle(cx, cy, radius).strokeColor('#222222').lineWidth(0.7).stroke();
                doc.font('DejaVuSans').fontSize(radius * 1.3).fillColor('#222222')
                    .text(label, cx - radius, cy - (radius * 0.7), { width: radius * 2, align: 'center' });
            }
        };

        const drawDigitGridBox = (grid, title, prefillDigits = null, prefillTextOnly = false) => {
            const x = grid.x * W, boxW = grid.width * W;
            const y = roi.student_info.y * H, boxH = roi.student_info.height * H;
            const digitsCount = grid.digits;
            doc.rect(x, y, boxW, boxH).strokeColor('#000000').lineWidth(0.8).stroke();
            doc.font('DejaVuSans-Bold').fontSize(8.5).fillColor('#000000')
                .text(title, x + 3, y + 8, { width: boxW - 6, align: 'center' });

            const colW = boxW / digitsCount;
            for (let col = 0; col < digitsCount; col++) {
                const bx = x + col * colW;
                doc.rect(bx + 2, y + 22, colW - 4, 16).strokeColor('#666666').lineWidth(0.5).stroke();
                if (prefillDigits && prefillDigits[col] !== undefined) {
                    doc.font('DejaVuSans-Bold').fontSize(10).fillColor('#000000')
                        .text(prefillDigits[col], bx + 2, y + 25, { width: colW - 4, align: 'center' });
                }
            }

            const bubbleStartY = grid.y * H;
            const rowH = grid.height * H / grid.rows;
            const bubbleRadius = dimensions.digit_radius_pt;
            for (let col = 0; col < digitsCount; col++) {
                const cx = x + (col + 0.5) * colW;
                const targetDigit = (!prefillTextOnly && prefillDigits) ? parseInt(prefillDigits[col], 10) : -1;
                for (let row = 0; row < grid.rows; row++) {
                    const cy = bubbleStartY + (row + 0.5) * rowH;
                    drawBubble(cx, cy, bubbleRadius, String(row), row === targetDigit);
                }
            }
        };

        const drawQuestionColumn = (grid, startQ, maxQ) => {
            const colX = grid.x * W, qColW = grid.width * W;
            const qGridY = grid.y * H, qGridH = grid.height * H;
            doc.rect(colX, qGridY, qColW, qGridH).strokeColor('#000000').lineWidth(0.8).stroke();
            const qRowH = qGridH / grid.rows;
            const bubbleR = dimensions.radius_pt;
            const choices = grid.choices;
            const choicesStartX = colX + qColW * grid.label_ratio;
            const choiceSpacing = qColW * (1 - grid.label_ratio - grid.margin_right_ratio) / choices.length;

            for (let i = 0; i < grid.rows; i++) {
                const qNum = startQ + i;
                if (qNum > maxQ) break;
                const rowY = qGridY + i * qRowH;
                const centerY = rowY + qRowH / 2;

                if (i % 2 === 1) {
                    doc.rect(colX + 1, rowY, qColW - 2, qRowH).fillColor('#f8f9fa').fill();
                }

                doc.font('DejaVuSans-Bold').fontSize(9).fillColor('#000000')
                    .text(`${qNum}.`, colX + 8, centerY - 5, { width: 35, align: 'right' });

                for (let c = 0; c < choices.length; c++) {
                    const cx = choicesStartX + (c + 0.5) * choiceSpacing;
                    drawBubble(cx, centerY, bubbleR, choices[c]);
                }
            }
        };

        const variantCodeStr = variant?.variant_code ? String(variant.variant_code).padStart(3, '0') : null;

        for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
            if (pageNo > 1) {
                doc.addPage({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 } });
            }

            // 1. Draw 4 Corner Fiducial Markers (Solid black rectangles)
            doc.fillColor('#000000');
            for (const marker of Object.values(markers)) {
                doc.rect(marker.x * W, marker.y * H, marker.width * W, marker.height * H).fill();
            }

            // 2. Header Box
            const pageLabel = isMulti ? ` (Trang ${pageNo}/${totalPages})` : '';
            doc.font('DejaVuSans-Bold').fontSize(13).fillColor('#000000')
                .text(`PHIẾU TRẢ LỜI TRẮC NGHIỆM${pageLabel}`, 50, 42, { align: 'center', width: W - 100 });
            doc.font('DejaVuSans').fontSize(9).fillColor('#444444')
                .text(`Kỳ thi: ${exam?.name || exam?.title || 'Kỳ thi chung'} | Môn: ${exam?.subjects?.name || 'Tất cả môn'}`, 50, 60, { align: 'center', width: W - 100 });
            doc.font('DejaVuSans').fontSize(8).fillColor('#666666')
                .text('HƯỚNG DẪN: Dùng bút chì 2B tô kín ô tròn. Không gạch chéo hoặc đánh dấu V. Giữ phiếu phẳng, không gấp nếp.', 50, 75, { align: 'center', width: W - 100 });

            // Top boxes
            const topBoxY = roi.student_info.y * H;
            const topBoxH = roi.student_info.height * H;
            const infoX = roi.student_info.x * W;
            const infoW = roi.student_info.width * W;
            doc.rect(infoX, topBoxY, infoW, topBoxH).strokeColor('#000000').lineWidth(0.8).stroke();
            doc.font('DejaVuSans-Bold').fontSize(9).fillColor('#000000').text('THÔNG TIN THÍ SINH', infoX + 10, topBoxY + 8);

            const dots = isMulti ? '.................................' : '.....................................................';
            const fields = [
                `Họ và tên: ${dots}`,
                isMulti ? 'Ngày sinh: ....../....../...........' : 'Ngày sinh: ........ / ........ / ...............................',
                `Lớp / Khóa: ${dots}`,
                `Phòng thi: ${dots}`,
                `Giám thị 1: ${dots}`,
                `Giám thị 2: ${dots}`
            ];
            let fieldY = topBoxY + 28;
            doc.font('DejaVuSans').fontSize(isMulti ? 8 : 8.5);
            for (const f of fields) {
                doc.text(f, infoX + 10, fieldY, { width: infoW - 18, lineBreak: false });
                fieldY += 24;
            }

            drawDigitGridBox(roi.student_code, 'SỐ BÁO DANH');
            drawDigitGridBox(roi.variant_code, 'MÃ ĐỀ THI', variantCodeStr, true);
            if (isMulti) {
                drawDigitGridBox(roi.page_number, 'SỐ TRANG', String(pageNo).padStart(2, '0'));
            }

            const offset = (pageNo - 1) * questionsPerPage;
            const pageMaxQ = isMulti ? Math.min(pageNo * questionsPerPage, totalQuestions) : questionsPerPage;
            for (const grid of [roi.questions_col1, roi.questions_col2]) {
                drawQuestionColumn(grid, offset + grid.start_q, pageMaxQ);
            }

            // Footer note
            doc.font('DejaVuSans').fontSize(7.5).fillColor('#777777')
                .text(
                    `Mẫu phiếu ${template.code}${isMulti ? ` | Trang ${pageNo}/${totalPages}` : ''} | Hệ thống khảo thí OLMS`,
                    50, 810, { align: 'center', width: W - 100 }
                );
        }

        doc.end();
        return bufferPromise;
    }

    /**
     * Generate Teacher Answer Key PDF (Đáp án đề thi) for all variants.
     */
    async generateAnswerKeyPdf(exam, variantsWithQuestions) {
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 40, bottom: 40, left: 45, right: 45 }
        });
        const bufferPromise = this.streamToBuffer(doc);

        doc.registerFont('DejaVuSans', this.fontRegular);
        doc.registerFont('DejaVuSans-Bold', this.fontBold);

        doc.font('DejaVuSans-Bold').fontSize(14).text('BẢNG ĐÁP ÁN & HƯỚNG DẪN CHẤM ĐỀ THI', { align: 'center' });
        doc.font('DejaVuSans').fontSize(10).text(`Kỳ thi: ${exam.name || exam.title || 'Chung'} | Môn: ${exam.subjects?.name || 'Tất cả'}`, { align: 'center' });
        doc.font('DejaVuSans').fontSize(8.5).fillColor('#555555')
            .text(`Ngày in: ${new Date().toLocaleDateString('vi-VN')} | Số mã đề: ${variantsWithQuestions.length} | Ghi chú: Trắc nghiệm ghi A/B/C/D; Ghép cặp ghi số-chữ (vd: 1-b, 2-a); Điền/Nhập ghi đáp án chuẩn.`, { align: 'center' });
        doc.moveDown(0.8);

        // Compute answer key for each variant across all 5 question types
        const keysByVariant = [];
        let maxQuestions = 0;

        for (const item of variantsWithQuestions) {
            const variant = item.variant;
            const questions = item.questions || [];
            const keyMap = new Map();

            for (const q of questions) {
                if (q.position_in_variant > maxQuestions) {
                    maxQuestions = q.position_in_variant;
                }
                keyMap.set(q.position_in_variant, formatQuestionAnswerForKey(q));
            }

            keysByVariant.push({
                variant_code: variant.variant_code,
                keyMap
            });
        }

        // Draw Table with dynamic row heights & repeated headers
        const startX = 45;
        let currentY = doc.y;
        const totalW = 505;
        const colQWidth = 42;
        const numVariants = Math.max(1, keysByVariant.length);
        const colVarWidth = (totalW - colQWidth) / numVariants;

        const drawHeader = (yPos) => {
            doc.save();
            doc.rect(startX, yPos, totalW, 24).fill('#1E3A8A');
            doc.font('DejaVuSans-Bold').fontSize(8.5).fillColor('#FFFFFF')
                .text('Câu', startX, yPos + 7, { width: colQWidth, align: 'center', lineBreak: false });
            for (let v = 0; v < numVariants; v++) {
                const vx = startX + colQWidth + v * colVarWidth;
                doc.text(`Mã ${keysByVariant[v].variant_code}`, vx + 2, yPos + 7, { width: colVarWidth - 4, align: 'center', lineBreak: false });
            }
            doc.restore();
            return yPos + 24;
        };

        currentY = drawHeader(currentY);

        doc.font('DejaVuSans').fontSize(8);
        for (let q = 1; q <= maxQuestions; q++) {
            let rowHeight = 19;
            doc.font('DejaVuSans-Bold').fontSize(8);
            for (let v = 0; v < numVariants; v++) {
                const ans = keysByVariant[v].keyMap.get(q) || '-';
                const h = doc.heightOfString(ans, { width: Math.max(24, colVarWidth - 6) }) + 8;
                if (h > rowHeight) rowHeight = h;
            }

            if (currentY + rowHeight > 780) {
                doc.addPage();
                currentY = drawHeader(40);
            }

            if (q % 2 === 0) {
                doc.save();
                doc.rect(startX, currentY, totalW, rowHeight).fill('#F8FAFC');
                doc.restore();
            }

            doc.save();
            doc.rect(startX, currentY, totalW, rowHeight).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
            doc.moveTo(startX + colQWidth, currentY).lineTo(startX + colQWidth, currentY + rowHeight).stroke();
            for (let v = 1; v < numVariants; v++) {
                const vx = startX + colQWidth + v * colVarWidth;
                doc.moveTo(vx, currentY).lineTo(vx, currentY + rowHeight).stroke();
            }
            doc.restore();

            doc.font('DejaVuSans-Bold').fontSize(8).fillColor('#0F172A')
                .text(String(q), startX, currentY + 5, { width: colQWidth, align: 'center' });

            for (let v = 0; v < numVariants; v++) {
                const vx = startX + colQWidth + v * colVarWidth;
                const ans = keysByVariant[v].keyMap.get(q) || '-';
                doc.font('DejaVuSans-Bold').fontSize(8).fillColor('#1E3A8A')
                    .text(ans, vx + 3, currentY + 5, { width: colVarWidth - 6, align: 'center' });
            }
            currentY += rowHeight;
        }

        doc.end();
        return bufferPromise;
    }

    /**
     * Generate Mixed Paper Answer Sheet PDF (OLMS_MIXED_100: up to 100 questions, all 5 types).
     * Tailored to a variant's exact question order so choice questions show A-D bubbles
     * and MATCHING/DROPDOWN/INPUT questions show write-in boxes.
     */
    async generateMixedAnswerSheetPdf(exam, variant = null, questions = []) {
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 32, bottom: 32, left: 36, right: 36 },
            bufferPages: true
        });
        const bufferPromise = this.streamToBuffer(doc);

        doc.registerFont('DejaVuSans', this.fontRegular);
        doc.registerFont('DejaVuSans-Bold', this.fontBold);

        const totalQ = questions.length > 0
            ? questions.length
            : Math.min(100, Math.max(1, Number(exam?.total_questions) || 40));

        const sortedQuestions = [...questions].sort((a, b) => a.position_in_variant - b.position_in_variant);
        const variantLabel = variant?.variant_code ? `MÃ ĐỀ: ${variant.variant_code}` : 'MÃ ĐỀ: ..........';

        // Header
        doc.font('DejaVuSans-Bold').fontSize(12.5).fillColor('#0F172A')
            .text('PHIẾU TRẢ LỜI ĐỀ THI TỔNG HỢP', 36, 30, { align: 'center', width: 523 });
        doc.font('DejaVuSans').fontSize(9).fillColor('#334155')
            .text(`Kỳ thi: ${exam?.name || 'Kỳ thi'} | Môn: ${exam?.subjects?.name || 'Chung'} | ${variantLabel}`, 36, 47, { align: 'center', width: 523 });
        doc.font('DejaVuSans').fontSize(8).fillColor('#64748B')
            .text('Hướng dẫn: Câu trắc nghiệm tô/khoanh A-B-C-D (câu nhiều ĐA tô tất cả ô đúng). Câu Ghép cặp / Điền / Nhập viết rõ đáp án vào ô.', 36, 61, { align: 'center', width: 523 });

        // Student info box
        const infoTop = 78;
        const infoH = 62;
        doc.rect(36, infoTop, 523, infoH).lineWidth(0.7).strokeColor('#94A3B8').stroke();
        doc.font('DejaVuSans').fontSize(8.5).fillColor('#0F172A')
            .text('Họ và tên: ......................................................', 46, infoTop + 10)
            .text('MSSV: ...............................', 310, infoTop + 10)
            .text('Lớp / Phòng thi: .........................................', 46, infoTop + 28)
            .text('Chữ ký giám thị: ......................', 310, infoTop + 28)
            .text(`Tổng số câu: ${totalQ} câu`, 46, infoTop + 45);

        // Two-column grid of answer slots
        const colLeftX = 36;
        const colRightX = 304;
        const colW = 255;
        const rowH = 24;
        const pageBottom = 795;

        let curX = colLeftX;
        let curY = infoTop + infoH + 14;

        const kindShortLabel = {
            SINGLE_CHOICE: '',
            MULTI_CHOICE: 'N-ĐA',
            MATCHING: 'Ghép',
            DROPDOWN: 'Điền',
            INPUT: 'Nhập'
        };

        for (let idx = 0; idx < totalQ; idx++) {
            const q = sortedQuestions[idx];
            const pos = q?.position_in_variant || (idx + 1);
            const qv = q ? (Array.isArray(q.question_versions) ? q.question_versions[0] : q.question_versions) : null;
            const snapshot = qv?.options_snapshot || {};
            const kind = snapshot.kind || 'SINGLE_CHOICE';

            const leftItemsCount = kind === 'MATCHING' && Array.isArray(snapshot.left_items)
                ? snapshot.left_items.length
                : 0;
            const blanksList = kind === 'DROPDOWN' && Array.isArray(snapshot.blanks)
                ? snapshot.blanks
                : [];
            const itemRowH = (kind === 'MATCHING' && leftItemsCount > 3) || (kind === 'DROPDOWN' && blanksList.length > 2)
                ? 36
                : rowH;

            if (curY + itemRowH > pageBottom) {
                if (curX === colLeftX) {
                    curX = colRightX;
                    curY = doc.bufferedPageRange().count === 1 ? infoTop + infoH + 14 : 40;
                } else {
                    doc.addPage();
                    curX = colLeftX;
                    curY = 40;
                }
            }

            doc.rect(curX, curY, colW, itemRowH - 2).lineWidth(0.4).strokeColor('#E2E8F0').stroke();
            doc.font('DejaVuSans-Bold').fontSize(8.5).fillColor('#0F172A')
                .text(`${pos}.`, curX + 4, curY + 6, { width: 24, align: 'right', lineBreak: false });

            if (kind === 'SINGLE_CHOICE') {
                const letters = ['A', 'B', 'C', 'D'];
                let bx = curX + 36;
                for (const letter of letters) {
                    doc.circle(bx + 7, curY + 11, 7).lineWidth(0.7).strokeColor('#334155').stroke();
                    doc.font('DejaVuSans').fontSize(7.5).fillColor('#334155')
                        .text(letter, bx + 2, curY + 7, { width: 10, align: 'center', lineBreak: false });
                    bx += 24;
                }
            } else if (kind === 'MULTI_CHOICE') {
                const letters = ['A', 'B', 'C', 'D'];
                let bx = curX + 36;
                for (const letter of letters) {
                    doc.roundedRect(bx, curY + 4, 14, 14, 2).lineWidth(0.7).strokeColor('#334155').stroke();
                    doc.font('DejaVuSans').fontSize(7.5).fillColor('#334155')
                        .text(letter, bx + 2, curY + 7, { width: 10, align: 'center', lineBreak: false });
                    bx += 22;
                }
                doc.font('DejaVuSans').fontSize(6.8).fillColor('#64748B')
                    .text('(Nhiều ĐA)', curX + 128, curY + 7, { width: 62, lineBreak: false });
            } else if (kind === 'MATCHING') {
                const pairCount = Math.max(2, Math.min(6, leftItemsCount || 3));
                doc.font('DejaVuSans').fontSize(6.8).fillColor('#64748B')
                    .text('(Ghép)', curX + 31, curY + 7, { width: 28, lineBreak: false });
                let mx = curX + 61;
                let my = curY + 4;
                for (let pIdx = 0; pIdx < pairCount; pIdx++) {
                    if (pIdx === 3) {
                        mx = curX + 61;
                        my = curY + 18;
                    }
                    doc.font('DejaVuSans-Bold').fontSize(7.5).fillColor('#334155')
                        .text(`${pIdx + 1}-`, mx, my + 2, { width: 12, lineBreak: false });
                    doc.rect(mx + 12, my, 42, 12).lineWidth(0.6).strokeColor('#94A3B8').stroke();
                    mx += 62;
                }
            } else if (kind === 'DROPDOWN') {
                const effectiveBlanks = blanksList.length > 0 ? blanksList : [{ blank_id: 'b1' }];
                doc.font('DejaVuSans').fontSize(6.8).fillColor('#64748B')
                    .text('(Điền)', curX + 31, curY + 7, { width: 26, lineBreak: false });
                if (effectiveBlanks.length === 1) {
                    doc.font('DejaVuSans-Bold').fontSize(7).fillColor('#334155')
                        .text(`${effectiveBlanks[0].blank_id}:`, curX + 59, curY + 7, { width: 18, lineBreak: false });
                    doc.rect(curX + 78, curY + 3, colW - 84, itemRowH - 8)
                        .lineWidth(0.6).strokeColor('#94A3B8').stroke();
                } else {
                    let bx = curX + 60;
                    let by = curY + 4;
                    effectiveBlanks.slice(0, 4).forEach((b, bIdx) => {
                        if (bIdx === 2) {
                            bx = curX + 60;
                            by = curY + 18;
                        }
                        doc.font('DejaVuSans-Bold').fontSize(7).fillColor('#334155')
                            .text(`${b.blank_id}:`, bx, by + 2, { width: 18, lineBreak: false });
                        doc.rect(bx + 18, by, 68, 12).lineWidth(0.6).strokeColor('#94A3B8').stroke();
                        bx += 94;
                    });
                }
            } else {
                // INPUT
                doc.font('DejaVuSans').fontSize(6.8).fillColor('#64748B')
                    .text('(Nhập)', curX + 31, curY + 7, { width: 28, lineBreak: false });
                doc.rect(curX + 61, curY + 3, colW - 67, itemRowH - 8)
                    .lineWidth(0.6).strokeColor('#94A3B8').stroke();
            }

            curY += itemRowH;
        }

        const pageRange = doc.bufferedPageRange();
        for (let i = 0; i < pageRange.count; i++) {
            doc.switchToPage(i);
            const savedBottom = doc.page.margins.bottom;
            doc.page.margins.bottom = 0;
            doc.font('DejaVuSans').fontSize(7.5).fillColor('#64748B')
                .text(`Mẫu phiếu tổng hợp OLMS_MIXED_100 | ${variantLabel} | Trang ${i + 1}/${pageRange.count}`, 36, 812, { align: 'center', width: 523, lineBreak: false });
            doc.page.margins.bottom = savedBottom;
        }

        doc.end();
        return bufferPromise;
    }

    /**
     * Master method: generate all requested print files for an exam.
     */
    async generatePrintFiles(examId, options = {}) {
        const {
            variant_ids = null,
            include_booklet,
            include_booklets,
            include_bubble_sheet,
            include_bubble_sheets,
            include_answer_key,
            include_answer_keys,
            template_code = 'OLMS_STANDARD_40'
        } = options;

        const doBooklets = include_booklets !== undefined ? include_booklets : (include_booklet !== undefined ? include_booklet : true);
        const doBubbleSheets = include_bubble_sheets !== undefined ? include_bubble_sheets : (include_bubble_sheet !== undefined ? include_bubble_sheet : true);
        const doAnswerKey = include_answer_key !== undefined ? include_answer_key : (include_answer_keys !== undefined ? include_answer_keys : false);
        const requestedTemplateCode = template_code === 'OLMS_MIXED_100'
            ? 'OLMS_MIXED_100'
            : (template_code === 'OLMS_STANDARD_MULTI' ? 'OLMS_STANDARD_MULTI' : 'OLMS_STANDARD_40');

        // 1. Fetch exam
        const { data: exam, error: examErr } = await supabase
            .from('exams')
            .select('id, code, name, total_questions, duration_minutes, subject_id, created_by, subjects(id, name)')
            .eq('id', examId)
            .single();

        if (examErr || !exam) {
            const err = new Error('Exam not found.');
            err.code = 'EXAM_NOT_FOUND';
            err.status = 404;
            throw err;
        }

        // 2. Fetch variants
        if (Array.isArray(variant_ids) && variant_ids.length === 0 && (doBooklets || doAnswerKey)) {
            const err = new Error('Vui lòng chọn ít nhất một mã đề để xuất tệp in đề thi hoặc bảng đáp án.');
            err.code = 'NO_VARIANTS_SELECTED';
            err.status = 400;
            throw err;
        }

        let query = supabase
            .from('exam_variants')
            .select('id, exam_id, variant_code, is_root, created_at')
            .eq('exam_id', examId);

        if (Array.isArray(variant_ids) && variant_ids.length > 0) {
            query = query.in('id', variant_ids);
        }

        const { data: variants, error: varErr } = await query.order('variant_code', { ascending: true });

        if (varErr) throw varErr;
        if (!variants || variants.length === 0) {
            const err = new Error('No exam variants found for this exam. Please generate variants first.');
            err.code = 'VARIANTS_NOT_GENERATED';
            err.status = 400;
            throw err;
        }

        // 3. Fetch questions for each variant
        const variantsWithQuestions = [];
        for (const variant of variants) {
            const { data: questions, error: qErr } = await supabase
                .from('exam_variant_questions')
                .select(`
                    id,
                    position_in_variant,
                    option_order,
                    score,
                    question_versions!inner (
                        id,
                        type_id,
                        content,
                        explanation,
                        options_snapshot
                    )
                `)
                .eq('variant_id', variant.id)
                .order('position_in_variant', { ascending: true });

            if (qErr) throw qErr;
            variantsWithQuestions.push({
                variant,
                questions: questions || []
            });
        }

        // Lock OLMS_STANDARD_40 if any question is outside multiple-choice A-D
        const nonChoiceKindLabels = {
            MATCHING: 'Ghép cặp',
            DROPDOWN: 'Chọn vào chỗ trống',
            INPUT: 'Điền đáp án'
        };
        const detectedNonChoice = new Set();
        for (const item of variantsWithQuestions) {
            for (const q of item.questions) {
                const qv = Array.isArray(q.question_versions) ? q.question_versions[0] : q.question_versions;
                const kind = qv?.options_snapshot?.kind || 'SINGLE_CHOICE';
                if (nonChoiceKindLabels[kind]) {
                    detectedNonChoice.add(nonChoiceKindLabels[kind]);
                }
            }
        }
        if (doBubbleSheets && requestedTemplateCode !== 'OLMS_MIXED_100' && detectedNonChoice.size > 0) {
            const err = new Error(`Đề thi có dạng câu hỏi ngoài trắc nghiệm (${Array.from(detectedNonChoice).join(', ')}). Đã khóa mẫu phiếu OMR chuẩn; vui lòng chọn mẫu OLMS_MIXED_100.`);
            err.code = 'OMR_TEMPLATE_UNSUPPORTED_KINDS';
            err.status = 400;
            throw err;
        }

        const maxVariantQuestions = variantsWithQuestions.reduce(
            (max, item) => Math.max(max, item.questions.length),
            Number(exam.total_questions || 0)
        );
        const effectiveTemplateCode = requestedTemplateCode === 'OLMS_MIXED_100'
            ? 'OLMS_MIXED_100'
            : (requestedTemplateCode === 'OLMS_STANDARD_MULTI' || maxVariantQuestions > 40
                ? 'OLMS_STANDARD_MULTI'
                : 'OLMS_STANDARD_40');

        const generatedFiles = [];
        const now = new Date();

        // 4. Generate Booklets
        if (doBooklets) {
            for (const item of variantsWithQuestions) {
                const bookletBuffer = await this.generateBookletPdf(exam, item.variant, item.questions);
                const fileName = `DeThi_${exam.code || 'EXAM'}_MaDe_${item.variant.variant_code}.pdf`;
                const saved = await omrStorageService.savePrintArtifact(examId, fileName, bookletBuffer);
                const signed = omrStorageService.generateDownloadToken({
                    exam_id: examId,
                    file_path: saved.filePath,
                    file_name: fileName,
                    expires_in_sec: 86400
                });

                generatedFiles.push({
                    type: 'BOOKLET',
                    variant_id: item.variant.id,
                    variant_code: item.variant.variant_code,
                    file_name: fileName,
                    file_size: saved.fileSizeBytes,
                    download_url: `/api/v1/exams/${examId}/print-files/download?token=${signed.token}&file=${encodeURIComponent(fileName)}`,
                    expires_at: signed.expiresAt
                });
            }
        }

        // 5. Generate Bubble Sheets / Mixed Answer Sheets
        if (doBubbleSheets) {
            if (effectiveTemplateCode === 'OLMS_MIXED_100') {
                for (const item of variantsWithQuestions) {
                    const sheetBuffer = await this.generateMixedAnswerSheetPdf(exam, item.variant, item.questions);
                    const fileName = `PhieuTraLoi_${exam.code || 'EXAM'}_MaDe_${item.variant.variant_code}_TongHop.pdf`;
                    const saved = await omrStorageService.savePrintArtifact(examId, fileName, sheetBuffer);
                    const signed = omrStorageService.generateDownloadToken({
                        exam_id: examId,
                        file_path: saved.filePath,
                        file_name: fileName,
                        expires_in_sec: 86400
                    });

                    generatedFiles.push({
                        type: 'BUBBLE_SHEET',
                        variant_id: item.variant.id,
                        variant_code: item.variant.variant_code,
                        file_name: fileName,
                        file_size: saved.fileSizeBytes,
                        download_url: `/api/v1/exams/${examId}/print-files/download?token=${signed.token}&file=${encodeURIComponent(fileName)}`,
                        expires_at: signed.expiresAt
                    });
                }
            } else {
                const isMulti = effectiveTemplateCode === 'OLMS_STANDARD_MULTI';
                const totalQuestionsForSheet = Math.max(1, maxVariantQuestions || 40);
                const sheetBuffer = await this.generateBubbleSheetPdf(exam, null, {
                    templateCode: effectiveTemplateCode,
                    totalQuestions: totalQuestionsForSheet
                });
                const fileName = isMulti
                    ? `PhieuTraLoi_${exam.code || 'EXAM'}_NhieuTrang_${totalQuestionsForSheet}Cau.pdf`
                    : `PhieuTraLoi_${exam.code || 'EXAM'}_Chuan40Cau.pdf`;
                const saved = await omrStorageService.savePrintArtifact(examId, fileName, sheetBuffer);
                const signed = omrStorageService.generateDownloadToken({
                    exam_id: examId,
                    file_path: saved.filePath,
                    file_name: fileName,
                    expires_in_sec: 86400
                });

                generatedFiles.push({
                    type: 'BUBBLE_SHEET',
                    variant_id: null,
                    variant_code: null,
                    file_name: fileName,
                    file_size: saved.fileSizeBytes,
                    download_url: `/api/v1/exams/${examId}/print-files/download?token=${signed.token}&file=${encodeURIComponent(fileName)}`,
                    expires_at: signed.expiresAt
                });
            }
        }

        // 6. Generate Answer Key
        if (doAnswerKey) {
            const keyBuffer = await this.generateAnswerKeyPdf(exam, variantsWithQuestions);
            const fileName = `DapAn_${exam.code || 'EXAM'}_TatCaMaDe.pdf`;
            const saved = await omrStorageService.savePrintArtifact(examId, fileName, keyBuffer);
            const signed = omrStorageService.generateDownloadToken({
                exam_id: examId,
                file_path: saved.filePath,
                file_name: fileName,
                expires_in_sec: 86400
            });

            generatedFiles.push({
                type: 'ANSWER_KEY',
                variant_id: null,
                variant_code: null,
                file_name: fileName,
                file_size: saved.fileSizeBytes,
                download_url: `/api/v1/exams/${examId}/print-files/download?token=${signed.token}&file=${encodeURIComponent(fileName)}`,
                expires_at: signed.expiresAt
            });
        }

        return {
            exam_id: examId,
            generated_at: now.toISOString(),
            files: generatedFiles
        };
    }

    /**
     * List previously generated print PDF files stored on disk for an exam.
     */
    async listPrintFiles(examId) {
        const artifacts = await omrStorageService.listPrintArtifacts(examId);
        const typeOrder = { BOOKLET: 1, BUBBLE_SHEET: 2, ANSWER_KEY: 3 };

        const files = artifacts.map((art) => {
            let type = 'BOOKLET';
            let variantCode = null;
            if (art.fileName.startsWith('PhieuTraLoi_')) {
                type = 'BUBBLE_SHEET';
            } else if (art.fileName.startsWith('DapAn_')) {
                type = 'ANSWER_KEY';
            } else {
                const match = art.fileName.match(/_MaDe_([^.]+)\.pdf$/i);
                if (match) variantCode = match[1];
            }

            const signed = omrStorageService.generateDownloadToken({
                exam_id: examId,
                file_path: art.filePath,
                file_name: art.fileName,
                expires_in_sec: 86400
            });

            return {
                type,
                variant_id: null,
                variant_code: variantCode,
                file_name: art.fileName,
                file_size: art.fileSizeBytes,
                download_url: `/api/v1/exams/${examId}/print-files/download?token=${signed.token}&file=${encodeURIComponent(art.fileName)}`,
                expires_at: signed.expiresAt
            };
        });

        files.sort((a, b) => {
            const orderDiff = (typeOrder[a.type] || 9) - (typeOrder[b.type] || 9);
            if (orderDiff !== 0) return orderDiff;
            return a.file_name.localeCompare(b.file_name);
        });

        return {
            exam_id: examId,
            files
        };
    }
}

module.exports = new OmrPrintService();
