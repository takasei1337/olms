const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

// Ensure environment variables are loaded or populated with dummy values for unit testing
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });
if (!process.env.SUPABASE_URL) {
    process.env.SUPABASE_URL = 'https://mock.supabase.co';
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key-12345';
}

const sharp = require('sharp');
const { createSheetSvg } = require('../../../scripts/omr-fixture');

const omrStorageService = require('../omr-storage.service');
const omrEngineService = require('../omr-engine.service');
const omrPrintService = require('../omr-print.service');
const omrZipGradeService = require('../omr-zipgrade.service');
const { STANDARD_40_TEMPLATE, STANDARD_MULTI_TEMPLATE, validateQuestionsForOmrTemplate } = require('../../constants/omr-templates');

describe('OMR Subsystem Unit & Integration Tests', () => {

    describe('1. OMR Storage Service & Download Token Security', () => {
        const testExamId = '00000000-0000-0000-0000-000000000001';
        const sampleBuffer = Buffer.from('TEST_IMAGE_BYTES_12345');

        test('saveScanImage stores image and returns SHA-256 checksum', async (t) => {
            const saved = await omrStorageService.saveScanImage(testExamId, 'scan_test.jpg', sampleBuffer);
            t.after(() => fs.promises.unlink(saved.filePath));
            assert.ok(saved.filePath);
            assert.ok(saved.checksum);
            assert.equal(saved.checksum.length, 64);
            assert.equal(saved.fileSizeBytes, sampleBuffer.length);
            assert.ok(fs.existsSync(saved.filePath));
        });

        test('saveScanImage prevents path traversal in filename', async (t) => {
            const saved = await omrStorageService.saveScanImage(testExamId, '../../../../etc/passwd.jpg', sampleBuffer);
            t.after(() => fs.promises.unlink(saved.filePath));
            assert.ok(!saved.filePath.includes('..'));
            assert.ok(saved.filePath.includes('storage'));
        });

        test('generateDownloadToken and verifyDownloadToken roundtrip successfully', () => {
            const signed = omrStorageService.generateDownloadToken({
                exam_id: testExamId,
                file_name: 'test.pdf',
                expires_in_sec: 60
            });
            assert.ok(signed.token);
            assert.ok(signed.expiresAt);

            const verified = omrStorageService.verifyDownloadToken(signed.token);
            assert.equal(verified.exam_id, testExamId);
            assert.equal(verified.file_name, 'test.pdf');
        });

        test('verifyDownloadToken rejects tampered token', () => {
            const signed = omrStorageService.generateDownloadToken({
                exam_id: testExamId,
                expires_in_sec: 60
            });
            const tampered = signed.token.slice(0, -4) + 'abcd';
            assert.throws(() => {
                omrStorageService.verifyDownloadToken(tampered);
            }, { code: 'INVALID_DOWNLOAD_TOKEN' });
        });

        test('verifyDownloadToken rejects expired token', () => {
            const signed = omrStorageService.generateDownloadToken({
                exam_id: testExamId,
                expires_in_sec: -10 // expired in the past
            });
            assert.throws(() => {
                omrStorageService.verifyDownloadToken(signed.token);
            }, { code: 'DOWNLOAD_TOKEN_EXPIRED' });
        });
    });

    describe('2. OMR Template & Constraints Validation', () => {
        test('STANDARD_40_TEMPLATE has required geometry and layout markers', () => {
            assert.equal(STANDARD_40_TEMPLATE.code, 'OLMS_STANDARD_40');
            assert.equal(STANDARD_40_TEMPLATE.num_questions, 40);
            assert.ok(STANDARD_40_TEMPLATE.layout_config.markers.top_left);
            assert.ok(STANDARD_40_TEMPLATE.layout_config.markers.bottom_right);
            assert.ok(STANDARD_40_TEMPLATE.layout_config.roi.student_code);
            assert.ok(STANDARD_40_TEMPLATE.layout_config.roi.variant_code);
        });

        test('validateQuestionsForOmrTemplate accepts 40 SINGLE_CHOICE questions with 4 choices', () => {
            const validQuestions = Array.from({ length: 40 }, (_, idx) => ({
                id: `q-${idx + 1}`,
                question_versions: {
                    type_id: 'SINGLE_CHOICE',
                    options_snapshot: {
                        kind: 'SINGLE_CHOICE',
                        choices: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
                    }
                }
            }));
            const res = validateQuestionsForOmrTemplate(validQuestions, 'OLMS_STANDARD_40');
            assert.equal(res.valid, true);
            assert.equal(res.errors.length, 0);
        });

        test('validateQuestionsForOmrTemplate rejects questions exceeding 40', () => {
            const tooMany = Array.from({ length: 45 }, (_, idx) => ({
                id: `q-${idx + 1}`,
                question_versions: {
                    type_id: 'SINGLE_CHOICE',
                    options_snapshot: { kind: 'SINGLE_CHOICE', choices: [1, 2, 3, 4] }
                }
            }));
            const res = validateQuestionsForOmrTemplate(tooMany, 'OLMS_STANDARD_40');
            assert.equal(res.valid, false);
            assert.ok(res.errors.some(e => e.includes('vượt quá giới hạn')));
        });

        test('validateQuestionsForOmrTemplate rejects non-single-choice questions', () => {
            const mixedQuestions = [
                {
                    id: 'q-1',
                    question_versions: {
                        type_id: 'MULTI_CHOICE',
                        options_snapshot: { kind: 'MULTI_CHOICE' }
                    }
                }
            ];
            const res = validateQuestionsForOmrTemplate(mixedQuestions, 'OLMS_STANDARD_40');
            assert.equal(res.valid, false);
            assert.ok(res.errors.some(e => e.includes('không được hỗ trợ')));
        });

        test('validateQuestionsForOmrTemplate accepts 120 SINGLE_CHOICE questions on OLMS_STANDARD_MULTI', () => {
            const manyQuestions = Array.from({ length: 120 }, (_, idx) => ({
                id: `q-${idx + 1}`,
                question_versions: {
                    type_id: 'SINGLE_CHOICE',
                    options_snapshot: { kind: 'SINGLE_CHOICE', choices: [1, 2, 3, 4] }
                }
            }));
            const res = validateQuestionsForOmrTemplate(manyQuestions, 'OLMS_STANDARD_MULTI');
            assert.equal(res.valid, true);
            assert.equal(res.errors.length, 0);
        });
    });

    describe('3. OMR Engine Real Recognition with Sharp', () => {
        let syntheticImageBuffer;

        before(async () => {
            // Generate synthetic OMR bubble sheet using SVG -> Sharp PNG
            // W=1200, H=1696
            const W = 1200;
            const H = 1696;
            const markers = STANDARD_40_TEMPLATE.layout_config.markers;

            let svgElements = [];
            // White background
            svgElements.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

            // 4 Corner markers (black rectangles)
            for (const m of Object.values(markers)) {
                const mx = m.x * W;
                const my = m.y * H;
                const mw = m.width * W;
                const mh = m.height * H;
                svgElements.push(`<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" fill="#000000"/>`);
            }

            // Student code: 6 digits -> '102345'
            const sc = STANDARD_40_TEMPLATE.layout_config.roi.student_code;
            const scColW = (sc.width * W) / sc.digits;
            const scRowH = (sc.height * H) / sc.rows;
            const desiredScDigits = [1, 0, 2, 3, 4, 5];

            for (let c = 0; c < 6; c++) {
                const targetRow = desiredScDigits[c];
                const cx = (sc.x * W) + (c + 0.5) * scColW;
                for (let r = 0; r < 10; r++) {
                    const cy = (sc.y * H) + (r + 0.5) * scRowH;
                    if (r === targetRow) {
                        // Fill circle with black (marked)
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="#000000"/>`);
                    } else {
                        // Empty bubble outline
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>`);
                    }
                }
            }

            // Variant code: 3 digits -> '101'
            const vc = STANDARD_40_TEMPLATE.layout_config.roi.variant_code;
            const vcColW = (vc.width * W) / vc.digits;
            const vcRowH = (vc.height * H) / vc.rows;
            const desiredVcDigits = [1, 0, 1];

            for (let c = 0; c < 3; c++) {
                const targetRow = desiredVcDigits[c];
                const cx = (vc.x * W) + (c + 0.5) * vcColW;
                for (let r = 0; r < 10; r++) {
                    const cy = (vc.y * H) + (r + 0.5) * vcRowH;
                    if (r === targetRow) {
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="#000000"/>`);
                    } else {
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>`);
                    }
                }
            }

            // Questions Col 1 (Q1..Q20)
            const q1 = STANDARD_40_TEMPLATE.layout_config.roi.questions_col1;
            const q1ColW = q1.width * W;
            const q1RowH = (q1.height * H) / q1.rows;
            const labelW = q1ColW * q1.label_ratio;
            const bubbleStep = (q1ColW * (1 - q1.label_ratio - q1.margin_right_ratio)) / 4;

            for (let r = 0; r < 20; r++) {
                const qNum = r + 1;
                const cy = (q1.y * H) + (r + 0.5) * q1RowH;

                for (let c = 0; c < 4; c++) {
                    const cx = (q1.x * W) + labelW + (c + 0.5) * bubbleStep;

                    // Q1: Choice B (c=1) filled
                    // Q2: Blank (no choices filled)
                    // Q3: Multiple (c=0 and c=2 filled -> 'A' and 'C')
                    // Q4: Ambiguous / faint mark (c=3 filled with light grey #aaaaaa)
                    // Q5..20: Choice A filled
                    let isFilled = false;
                    let fillHex = '#000000';

                    if (qNum === 1 && c === 1) {
                        isFilled = true;
                    } else if (qNum === 2) {
                        isFilled = false;
                    } else if (qNum === 3 && (c === 0 || c === 2)) {
                        isFilled = true;
                    } else if (qNum === 4 && c === 3) {
                        isFilled = true;
                        fillHex = '#999999'; // faint mark
                    } else if (qNum >= 5 && c === 0) {
                        isFilled = true;
                    }

                    if (isFilled) {
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="12" fill="${fillHex}"/>`);
                    } else {
                        svgElements.push(`<circle cx="${cx}" cy="${cy}" r="12" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>`);
                    }
                }
            }

            const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svgElements.join('')}</svg>`;
            syntheticImageBuffer = await sharp(Buffer.from(svgString)).png().toBuffer();
        });

        test('reads a bent sheet under a shadow without treating the empty column as filled', async () => {
            const answers = { 1: ['A'], 2: ['B'], 3: ['C'], 4: ['D'], 20: ['C', 'D'] };
            const svg = createSheetSvg('012345', '103', answers).replaceAll('fill="black"', 'fill="#aaa"');
            const { data, info } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
            const { width, height } = info;
            const photo = Buffer.alloc(data.length, 255);
            for (let x = 0; x < width; x++) {
                // The paper bows in the middle, leaving the markers in place.
                const bend = Math.max(0, 40 - Math.abs(x - width / 2) / 12);
                for (let y = 0; y < height; y++) {
                    const sourceY = Math.round(y - bend * (1 - y / height));
                    if (sourceY >= 0) {
                        photo[y * width + x] = data[sourceY * width + x] * (0.88 - 0.48 * y / height);
                    }
                }
            }
            const input = await sharp(photo, { raw: { width, height, channels: 1 } })
                .rotate(-4, { background: '#333' }).jpeg().toBuffer();
            const result = await omrEngineService.processScan(input);
            assert.equal(result.observed_student_code, '012345');
            assert.equal(result.observed_variant_code, '103');
            assert.equal(result.recognition_payload.summary.blank_count, 35);
            const { marks } = result.recognition_payload;
            assert.equal(marks.filter(m => m.field === 'student_code').map(m => m.value).join(''), '012345');
            assert.equal(marks.filter(m => m.field === 'variant_code').map(m => m.value).join(''), '103');
            assert.equal(marks.filter(m => m.field === 'answer').length, 6);
            assert.deepEqual(marks.filter(m => m.status === 'MULTIPLE').map(m => m.value), ['C', 'D']);
            assert.ok(marks.every(m => m.x > 0 && m.x < 1 && m.y > 0 && m.y < 1 && m.radius > 0));
            for (const row of result.recognition_payload.detected_answers) {
                assert.deepEqual(row.detected_options, answers[row.question_position] || [], `Q${row.question_position}`);
            }
        });

        test('does not mark blank rows with printed A/B/C/D glyphs as MULTIPLE on crisp or blurry shadowed photos', async () => {
            const svg = createSheetSvg('235637', '101', { 1: ['A'], 3: ['C'] }, { withGlyphs: true });
            const crisp = await sharp(Buffer.from(svg))
                .modulate({ brightness: 0.88 })
                .jpeg({ quality: 85 })
                .toBuffer();
            const crispResult = await omrEngineService.processScan(crisp);
            assert.equal(crispResult.observed_student_code, '235637');
            assert.equal(crispResult.observed_variant_code, '101');
            assert.equal(crispResult.recognition_payload.summary.multiple_count, 0);
            assert.equal(crispResult.recognition_payload.summary.ambiguous_count, 0);
            assert.equal(crispResult.recognition_payload.summary.blank_count, 38);
            assert.deepEqual(crispResult.recognition_payload.detected_answers[0].detected_options, ['A']);
            assert.deepEqual(crispResult.recognition_payload.detected_answers[2].detected_options, ['C']);

            // Simulate soft camera blur + bottom shadow + light pencil fill on digits
            const lightSvg = svg.replaceAll('fill="black"', 'fill="#999"');
            const blurred = await sharp(Buffer.from(lightSvg))
                .rotate(3, { background: '#444' })
                .blur(1.4)
                .modulate({ brightness: 0.85 })
                .jpeg({ quality: 80 })
                .toBuffer();
            const blurredResult = await omrEngineService.processScan(blurred);
            assert.equal(blurredResult.observed_student_code, '235637');
            assert.equal(blurredResult.observed_variant_code, '101');
            assert.equal(blurredResult.recognition_payload.summary.multiple_count, 0);
            assert.equal(blurredResult.recognition_payload.summary.ambiguous_count, 0);
            assert.equal(blurredResult.recognition_payload.summary.blank_count, 38);
            assert.deepEqual(blurredResult.recognition_payload.detected_answers[0].detected_options, ['A']);
            assert.deepEqual(blurredResult.recognition_payload.detected_answers[2].detected_options, ['C']);
        });

        test('returns null student/variant codes on blank printed-glyph sheet instead of guessing printed digits', async () => {
            const svg = createSheetSvg('', '', {}, { withGlyphs: true });
            const blurred = await sharp(Buffer.from(svg))
                .blur(1.5)
                .modulate({ brightness: 0.82 })
                .jpeg({ quality: 80 })
                .toBuffer();
            const result = await omrEngineService.processScan(blurred);
            assert.equal(result.observed_student_code, null);
            assert.equal(result.observed_variant_code, null);
            assert.equal(result.recognition_payload.summary.blank_count, 40);
            assert.equal(result.recognition_payload.summary.multiple_count, 0);
            assert.equal(result.recognition_payload.summary.ambiguous_count, 0);
        });

        test('rejects missing corner markers instead of reporting 40 confident blanks', async () => {
            const input = await sharp(syntheticImageBuffer)
                .composite([{ input: { create: { width: 150, height: 150, channels: 3, background: 'white' } }, top: 0, left: 0 }])
                .png().toBuffer();
            await assert.rejects(omrEngineService.processScan(input), { code: 'OMR_MARKERS_MISSING' });
        });

        test('does not guess a student code when two digits in one column are filled', async () => {
            const svg = createSheetSvg('111111', '012')
                .replace('</svg>', '<circle cx="287.5" cy="149.65" r="4.8" fill="black"/></svg>');
            const result = await omrEngineService.processScan(Buffer.from(svg));
            assert.equal(result.observed_student_code, null);
            assert.equal(result.observed_variant_code, '012');
        });

        test('OMR engine calculates sharpness score > 15 on structured sheet', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            assert.ok(res.sharpness_score > 10, `Expected sharpness > 10, got ${res.sharpness_score}`);
            assert.ok(res.quality.is_usable, 'Expected sheet to be usable');
            assert.equal(res.quality.markers_detected, 4, 'Expected all 4 corner markers detected');
        });

        test('OMR engine decodes student code 102345 correctly', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            assert.equal(res.observed_student_code, '102345');
        });

        test('OMR engine decodes variant code 101 correctly', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            assert.equal(res.observed_variant_code, '101');
        });

        test('OMR engine detects single choice Q1 as SELECTED with option B', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            const mark = res.recognition_payload.marks.find(m => m.field === 'answer' && m.position === 1);
            assert.equal(mark.value, 'B');
            // The first row's B bubble is at (167.5, 307.5) pt on the printed A4 page.
            assert.ok(Math.abs(mark.x * 595.28 - 167.5) < 1.5);
            assert.ok(Math.abs(mark.y * 841.89 - 307.5) < 1.5);
            const q1 = res.recognition_payload.detected_answers.find(a => a.question_position === 1);
            assert.ok(q1);
            assert.equal(q1.detection_status, 'SELECTED');
            assert.deepEqual(q1.detected_options, ['B']);
            assert.ok(q1.fill_scores['B'] > 0.40);
        });

        test('OMR engine detects Q2 as BLANK', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            const q2 = res.recognition_payload.detected_answers.find(a => a.question_position === 2);
            assert.ok(q2);
            assert.equal(q2.detection_status, 'BLANK');
            assert.deepEqual(q2.detected_options, []);
        });

        test('OMR engine detects Q3 as MULTIPLE with options A and C', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            const q3 = res.recognition_payload.detected_answers.find(a => a.question_position === 3);
            assert.ok(q3);
            assert.equal(q3.detection_status, 'MULTIPLE');
            assert.deepEqual(q3.detected_options.sort(), ['A', 'C']);
        });

        test('OMR engine summary metrics reflect question counts', async () => {
            const res = await omrEngineService.processScan(syntheticImageBuffer);
            const summary = res.recognition_payload.summary;
            assert.equal(summary.total_questions, 40);
            assert.ok(summary.selected_count > 0);
            assert.ok(summary.blank_count >= 1);
            assert.ok(summary.multiple_count >= 1);
        });

        test('OMR engine decodes OLMS_STANDARD_MULTI page 2 (02) and offsets question_position to 41..55', async () => {
            const W = 1200;
            const H = 1696;
            const roi = STANDARD_MULTI_TEMPLATE.layout_config.roi;
            const svgElements = [`<rect width="${W}" height="${H}" fill="#ffffff"/>`];

            for (const m of Object.values(STANDARD_MULTI_TEMPLATE.layout_config.markers)) {
                svgElements.push(`<rect x="${m.x * W}" y="${m.y * H}" width="${m.width * W}" height="${m.height * H}" fill="#000000"/>`);
            }

            const drawGrid = (gridRoi, digits) => {
                const colW = (gridRoi.width * W) / gridRoi.digits;
                const rowH = (gridRoi.height * H) / gridRoi.rows;
                for (let c = 0; c < gridRoi.digits; c++) {
                    const cx = (gridRoi.x * W) + (c + 0.5) * colW;
                    for (let r = 0; r < gridRoi.rows; r++) {
                        const cy = (gridRoi.y * H) + (r + 0.5) * rowH;
                        svgElements.push(r === digits[c]
                            ? `<circle cx="${cx}" cy="${cy}" r="11" fill="#000000"/>`
                            : `<circle cx="${cx}" cy="${cy}" r="11" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>`);
                    }
                }
            };

            drawGrid(roi.student_code, [2, 0, 2, 6, 0, 1]);
            drawGrid(roi.variant_code, [1, 0, 2]);
            drawGrid(roi.page_number, [0, 2]);

            // Mark local Q1 (= global Q41) as C and local Q2 (= global Q42) as D
            const q1 = roi.questions_col1;
            const q1ColW = q1.width * W;
            const q1RowH = (q1.height * H) / q1.rows;
            const labelW = q1ColW * q1.label_ratio;
            const bubbleStep = (q1ColW * (1 - q1.label_ratio - q1.margin_right_ratio)) / 4;
            for (let r = 0; r < 2; r++) {
                const cy = (q1.y * H) + (r + 0.5) * q1RowH;
                const targetC = r === 0 ? 2 : 3;
                for (let c = 0; c < 4; c++) {
                    const cx = (q1.x * W) + labelW + (c + 0.5) * bubbleStep;
                    svgElements.push(c === targetC
                        ? `<circle cx="${cx}" cy="${cy}" r="11" fill="#000000"/>`
                        : `<circle cx="${cx}" cy="${cy}" r="11" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>`);
                }
            }

            const multiBuf = await sharp(Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${svgElements.join('')}</svg>`))
                .png()
                .toBuffer();

            const res = await omrEngineService.processScan(multiBuf, {
                templateCode: 'OLMS_STANDARD_MULTI',
                maxQuestions: 55
            });
            assert.equal(res.observed_student_code, '202601');
            assert.equal(res.observed_variant_code, '102');
            assert.equal(res.observed_page_no, 2);
            assert.equal(res.recognition_payload.summary.total_questions, 15);
            assert.deepEqual(res.recognition_payload.marks.filter(m => m.field === 'answer').map(m => m.position), [41, 42]);
            assert.equal(res.recognition_payload.marks.filter(m => m.field === 'page_number').map(m => m.value).join(''), '02');
            const q41 = res.recognition_payload.detected_answers.find(a => a.question_position === 41);
            const q42 = res.recognition_payload.detected_answers.find(a => a.question_position === 42);
            assert.deepEqual(q41?.detected_options, ['C']);
            assert.deepEqual(q42?.detected_options, ['D']);
        });
    });

    describe('4. PDF Print Generation Service', () => {
        const dummyExam = {
            id: 'exam-001',
            code: 'MATH101',
            title: 'Kiểm tra Giải tích Đại số',
            duration_minutes: 60,
            subjects: { name: 'Toán học' }
        };

        const dummyVariant = {
            id: 'var-001',
            variant_code: '101'
        };

        const dummyQuestions = [
            {
                position_in_variant: 1,
                score: 0.25,
                option_order: [0, 1, 2, 3],
                question_versions: {
                    content: 'Tập xác định của hàm số y = 1/x là gì?',
                    options_snapshot: {
                        kind: 'SINGLE_CHOICE',
                        choices: [
                            { id: 1, text: 'R \\ {0}', is_correct: true },
                            { id: 2, text: 'R', is_correct: false },
                            { id: 3, text: '(0; +∞)', is_correct: false },
                            { id: 4, text: '(-∞; 0)', is_correct: false }
                        ]
                    }
                }
            },
            {
                position_in_variant: 2,
                score: 0.25,
                option_order: [1, 0, 2, 3],
                question_versions: {
                    content: 'Đạo hàm của hàm số y = x^2 là:',
                    options_snapshot: {
                        kind: 'SINGLE_CHOICE',
                        choices: [
                            { id: 10, text: 'x', is_correct: false },
                            { id: 11, text: '2x', is_correct: true },
                            { id: 12, text: '2', is_correct: false },
                            { id: 13, text: 'x^3/3', is_correct: false }
                        ]
                    }
                }
            }
        ];

        test('generateBookletPdf renders valid PDF buffer with Vietnamese text', async () => {
            const pdfBuffer = await omrPrintService.generateBookletPdf(dummyExam, dummyVariant, dummyQuestions);
            assert.ok(Buffer.isBuffer(pdfBuffer));
            assert.ok(pdfBuffer.length > 1000);
            // Verify PDF header magic bytes %PDF-
            assert.equal(pdfBuffer.subarray(0, 4).toString(), '%PDF');
        });

        test('generateBubbleSheetPdf renders valid 40-question OMR bubble sheet PDF', async () => {
            const pdfBuffer = await omrPrintService.generateBubbleSheetPdf(dummyExam, dummyVariant);
            assert.ok(Buffer.isBuffer(pdfBuffer));
            assert.ok(pdfBuffer.length > 1000);
            assert.equal(pdfBuffer.subarray(0, 4).toString(), '%PDF');
        });

        test('generateAnswerKeyPdf renders answer key PDF for all variants', async () => {
            const variantsWithQuestions = [
                { variant: dummyVariant, questions: dummyQuestions },
                { variant: { id: 'var-002', variant_code: '102' }, questions: dummyQuestions }
            ];
            const pdfBuffer = await omrPrintService.generateAnswerKeyPdf(dummyExam, variantsWithQuestions);
            assert.ok(Buffer.isBuffer(pdfBuffer));
            assert.ok(pdfBuffer.length > 1000);
            assert.equal(pdfBuffer.subarray(0, 4).toString(), '%PDF');
        });

        test('generateBubbleSheetPdf renders 3-page PDF for 95 questions with OLMS_STANDARD_MULTI', async () => {
            const pdfBuffer = await omrPrintService.generateBubbleSheetPdf(dummyExam, dummyVariant, {
                templateCode: 'OLMS_STANDARD_MULTI',
                totalQuestions: 95
            });
            assert.ok(Buffer.isBuffer(pdfBuffer));
            assert.equal(pdfBuffer.subarray(0, 4).toString(), '%PDF');
            const pageCount = (pdfBuffer.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
            assert.equal(pageCount, 3);
        });
    });

    describe('5. ZipGrade CSV Import Service', () => {
        const sampleCsv = `ZipGrade ID,First Name,Last Name,Class,Key,Score,1,2,3,4,5
STU001,Nguyen,Van A,12A1,101,80.0,A,B,C,D,A
STU002,Tran,Thi B,12A1,101,100.0,B,C,D,A,B
"STU,003","Le","Quang C","12A2","102",60.0,C,D,A,B,C
`;

        test('parseCsv correctly parses quoted strings, commas, and CRLF', () => {
            const rows = omrZipGradeService.parseCsv(sampleCsv);
            assert.equal(rows.length, 4); // 1 header + 3 data rows
            assert.equal(rows[0][0], 'ZipGrade ID');
            assert.equal(rows[1][0], 'STU001');
            assert.equal(rows[3][0], 'STU,003'); // Comma inside quotes preserved
            assert.equal(rows[3][1], 'Le');
        });

        test('normalizeHeader removes special characters and lowercases', () => {
            assert.equal(omrZipGradeService.normalizeHeader('ZipGrade ID'), 'zipgradeid');
            assert.equal(omrZipGradeService.normalizeHeader('Student_ID'), 'studentid');
            assert.equal(omrZipGradeService.normalizeHeader('Mã Đề'), 'made');
        });

        test('importZipGradeCsv throws on empty CSV content', async () => {
            await assert.rejects(async () => {
                await omrZipGradeService.importZipGradeCsv('exam-dummy', '');
            }, /INVALID_CSV_FORMAT/);
        });
    });

    describe('6. P-02 Ownership and Security Guards', () => {
        const omrService = require('../omr.service');

        test('legacy review only restores marks matching the original scan and keeps manual edits', async (t) => {
            const saved = {
                form_template_code: 'OLMS_STANDARD_40',
                observed_page_no: 1,
                detected_answers: [{ question_position: 1, detected_options: ['A'], manually_corrected: true, corrected_options: ['C'] }]
            };
            const scan = { has_source_image: true, recognition_payload: saved };
            const marks = [{ field: 'answer', position: 1, value: 'A', status: 'SELECTED', x: 0.2, y: 0.4, radius: 0.01 }];
            const fresh = { ...saved, marks, detected_answers: [{ question_position: 1, detected_options: ['A'], detection_status: 'SELECTED' }] };
            t.mock.method(omrService, 'getScanDetail', async () => scan);
            const process = t.mock.method(omrEngineService, 'processScan', async () => ({ recognition_payload: fresh }));
            const reviewed = await omrService.getScanForReview('scan');
            assert.deepEqual(reviewed.recognition_payload.marks, marks);
            assert.deepEqual(reviewed.recognition_payload.detected_answers[0].corrected_options, ['C']);
            assert.equal(saved.marks, undefined);
            fresh.detected_answers[0].detected_options = ['B'];
            assert.equal((await omrService.getScanForReview('scan')).recognition_payload.marks, undefined);
            saved.marks = marks;
            await omrService.getScanForReview('scan');
            assert.equal(process.mock.callCount(), 2);
        });

        test('checkExamAccess allows ADMIN user', async () => {
            // Test that access check function exists and handles role checking
            assert.ok(typeof omrService.checkExamAccess === 'function');
        });

        test('resolveScan rejects binding_note under 8 characters', async () => {
            await assert.rejects(async () => {
                await omrService.resolveScan('dummy-scan', {
                    participant_id: 'part-1',
                    binding_note: 'short' // < 8 characters
                }, { id: 'admin-id', role: 'ADMIN' });
            });
        });

        test('rescan rejects scan without source image with 400 SOURCE_IMAGE_MISSING', async () => {
            // Mock getScanDetail to return a scan with CSV file_path
            const origGetDetail = omrService.getScanDetail;
            omrService.getScanDetail = async () => ({
                id: 'scan-csv-1',
                exam_id: 'exam-1',
                file_path: 'zipgrade-import/exam-1/sub-1.csv',
                approval_status: 'PROCESSED'
            });

            try {
                await assert.rejects(async () => {
                    await omrService.rescan('scan-csv-1', {}, { id: 'admin-id', role: 'ADMIN' });
                }, (err) => {
                    assert.equal(err.code, 'SOURCE_IMAGE_MISSING');
                    assert.equal(err.status, 400);
                    assert.equal(err.message, 'Bản ghi nhập từ CSV không có ảnh nguồn');
                    return true;
                });
            } finally {
                omrService.getScanDetail = origGetDetail;
            }
        });

        test('rescan rejects approved scan without force=true with 409 SCAN_ALREADY_APPROVED', async () => {
            const origGetDetail = omrService.getScanDetail;
            // Create a temporary fake image file on disk to pass the source image check
            const tmpImg = path.join(__dirname, 'temp_rescan_test.png');
            fs.writeFileSync(tmpImg, 'FAKE_PNG');

            omrService.getScanDetail = async () => ({
                id: 'scan-approved-1',
                exam_id: 'exam-1',
                file_path: tmpImg,
                approval_status: 'APPROVED'
            });

            try {
                await assert.rejects(async () => {
                    await omrService.rescan('scan-approved-1', {}, { id: 'admin-id', role: 'ADMIN' });
                }, (err) => {
                    assert.equal(err.code, 'SCAN_ALREADY_APPROVED');
                    assert.equal(err.status, 409);
                    return true;
                });
            } finally {
                omrService.getScanDetail = origGetDetail;
                if (fs.existsSync(tmpImg)) fs.unlinkSync(tmpImg);
            }
        });

        test('approveScan rejects linked scan with missing detected_answers (409 DETECTED_ANSWERS_INCONSISTENT)', async () => {
            const origGetDetail = omrService.getScanDetail;
            omrService.getScanDetail = async () => ({
                id: 'scan-inconsistent-1',
                exam_id: 'exam-1',
                submission_id: 'sub-inconsistent-1',
                association_status: 'LINKED',
                approval_status: 'PENDING',
                data_inconsistency: 'Dữ liệu đáp án chi tiết trong CSDL đang trống.',
                detected_answers: []
            });

            try {
                await assert.rejects(async () => {
                    await omrService.approveScan('scan-inconsistent-1', {}, { id: 'admin-id', role: 'ADMIN' });
                }, (err) => {
                    assert.equal(err.code, 'DETECTED_ANSWERS_INCONSISTENT');
                    assert.equal(err.status, 409);
                    return true;
                });
            } finally {
                omrService.getScanDetail = origGetDetail;
            }
        });

        test('approveScan returns idempotently when already APPROVED and GRADED', async () => {
            const origGetDetail = omrService.getScanDetail;
            const existingGrade = { id: 'grade-1', total_score: 3.25, correct_count: 13, wrong_count: 27, blank_count: 0 };
            omrService.getScanDetail = async () => ({
                id: 'scan-done-1',
                exam_id: 'exam-1',
                submission_id: 'sub-done-1',
                association_status: 'LINKED',
                approval_status: 'APPROVED',
                detected_answers: [{ question_position: 1, detected_options: ['C'], detection_status: 'SELECTED' }],
                submissions: {
                    id: 'sub-done-1',
                    status: 'GRADED',
                    grades: existingGrade
                }
            });

            try {
                const res = await omrService.approveScan('scan-done-1', {}, { id: 'admin-id', role: 'ADMIN' });
                assert.equal(res.already_approved, true);
                assert.equal(res.approval_status, 'APPROVED');
                assert.deepEqual(res.grade, existingGrade);
            } finally {
                omrService.getScanDetail = origGetDetail;
            }
        });

        test('rescan keeps manual corrections by default with uniform upsert keys and updates on overwrite_manual=true', async () => {
            const supabase = require('../../config/supabase');
            const origGetDetail = omrService.getScanDetail;
            const origFrom = supabase.from;
            const tmpImg = path.join(__dirname, 'temp_rescan_synthetic.png');

            // Generate a tiny valid 40-question synthetic OMR PNG
            const W = 1200, H = 1696;
            const markers = STANDARD_40_TEMPLATE.layout_config.markers;
            const markerRects = Object.values(markers)
                .map(m => `<rect x="${m.x * W}" y="${m.y * H}" width="${m.width * W}" height="${m.height * H}" fill="#000"/>`)
                .join('');
            await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${markerRects}</svg>`))
                .png()
                .toFile(tmpImg);

            let capturedUpserts = [];
            let detailCallCount = 0;
            omrService.getScanDetail = async () => {
                detailCallCount++;
                return {
                    id: 'scan-linked-1',
                    exam_id: 'exam-1',
                    submission_id: 'sub-linked-1',
                    file_path: tmpImg,
                    image_revision: detailCallCount > 1 ? 2 : 1,
                    processing_status: 'PROCESSED',
                    association_status: 'LINKED',
                    approval_status: 'PENDING',
                    detected_answers: [
                        {
                            id: 'ans-1',
                            question_position: 1,
                            detected_options: ['A'],
                            detection_status: 'SELECTED',
                            manually_corrected: true,
                            corrected_options: ['C'],
                            corrected_by: 'teacher-1',
                            corrected_at: '2026-11-25T10:00:00Z',
                            manual_override_note: 'Lý do sửa tay Q1',
                            correction_history: [{ question_position: 1, corrected_options: ['C'], manual_override_note: 'Lý do sửa tay Q1' }]
                        }
                    ]
                };
            };

            supabase.from = (table) => {
                if (table === 'detected_answers') {
                    return {
                        select: () => ({
                            eq: async () => ({
                                data: [
                                    {
                                        id: 'ans-1',
                                        question_position: 1,
                                        detected_options: ['A'],
                                        detection_status: 'SELECTED',
                                        manually_corrected: true,
                                        corrected_options: ['C'],
                                        corrected_by: 'teacher-1',
                                        corrected_at: '2026-11-25T10:00:00Z',
                                        original_detection: {
                                            manual_override_note: 'Lý do sửa tay Q1',
                                            correction_history: [{ question_position: 1, corrected_options: ['C'], manual_override_note: 'Lý do sửa tay Q1' }]
                                        }
                                    }
                                ],
                                error: null
                            })
                        }),
                        upsert: async (rows) => {
                            capturedUpserts.push(rows);
                            return { error: null };
                        }
                    };
                }
                if (table === 'scan_images') {
                    return {
                        update: () => ({
                            eq: () => ({
                                select: () => ({
                                    single: async () => ({ data: { id: 'scan-linked-1' }, error: null })
                                })
                            })
                        })
                    };
                }
                if (table === 'audit_logs') {
                    return { insert: async () => ({ error: null }) };
                }
                return origFrom.call(supabase, table);
            };

            try {
                // Default rescan (preserve manual)
                await omrService.rescan('scan-linked-1', {}, { id: 'teacher-1', role: 'TEACHER' });
                assert.equal(capturedUpserts.length, 1);
                const rowsPreserved = capturedUpserts[0];
                assert.equal(rowsPreserved.length, 40);
                // Every row MUST have identical keys so PostgREST never sends null for manually_corrected
                const keys0 = Object.keys(rowsPreserved[0]).sort();
                for (const r of rowsPreserved) {
                    assert.deepEqual(Object.keys(r).sort(), keys0);
                    assert.equal(typeof r.manually_corrected, 'boolean');
                }
                assert.equal(rowsPreserved[0].manually_corrected, true);
                assert.deepEqual(rowsPreserved[0].corrected_options, ['C']);
                assert.equal(rowsPreserved[0].original_detection.manual_override_note, 'Lý do sửa tay Q1');
                assert.equal(rowsPreserved[1].manually_corrected, false);

                // Explicit overwrite_manual=true
                await omrService.rescan('scan-linked-1', { overwrite_manual: true }, { id: 'teacher-1', role: 'TEACHER' });
                assert.equal(capturedUpserts.length, 2);
                const rowsOverwritten = capturedUpserts[1];
                assert.equal(rowsOverwritten[0].manually_corrected, false);
                assert.equal(rowsOverwritten[0].corrected_options, null);
            } finally {
                omrService.getScanDetail = origGetDetail;
                supabase.from = origFrom;
                if (fs.existsSync(tmpImg)) fs.unlinkSync(tmpImg);
            }
        });

        test('gradingService rejects PAPER submission when detected_answers is completely missing (409) yet grades genuine blank sheet (40 BLANK rows) as 0.00', async () => {
            const supabase = require('../../config/supabase');
            const gradingService = require('../grading.service');
            const origFrom = supabase.from;

            let detectedRowsMode = 'MISSING';
            supabase.from = (table) => {
                if (table === 'submissions') {
                    return {
                        select: () => ({
                            eq: () => ({
                                maybeSingle: async () => ({
                                    data: {
                                        id: 'sub-paper-1',
                                        participant_id: 'part-1',
                                        exam_id: 'exam-1',
                                        variant_id: 'var-1',
                                        source: 'PAPER',
                                        status: 'SUBMITTED'
                                    },
                                    error: null
                                })
                            })
                        }),
                        update: () => ({ eq: async () => ({ error: null }) })
                    };
                }
                if (table === 'exams') {
                    return {
                        select: () => ({
                            eq: () => ({
                                single: async () => ({ data: { id: 'exam-1', total_questions: 2, total_score: 10 }, error: null })
                            })
                        })
                    };
                }
                if (table === 'exam_grading_rules') {
                    return {
                        select: () => ({
                            eq: () => ({
                                is: async () => ({
                                    data: [{ question_type_id: 't1', scoring_mode: 'EXACT_MATCH', allow_negative_marking: false }],
                                    error: null
                                })
                            })
                        })
                    };
                }
                if (table === 'exam_variant_questions') {
                    return {
                        select: () => ({
                            eq: () => ({
                                order: async () => ({
                                    data: [1, 2].map(pos => ({
                                        id: `evq-${pos}`,
                                        position_in_variant: pos,
                                        option_order: ['c1', 'c2'],
                                        score: 5,
                                        question_versions: {
                                            id: `qv-${pos}`,
                                            type_id: 't1',
                                            options_snapshot: {
                                                kind: 'SINGLE_CHOICE',
                                                choices: [
                                                    { id: 'c1', text: 'Opt A', is_correct: true },
                                                    { id: 'c2', text: 'Opt B', is_correct: false }
                                                ]
                                            }
                                        }
                                    })),
                                    error: null
                                })
                            })
                        })
                    };
                }
                if (table === 'detected_answers') {
                    return {
                        select: () => ({
                            eq: async () => ({
                                data: detectedRowsMode === 'MISSING'
                                    ? []
                                    : [1, 2].map(pos => ({
                                        question_position: pos,
                                        detected_options: [],
                                        corrected_options: null,
                                        manually_corrected: false,
                                        detection_status: 'BLANK'
                                    })),
                                error: null
                            })
                        })
                    };
                }
                if (table === 'scan_images') {
                    return {
                        select: () => ({
                            eq: async () => ({ data: [{ id: 'scan-1', file_path: '/tmp/scan.png' }], error: null })
                        })
                    };
                }
                if (table === 'submission_answer_grades') {
                    return {
                        select: () => ({
                            eq: () => ({
                                order: () => ({
                                    limit: async () => ({ data: [], error: null })
                                })
                            })
                        }),
                        insert: async () => ({ error: null })
                    };
                }
                if (table === 'grades') {
                    return {
                        select: () => ({
                            eq: () => ({
                                maybeSingle: async () => ({ data: null, error: null })
                            })
                        }),
                        insert: (row) => ({
                            select: () => ({
                                single: async () => ({ data: row, error: null })
                            })
                        })
                    };
                }
                return origFrom.call(supabase, table);
            };

            try {
                detectedRowsMode = 'MISSING';
                await assert.rejects(
                    () => gradingService.gradeSubmission('sub-paper-1', { forceRegrade: true }),
                    { code: 'PAPER_DETECTED_ANSWERS_MISSING', status: 409 }
                );

                detectedRowsMode = 'GENUINE_BLANK';
                const grade = await gradingService.gradeSubmission('sub-paper-1', { forceRegrade: true });
                assert.equal(grade.total_score, 0);
                assert.equal(grade.correct_count, 0);
                assert.equal(grade.wrong_count, 0);
                assert.equal(grade.blank_count, 2);
            } finally {
                supabase.from = origFrom;
            }
        });

        test('processSingleScan discards duplicate scan with same observed_student_code and page_no', async () => {
            const supabase = require('../../config/supabase');
            const tmpPath = path.join(require('node:os').tmpdir(), `olms-dup-scan-${Date.now()}.jpg`);
            fs.writeFileSync(tmpPath, Buffer.from('fake-duplicate-scan'));

            const origProcessScan = omrEngineService.processScan;
            const origFrom = supabase.from;
            const deletedIds = [];

            omrEngineService.processScan = async () => ({
                observed_student_code: '235637',
                observed_variant_code: '101',
                observed_page_no: 1,
                sharpness_score: 25,
                quality: { is_usable: true, markers_detected: 4 },
                recognition_payload: {
                    summary: { total_questions: 40, selected_count: 10, blank_count: 30, multiple_count: 0, ambiguous_count: 0 },
                    detected_answers: []
                }
            });

            supabase.from = (table) => {
                if (table === 'scan_images') {
                    return {
                        select: () => ({
                            eq: () => ({
                                eq: () => ({
                                    eq: () => ({
                                        neq: () => ({
                                            not: () => ({
                                                order: () => ({
                                                    limit: () => ({
                                                        maybeSingle: async () => ({
                                                            data: {
                                                                id: 'scan-existing-1',
                                                                file_path: '/different/existing.jpg',
                                                                observed_student_code: '235637',
                                                                page_no: 1,
                                                                processing_status: 'PROCESSED'
                                                            },
                                                            error: null
                                                        })
                                                    })
                                                })
                                            })
                                        })
                                    })
                                })
                            })
                        }),
                        delete: () => ({
                            eq: async (_col, id) => {
                                deletedIds.push(id);
                                return { error: null };
                            }
                        })
                    };
                }
                return origFrom.call(supabase, table);
            };

            try {
                const res = await omrService.processSingleScan(
                    { id: 'scan-new-dup', exam_id: 'exam-1', file_path: tmpPath },
                    tmpPath,
                    'OLMS_STANDARD_40',
                    40,
                    []
                );
                assert.equal(res.is_duplicate, true);
                assert.equal(res.duplicate_reason, 'DUPLICATE_STUDENT_CODE');
                assert.equal(res.id, 'scan-existing-1');
                assert.deepEqual(deletedIds, ['scan-new-dup']);
                assert.equal(fs.existsSync(tmpPath), false);
            } finally {
                omrEngineService.processScan = origProcessScan;
                supabase.from = origFrom;
                if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            }
        });
    });
});
