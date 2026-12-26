// Locate a solid dark square surrounded by lighter paper. Compare all four
// sides so the page edge and large shadows cannot stand in for a corner.
function findMarkers(pixels, width, height, markers) {
    const stride = width + 1;
    const sums = new Uint32Array(stride * (height + 1));
    for (let y = 0; y < height; y++) {
        let line = 0;
        for (let x = 0; x < width; x++) {
            line += pixels[y * width + x];
            const i = y * stride + x + 1;
            sums[i + stride] = sums[i] + line;
        }
    }
    function mean(x, y, w, h) {
        const i = y * stride + x;
        const j = i + h * stride;
        return (sums[j + w] - sums[j] - sums[i + w] + sums[i]) / (w * h);
    }

    const result = {};
    for (const [name, box] of Object.entries(markers)) {
        const left = box.x < 0.5;
        const top = box.y < 0.5;
        let best = 0.30;
        for (let size = 22; size <= 48; size += 2) {
            const pad = Math.round(size / 4);
            const startX = left ? pad : Math.floor(width * 0.75);
            const endX = left ? width * 0.25 : width - size - pad;
            const startY = top ? pad : Math.floor(height * 0.8);
            const endY = top ? height * 0.2 : height - size - pad;
            for (let y = startY; y <= endY; y += 2) {
                for (let x = startX; x <= endX; x += 2) {
                    const inside = mean(x, y, size, size);
                    if (inside > 170) continue;
                    const surround = Math.min(
                        mean(x - pad, y, pad, size), mean(x + size, y, pad, size),
                        mean(x, y - pad, size, pad), mean(x, y + size, size, pad)
                    );
                    const contrast = (surround - inside) / Math.max(80, surround);
                    if (contrast > best) {
                        best = contrast;
                        result[name] = { x: x + size / 2, y: y + size / 2 };
                    }
                }
            }
        }
    }
    return result;
}

// Map normalized print coordinates to the photographed quadrilateral.
// The four anchors are the marker centers, not the corners of the image.
function createProjection(points, markers) {
    const { top_left: a, top_right: b, bottom_left: c, bottom_right: d } = points;
    if (!a || !b || !c || !d) return null;
    const dx = b.x - d.x, dy = b.y - d.y;
    const ex = c.x - d.x, ey = c.y - d.y;
    const u = a.x - b.x - c.x + d.x, v = a.y - b.y - c.y + d.y;
    const det = dx * ey - dy * ex;
    const g = (u * ey - v * ex) / det;
    const h = (v * dx - u * dy) / det;
    const left = markers.top_left.x + markers.top_left.width / 2;
    const top = markers.top_left.y + markers.top_left.height / 2;
    return (x, y) => {
        const s = (x - left) / (markers.top_right.x - markers.top_left.x);
        const t = (y - top) / (markers.bottom_left.y - markers.top_left.y);
        const scale = 1 + g * s + h * t;
        return {
            x: (a.x * (1 - s - t) + b.x * s * (1 + g) + c.x * t * (1 + h)) / scale,
            y: (a.y * (1 - s - t) + b.y * s * (1 + g) + c.y * t * (1 + h)) / scale
        };
    };
}

// A folded sheet can bend by more than one row. Track the printed rings
// from the bottom up, trying adjacent starting rows to avoid a digit shift.
function locateColumn(pixels, width, centers, radius, minRingScore = 0.14) {
    const offsets = [];
    for (let i = 0; i < 24; i++) {
        const theta = i * Math.PI / 12;
        const offset = r => Math.round(r * Math.cos(theta)) + width * Math.round(r * Math.sin(theta));
        offsets.push([offset(radius), offset(radius * 1.32)]);
    }

    function seek(cx, cy, rx, ry) {
        let best = { x: cx, y: cy, score: 0 };
        for (let y = Math.round(cy - ry); y <= Math.round(cy + ry); y++) {
            for (let x = Math.round(cx - rx); x <= Math.round(cx + rx); x++) {
                const index = y * width + x;
                let ring = 0, paper = 0;
                for (const [inner, outer] of offsets) {
                    ring += pixels[index + inner];
                    paper += pixels[index + outer];
                }
                const score = (paper - ring) / Math.max(paper, offsets.length * 60);
                if (score > best.score) best = { x, y, score };
            }
        }
        return best;
    }

    let bestScore = 0;
    let best = centers;
    const last = centers.at(-1);
    for (let shift = -3; shift <= 3; shift++) {
        const anchor = seek(last.x, last.y + shift * radius, radius * 1.6, radius * 0.55);
        if (anchor.score < minRingScore) continue;
        const trial = [];
        let score = 0;
        let dx = anchor.x - last.x;
        let dy = anchor.y - last.y;
        for (let i = centers.length - 1; i >= 0; i--) {
            const point = centers[i];
            const found = seek(point.x + dx, point.y + dy, radius * 0.4, radius * 0.4);
            if (found.score >= minRingScore) {
                dx = found.x - point.x;
                dy = found.y - point.y;
                score += found.score;
            }
            trial[i] = { x: point.x + dx, y: point.y + dy };
        }
        if (score > bestScore && score > centers.length * (minRingScore + 0.01)) {
            bestScore = score;
            best = trial;
        }
    }
    return best;
}

module.exports = { findMarkers, createProjection, locateColumn };
