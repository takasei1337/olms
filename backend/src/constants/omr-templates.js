/**
 * Canonical OMR Form Templates for OLMS.
 *
 * Defines the standard printable bubble sheet specifications:
 * - A4 geometry (210 x 297 mm, 595.28 x 841.89 pt)
 * - Corner fiducial markers for rotation, skew & perspective correction
 * - Student Code (SBD / MSSV) 6-digit bubble grid
 * - Exam Variant Code (Mã đề) 3-digit bubble grid
 * - 40 Question bubble items (2 columns x 20 rows, choices A, B, C, D)
 * - Threshold metrics for BLANK, SELECTED, MULTIPLE, AMBIGUOUS detection
 */

// Thresholds are relative contrast against the paper surrounding each ring.
const BUBBLE_DIMENSIONS = {
    shape: 'circle',
    radius_pt: 5.5,
    digit_radius_pt: 4.8,
    fill_threshold: 0.18,
    ambiguous_low: 0.10,
    ambiguous_high: 0.18,
    ambiguous_min_delta: 0.06,
    min_delta: 0.09
};

const STANDARD_40_TEMPLATE = {
    id: '0199ac14-a9bc-7001-8000-000000000040',
    code: 'OLMS_STANDARD_40',
    version: '1.0',
    name: 'Phiếu trả lời trắc nghiệm chuẩn 40 câu (A-D)',
    num_questions: 40,
    questions_per_page: 40,
    is_active: true,
    num_choices: 4,
    choice_labels: ['A', 'B', 'C', 'D'],
    student_code_digits: 6,
    variant_code_digits: 3,
    page: {
        width_pt: 595.28,
        height_pt: 841.89,
        margin_pt: 36 // 0.5 inch margins
    },
    layout_config: {
        markers: {
            top_left: { x: 0.045, y: 0.035, width: 0.032, height: 0.024 },
            top_right: { x: 0.923, y: 0.035, width: 0.032, height: 0.024 },
            bottom_left: { x: 0.045, y: 0.941, width: 0.032, height: 0.024 },
            bottom_right: { x: 0.923, y: 0.941, width: 0.032, height: 0.024 }
        },
        roi: {
            header: {
                x: 0.08, y: 0.04, width: 0.84, height: 0.10
            },
            student_info: {
                x: 45 / 595.28, y: 98 / 841.89, width: 215 / 595.28, height: 185 / 841.89
            },
            student_code: {
                x: 275 / 595.28, y: 143 / 841.89, width: 150 / 595.28, height: 133 / 841.89,
                digits: 6,
                rows: 10,
                labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
            },
            variant_code: {
                x: 440 / 595.28, y: 143 / 841.89, width: 110 / 595.28, height: 133 / 841.89,
                digits: 3,
                rows: 10,
                labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
            },
            questions_col1: {
                start_q: 1,
                end_q: 20,
                x: 45 / 595.28,
                y: 295 / 841.89,
                width: 245 / 595.28,
                height: 500 / 841.89,
                label_ratio: 55 / 245,
                margin_right_ratio: 10 / 245,
                rows: 20,
                choices: ['A', 'B', 'C', 'D']
            },
            questions_col2: {
                start_q: 21,
                end_q: 40,
                x: 305 / 595.28,
                y: 295 / 841.89,
                width: 245 / 595.28,
                height: 500 / 841.89,
                label_ratio: 55 / 245,
                margin_right_ratio: 10 / 245,
                rows: 20,
                choices: ['A', 'B', 'C', 'D']
            }
        },
        bubble_dimensions: BUBBLE_DIMENSIONS
    },
    supported_question_types: ['SINGLE_CHOICE']
};

/**
 * Multi-page OMR Bubble Sheet template (40 questions/page, unlimited pages).
 * Pre-fills a 2-digit page_number bubble grid (01..99) on every page so
 * multi-page scans merge deterministically into a single submission.
 */
