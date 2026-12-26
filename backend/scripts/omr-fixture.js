const { STANDARD_40_TEMPLATE } = require('../src/constants/omr-templates');

// Use the printable geometry for QA scans, including the empty rings.
function createSheetSvg(studentCode, variantCode, answers = {}) {
    const { page, layout_config } = STANDARD_40_TEMPLATE;
    const { roi, markers, bubble_dimensions } = layout_config;
    const W = page.width_pt, H = page.height_pt;
    const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1696" viewBox="0 0 ${W} ${H}">`,
        '<rect width="100%" height="100%" fill="white"/>'
    ];
    for (const m of Object.values(markers)) {
        parts.push(`<rect x="${m.x * W}" y="${m.y * H}" width="${m.width * W}" height="${m.height * H}"/>`);
    }
    function bubble(x, y, radius, filled) {
        parts.push(`<circle cx="${x * W}" cy="${y * H}" r="${radius}" stroke="#222" stroke-width="0.7" fill="${filled ? 'black' : 'none'}"/>`);
    }
    for (const [grid, code] of [[roi.student_code, studentCode], [roi.variant_code, variantCode]]) {
        const digits = String(code).padStart(grid.digits, '0');
        for (let c = 0; c < grid.digits; c++) {
            for (let r = 0; r < grid.rows; r++) {
                bubble(grid.x + (c + 0.5) * grid.width / grid.digits, grid.y + (r + 0.5) * grid.height / grid.rows,
                    bubble_dimensions.digit_radius_pt, digits[c] === String(r));
            }
        }
    }
    for (const grid of [roi.questions_col1, roi.questions_col2]) {
        const start = grid.x + grid.width * grid.label_ratio;
        const step = grid.width * (1 - grid.label_ratio - grid.margin_right_ratio) / grid.choices.length;
        for (let r = 0; r < grid.rows; r++) {
            const labels = answers[grid.start_q + r] || [];
            grid.choices.forEach((label, c) => {
                bubble(start + (c + 0.5) * step, grid.y + (r + 0.5) * grid.height / grid.rows,
                    bubble_dimensions.radius_pt, labels.includes(label));
            });
        }
    }
    return parts.join('\n') + '</svg>';
}

module.exports = { createSheetSvg };
