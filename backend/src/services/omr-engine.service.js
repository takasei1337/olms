const sharp = require('sharp');
const { findMarkers, createProjection, locateGrid } = require('./omr-alignment');
const { getFormTemplate } = require('../constants/omr-templates');

/**
 * Service for Optical Mark Recognition (OMR) on paper exam answer sheets.
 * Processes scanned images using Sharp to evaluate bubble grids, student codes,
 * variant codes, and image quality metrics.
 */
class OmrEngineService {
    constructor() {
        this.workingWidth = 1200;
        this.workingHeight = 1696; // ~1:1.4133 aspect ratio for A4
    }

    /**
     * Compute sharpness score (0..100) using a 3x3 Laplacian edge convolution on a greyscale downsample.
     * @param {Buffer} rawBuffer 1-channel greyscale raw bytes
     * @param {number} width
     * @param {number} height
     * @returns {number} sharpness score 0..100
     */
    calculateSharpness(rawBuffer, width, height) {
        if (!rawBuffer || rawBuffer.length < width * height) return 0;

        let edgeSum = 0;
        let edgeSqSum = 0;
        let count = 0;
        const step = 4; // Sample every 4th pixel for high performance

        for (let y = 1; y < height - 1; y += step) {
            const rowOffset = y * width;
            const prevRow = (y - 1) * width;
            const nextRow = (y + 1) * width;

            for (let x = 1; x < width - 1; x += step) {
                const center = rawBuffer[rowOffset + x];
                const top = rawBuffer[prevRow + x];
                const bottom = rawBuffer[nextRow + x];
                const left = rawBuffer[rowOffset + x - 1];
                const right = rawBuffer[rowOffset + x + 1];

                // Laplacian 4-neighbor filter
                const lap = Math.abs(4 * center - top - bottom - left - right);
                edgeSum += lap;
                edgeSqSum += lap * lap;
                count++;
            }
        }

        if (count === 0) return 0;
        const mean = edgeSum / count;
        const variance = (edgeSqSum / count) - (mean * mean);
        const stdDev = Math.sqrt(Math.max(0, variance));

        // Map stdDev typical range (5..45) to 0..100
        const normalized = Math.min(100, Math.max(0, (stdDev / 35) * 100));
        return Number(normalized.toFixed(2));
    }

    // Compare the interior to nearby paper. Start at the 45th percentile so dark
    // printed bubble glyphs (A-D, 0-9 covering up to ~40% of the disk) are excluded,
    // while averaging through the 65th percentile still captures partial pencil marks.
    measureFill(pixels, width, { x, y }, radius, { lowPct = 0.45, highPct = 0.65 } = {}) {
        const inside = [];
        const outside = [];
        const limit = Math.ceil(radius * 1.4);
        for (let dy = -limit; dy <= limit; dy++) {
            for (let dx = -limit; dx <= limit; dx++) {
                const distance = (dx * dx + dy * dy) / (radius * radius);
                const value = pixels[(Math.round(y) + dy) * width + Math.round(x) + dx];
                if (distance < 0.78 ** 2) inside.push(value);
                if (distance > 1.23 ** 2 && distance < 1.4 ** 2) outside.push(value);
            }
        }
        const paper = outside.sort((a, b) => a - b)[Math.floor(outside.length / 2)];
        inside.sort((a, b) => a - b);
        const startIdx = Math.floor(inside.length * lowPct);
        const endIdx = Math.max(startIdx + 1, Math.floor(inside.length * highPct));
        let sum = 0;
        for (let i = startIdx; i < endIdx; i++) sum += inside[i];
        const ink = sum / (endIdx - startIdx);
        return Math.max(0, 1 - ink / Math.max(1, paper));
    }