const STANDARD_MULTI_TEMPLATE = {
    id: '0199ac14-a9bc-7002-8000-000000000040',
    code: 'OLMS_STANDARD_MULTI',
    version: '1.0',
    name: 'Phiếu trả lời trắc nghiệm nhiều trang (40 câu/trang, không giới hạn)',
    num_questions: null,
    questions_per_page: 40,
    max_pages: 99,
    is_active: true,
    num_choices: 4,
    choice_labels: ['A', 'B', 'C', 'D'],
    student_code_digits: 6,
    variant_code_digits: 3,
    page_number_digits: 2,
    page: {
        width_pt: 595.28,
        height_pt: 841.89,
        margin_pt: 36
    },
    layout_config: {
        markers: STANDARD_40_TEMPLATE.layout_config.markers,
        roi: {
            header: {
                x: 0.08, y: 0.04, width: 0.84, height: 0.10
            },
            student_info: {
                x: 45 / 595.28, y: 98 / 841.89, width: 175 / 595.28, height: 185 / 841.89
            },
            student_code: {
                x: 230 / 595.28,
                y: 143 / 841.89,
                width: 140 / 595.28,
                height: 133 / 841.89,
                digits: 6,
                rows: 10,
                labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
            },
            variant_code: {
                x: 380 / 595.28,
                y: 143 / 841.89,
                width: 85 / 595.28,
                height: 133 / 841.89,
                digits: 3,
                rows: 10,
                labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
            },
            page_number: {
                x: 475 / 595.28,
                y: 143 / 841.89,
                width: 75 / 595.28,
                height: 133 / 841.89,
                digits: 2,
                rows: 10,
                labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
            },
            questions_col1: STANDARD_40_TEMPLATE.layout_config.roi.questions_col1,
            questions_col2: STANDARD_40_TEMPLATE.layout_config.roi.questions_col2
        },
        bubble_dimensions: BUBBLE_DIMENSIONS
    },
    supported_question_types: ['SINGLE_CHOICE']
};

const TEMPLATES_BY_CODE = new Map([
    [STANDARD_40_TEMPLATE.code, STANDARD_40_TEMPLATE],
    [STANDARD_MULTI_TEMPLATE.code, STANDARD_MULTI_TEMPLATE]
]);

const TEMPLATES_BY_ID = new Map([
    [STANDARD_40_TEMPLATE.id, STANDARD_40_TEMPLATE],
    [STANDARD_MULTI_TEMPLATE.id, STANDARD_MULTI_TEMPLATE]
]);

function getFormTemplate(codeOrId) {
    if (!codeOrId) return STANDARD_40_TEMPLATE;
    return TEMPLATES_BY_CODE.get(codeOrId) || TEMPLATES_BY_ID.get(codeOrId) || STANDARD_40_TEMPLATE;
}

/**
 * Validate whether all questions in an exam variant are compatible with the OMR template.
 * Reject unsupported types (ESSAY, SHORT_TEXT, MATCHING, DROPDOWN, MULTI_CHOICE > 1, etc.).
 */
function validateQuestionsForOmrTemplate(arg1, arg2) {
    let template = STANDARD_40_TEMPLATE;
    let questions = [];

    if (Array.isArray(arg1)) {
        questions = arg1;
        template = getFormTemplate(arg2);
    } else if (Array.isArray(arg2)) {
        questions = arg2;
        template = getFormTemplate(arg1);
    } else {
        template = getFormTemplate(arg1);
    }

    const errors = [];

    if (questions.length === 0) {
        errors.push('Đề thi chưa có câu hỏi nào để xuất phiếu OMR.');
        return { isValid: false, valid: false, errors };
    }

    if (template.num_questions != null && questions.length > template.num_questions) {
        errors.push(
            `Kỳ thi có ${questions.length} câu, vượt quá giới hạn ${template.num_questions} câu của mẫu phiếu ${template.code}.`
        );
    } else if (template.max_pages && template.questions_per_page) {
        const maxSupported = template.max_pages * template.questions_per_page;
        if (questions.length > maxSupported) {
            errors.push(
                `Kỳ thi có ${questions.length} câu, vượt quá giới hạn ${maxSupported} câu (${template.max_pages} trang) của mẫu phiếu ${template.code}.`
            );
        }
    }

    const supportedSet = new Set(template.supported_question_types || ['SINGLE_CHOICE']);

    questions.forEach((vq, idx) => {
        const pos = vq.position_in_variant || idx + 1;
        const qv = vq.question_versions || {};
        const snapshot = qv.options_snapshot || {};
        const kind = snapshot.kind || qv.question_type || qv.type_id || 'UNKNOWN';

        if (!supportedSet.has(kind)) {
            errors.push(
                `Câu ${pos} có dạng '${kind}' không được hỗ trợ trên phiếu OMR ${template.code}. Phiếu chỉ hỗ trợ: ${Array.from(supportedSet).join(', ')}.`
            );
        } else if (kind === 'SINGLE_CHOICE') {
            const choices = Array.isArray(snapshot.choices) ? snapshot.choices : [];
            if (choices.length > template.num_choices) {
                errors.push(
                    `Câu ${pos} có ${choices.length} phương án, vượt quá ${template.num_choices} phương án (${template.choice_labels.join(', ')}) của mẫu phiếu.`
                );
            }
        }
    });

    const isValid = errors.length === 0;
    return {
        isValid,
        valid: isValid,
        errors
    };
}

module.exports = {
    STANDARD_40_TEMPLATE,
    STANDARD_MULTI_TEMPLATE,
    getFormTemplate,
    validateQuestionsForOmrTemplate
};
