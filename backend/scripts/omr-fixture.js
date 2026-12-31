const { STANDARD_40_TEMPLATE } = require('../src/constants/omr-templates');

// Use the printable geometry for QA scans, including the empty rings.
function createSheetSvg(studentCode, variantCode, answers = {}, options = {}) {
    const { withGlyphs = false } = options;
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
    function bubble(x, y, radius, filled, label) {
        const cx = x * W;
        const cy = y * H;
        parts.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" stroke="#222" stroke-width="0.7" fill="${filled ? 'black' : 'none'}"/>`);
        if (withGlyphs && !filled && label != null) {
            parts.push(`<text x="${cx}" y="${cy + radius * 0.44}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${radius * 1.3}" fill="#222" text-anchor="middle">${label}</text>`);
        }
    }
    for (const [grid, code] of [[roi.student_code, studentCode], [roi.variant_code, variantCode]]) {
        const digits = code != null && code !== '' ? String(code).padStart(grid.digits, '0') : '';
        for (let c = 0; c < grid.digits; c++) {
            for (let r = 0; r < grid.rows; r++) {
                bubble(grid.x + (c + 0.5) * grid.width / grid.digits, grid.y + (r + 0.5) * grid.height / grid.rows,
                    bubble_dimensions.digit_radius_pt, digits[c] === String(r), String(r));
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
                    bubble_dimensions.radius_pt, labels.includes(label), label);
            });
        }
    }
    return parts.join('\n') + '</svg>';
}

module.exports = { createSheetSvg };