    decodeDigitGrid(roi, readGrid, digitCfg, field, marks) {
        if (!roi) return null;
        const {
            floor,
            minLift,
            minDelta,
            secondMarkThreshold,
            secondMarkMinLift
        } = digitCfg;
        const xs = Array.from({ length: roi.digits }, (_, col) =>
            roi.x + (col + 0.5) * roi.width / roi.digits);
        const cols = readGrid(roi, xs);
        let digits = '';
        const digitMarks = [];
        for (let col = 0; col < roi.digits; col++) {
            const cells = cols[col];
            const scores = cells.map(cell => cell.score);
            const ranked = [...scores].sort((a, b) => b - a);
            // In a 10-row digit column, the median cell is guaranteed blank and gives
            // the local column baseline under uneven lighting or light pencil shading.
            const baseline = ranked[Math.floor(ranked.length / 2)] ?? 0;
            const topLift = ranked[0] - baseline;
            const runnerLift = ranked[1] - baseline;
            const margin = ranked[0] - ranked[1];
            const hasSecondMark = ranked[1] >= secondMarkThreshold && runnerLift >= secondMarkMinLift;
            if (ranked[0] < floor || topLift < minLift || margin < minDelta || hasSecondMark) {
                return null;
            }
            const digit = scores.indexOf(ranked[0]);
            digits += digit;
            digitMarks.push({
                ...cells[digit].location, field, position: col + 1, value: String(digit), status: 'SELECTED'
            });
        }
        marks.push(...digitMarks);
        return digits;
    }

    /**
     * Process an image buffer or file path through the OMR pipeline.
     * @param {Buffer|string} input Image file path or buffer
     * @param {object} [options]
     * @param {string} [options.templateCode] Form template code
     * @param {number} [options.pageNo] Explicit 1-based page number override
     * @param {number} [options.maxQuestions] Total questions in the exam to clamp trailing blank slots
     * @returns {Promise<object>} Recognition result
     */
    async processScan(input, options = {}) {
        const template = getFormTemplate(options.templateCode || 'OLMS_STANDARD_40');
        const img = sharp(input);
        const meta = await img.metadata();

        if (!meta.width || !meta.height) {
            const err = new Error('Invalid image file: missing dimensions.');
            err.code = 'INVALID_IMAGE_DIMENSIONS';
            err.status = 400;
            throw err;
        }

        // Normalize to standard working greyscale buffer
        const { data: rawBuffer, info } = await img
            .clone()
            .rotate()
            .flatten({ background: 'white' })
            .resize(this.workingWidth, this.workingHeight, { fit: 'fill' })
            .greyscale()
            .raw()
            .toBuffer({ resolveWithObject: true });

        const W = info.width;
        const H = info.height;

        const sharpnessScore = this.calculateSharpness(rawBuffer, W, H);

        const { markers, roi, bubble_dimensions: bubbleCfg } = template.layout_config;
        const points = findMarkers(rawBuffer, W, H, markers);
        const markersDetected = Object.keys(points).length;
        const project = createProjection(points, markers);
        if (!project) {
            const err = new Error('Không tìm đủ bốn mốc góc. Vui lòng chụp rõ toàn bộ phiếu.');
            err.code = 'OMR_MARKERS_MISSING';
            err.status = 422;
            throw err;
        }
        const isBlurryCamera = sharpnessScore < 15;
        // For soft/low-resolution cameras, apply a gentle 1-channel unsharp mask for
        // bubble alignment and fill measurement while keeping corner detection on rawBuffer.
        const readBuffer = isBlurryCamera
            ? await sharp(rawBuffer, { raw: { width: W, height: H, channels: 1 } })
                .sharpen({ sigma: 1.2, m1: 0.25, m2: 1.2 })
                .greyscale()
                .raw()
                .toBuffer()
            : rawBuffer;

        const minRingScore = isBlurryCamera ? 0.04 : 0.10;
        const fillThreshold = isBlurryCamera ? Math.min(bubbleCfg.fill_threshold, 0.155) : bubbleCfg.fill_threshold;
        const ambLow = isBlurryCamera ? Math.max(bubbleCfg.ambiguous_low, 0.10) : Math.max(bubbleCfg.ambiguous_low, 0.11);
        const minDelta = isBlurryCamera ? Math.min(bubbleCfg.min_delta, 0.075) : bubbleCfg.min_delta;
        const ambMinDelta = isBlurryCamera
            ? Math.min(bubbleCfg.ambiguous_min_delta ?? 0.06, 0.05)
            : (bubbleCfg.ambiguous_min_delta ?? 0.06);
        const digitCfg = {
            floor: isBlurryCamera ? 0.11 : 0.13,
            minLift: isBlurryCamera ? 0.065 : 0.08,
            minDelta: isBlurryCamera ? 0.045 : 0.055,
            secondMarkThreshold: fillThreshold,
            secondMarkMinLift: 0.08
        };

        const readGrid = (grid, xs) => {
            const isDigitGrid = Boolean(grid.digits);
            const radiusPt = isDigitGrid ? bubbleCfg.digit_radius_pt : bubbleCfg.radius_pt;
            const fillOpts = { lowPct: 0.45, highPct: 0.65 };
            const middle = grid.y + grid.height / 2;
            const midX = xs[Math.floor(xs.length / 2)];
            const radius = project(midX + radiusPt / template.page.width_pt, middle).x - project(midX, middle).x;
            const gridCenters = xs.map(x =>
                Array.from({ length: grid.rows }, (_, row) =>
                    project(x, grid.y + (row + 0.5) * grid.height / grid.rows)));
            const alignedGrid = locateGrid(readBuffer, W, H, gridCenters, radius, minRingScore);
            // Sample and annotate the same aligned pixel. Normalized coordinates
            // map back to the upright source even when its aspect ratio differs.
            return alignedGrid.map((colPoints, colIdx) => {
                const colRadius = project(xs[colIdx] + radiusPt / template.page.width_pt, middle).x - project(xs[colIdx], middle).x;
                return colPoints.map(point => ({
                    score: this.measureFill(readBuffer, W, point, colRadius, fillOpts),
                    location: {
                        x: (Math.round(point.x) + 0.5) / W,
                        y: (Math.round(point.y) + 0.5) / H,
                        radius: colRadius / W
                    }
                }));
            });
        };

        const marks = [];
        const readDigits = field => this.decodeDigitGrid(roi[field], readGrid, digitCfg, field, marks);
        const observedStudentCode = readDigits('student_code');
        const observedVariantCode = readDigits('variant_code');
        const observedPageCode = readDigits('page_number');
        const parsedPageNo = observedPageCode ? parseInt(observedPageCode, 10) : null;
        const effectivePageNo = Number.isInteger(options.pageNo) && options.pageNo >= 1
            ? options.pageNo
            : (Number.isInteger(parsedPageNo) && parsedPageNo >= 1 ? parsedPageNo : 1);

        // Decode questions using the page offset.
        const questionsPerPage = template.questions_per_page || template.num_questions || 40;
        const pageOffset = (effectivePageNo - 1) * questionsPerPage;
        const maxQuestions = Number.isInteger(options.maxQuestions) && options.maxQuestions > 0
            ? options.maxQuestions
            : (template.num_questions || null);
        const columns = [roi.questions_col1, roi.questions_col2];

        const detectedAnswers = [];
        let selectedCount = 0;
        let blankCount = 0;
        let multipleCount = 0;
        let ambiguousCount = 0;

        for (const colCfg of columns) {
            const numRows = colCfg.rows;
            const choices = colCfg.choices;
            const numChoices = choices.length;
            const start = colCfg.x + colCfg.width * colCfg.label_ratio;
            const step = colCfg.width * (1 - colCfg.label_ratio - colCfg.margin_right_ratio) / numChoices;
            const xs = choices.map((_, i) => start + (i + 0.5) * step);
            const cells = readGrid(colCfg, xs);

            for (let r = 0; r < numRows; r++) {
                const localQNum = colCfg.start_q + r;
                if (localQNum > questionsPerPage) break;
                const qNum = pageOffset + localQNum;
                if (maxQuestions && qNum > maxQuestions) break;

                const fillScores = {};
                const candidateChoices = [];
                const rankedChoices = [];

                for (let c = 0; c < numChoices; c++) {
                    const choiceLabel = choices[c];
                    const darkness = cells[c][r].score;
                    const roundedDarkness = Number(darkness.toFixed(3));
                    fillScores[choiceLabel] = roundedDarkness;
                    rankedChoices.push({ choice: choiceLabel, score: roundedDarkness });

                    if (roundedDarkness >= fillThreshold) {
                        candidateChoices.push(choiceLabel);
                    }
                }
                rankedChoices.sort((a, b) => b.score - a.score);
                const maxChoice = rankedChoices[0]?.choice ?? null;
                const maxDarkness = rankedChoices[0]?.score ?? 0;
                const runnerUpChoice = rankedChoices[1]?.choice ?? null;
                const runnerUpDarkness = rankedChoices[1]?.score ?? 0;
                const thirdDarkness = rankedChoices[2]?.score ?? 0;
                const minDarkness = rankedChoices[rankedChoices.length - 1]?.score ?? 0;

                // When at least one option in the row is blank (giving a local blank floor),
                // require candidates to also separate from minDarkness by minDelta so shadows
                // or printed-glyph noise never turn blank rows or single answers into MULTIPLE.
                const effectiveCandidates = candidateChoices.length > 0 && candidateChoices.length < numChoices && numChoices >= 4
                    ? candidateChoices.filter(choice => (fillScores[choice] - minDarkness) >= minDelta)
                    : candidateChoices;

                // Detect two bubbles both clearly shaded above the remaining blank bubbles
                // (even when one or both are lightly shaded below fillThreshold), while
                // ignoring printed B/D glyph ink differences on empty rows.
                const dualFloor = isBlurryCamera ? Math.max(ambLow + 0.03, 0.14) : Math.max(ambLow + 0.04, 0.15);
                const hasDualMarks = numChoices >= 4
                    && runnerUpDarkness >= dualFloor
                    && (runnerUpDarkness - thirdDarkness) >= 0.065
                    && (runnerUpDarkness - minDarkness) >= 0.09;

                let detectionStatus = 'BLANK';
                let detectedOptions = [];
                let confidence = 0.99;

                if (effectiveCandidates.length === 1) {
                    const margin = maxDarkness - runnerUpDarkness;
                    if (margin >= minDelta) {
                        detectionStatus = 'SELECTED';
                        detectedOptions = effectiveCandidates;
                        // Confidence follows separation from other options, not pencil darkness.
                        confidence = Number((1 - minDelta / (2 * margin)).toFixed(3));
                        selectedCount++;
                    } else if (hasDualMarks) {
                        detectionStatus = 'MULTIPLE';
                        detectedOptions = choices.filter(ch => ch === maxChoice || ch === runnerUpChoice);
                        confidence = 0.35;
                        multipleCount++;
                    } else {
                        // Margin between winner and runner-up is too small
                        detectionStatus = 'AMBIGUOUS';
                        detectedOptions = effectiveCandidates;
                        confidence = 0.55;
                        ambiguousCount++;
                    }
                } else if (effectiveCandidates.length > 1) {
                    detectionStatus = 'MULTIPLE';
                    detectedOptions = effectiveCandidates;
                    confidence = 0.35;
                    multipleCount++;
                } else {
                    // No candidate >= fillThreshold: require both minimum darkness and separation
                    // from blank bubbles so printed letters (B/D) on blank rows stay BLANK.
                    const margin = maxDarkness - runnerUpDarkness;
                    if (hasDualMarks && margin < minDelta) {
                        detectionStatus = 'MULTIPLE';
                        detectedOptions = choices.filter(ch => ch === maxChoice || ch === runnerUpChoice);
                        confidence = 0.35;
                        multipleCount++;
                    } else if (maxDarkness >= ambLow && margin >= ambMinDelta) {
                        detectionStatus = 'AMBIGUOUS';
                        detectedOptions = [maxChoice];
                        confidence = 0.40;
                        ambiguousCount++;
                    } else {
                        detectionStatus = 'BLANK';
                        detectedOptions = [];
                        confidence = Number((1.0 - maxDarkness).toFixed(3));
                        blankCount++;
                    }
                }

                for (const value of detectedOptions) {
                    marks.push({
                        ...cells[choices.indexOf(value)][r].location,
                        field: 'answer', position: qNum, value, status: detectionStatus
                    });
                }
                detectedAnswers.push({
                    question_position: qNum,
                    detected_options: detectedOptions,
                    fill_scores: fillScores,
                    confidence,
                    detection_status: detectionStatus
                });
            }
        }

        const overallQuality = {
            sharpness_score: sharpnessScore,
            is_usable: sharpnessScore >= 15.0 && markersDetected === 4,
            markers_detected: markersDetected,
            working_resolution: `${W}x${H}`,
            original_format: meta.format
        };

        const recognitionPayload = {
            form_template_code: template.code,
            marks,
            observed_student_code: observedStudentCode,
            observed_variant_code: observedVariantCode,
            observed_page_no: effectivePageNo,
            quality: overallQuality,
            summary: {
                total_questions: detectedAnswers.length,
                selected_count: selectedCount,
                blank_count: blankCount,
                multiple_count: multipleCount,
                ambiguous_count: ambiguousCount
            },
            detected_answers: detectedAnswers
        };

        return {
            sharpness_score: sharpnessScore,
            observed_student_code: observedStudentCode,
            observed_variant_code: observedVariantCode,
            observed_page_no: effectivePageNo,
            recognition_payload: recognitionPayload,
            quality: overallQuality
        };
    }
}

module.exports = new OmrEngineService();
