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
        for (let size = 18; size <= 50; size += 2) {
            const pad = Math.round(size / 4);
            const startX = left ? pad : Math.floor(width * 0.73);
            const endX = left ? width * 0.27 : width - size - pad;
            const startY = top ? pad : Math.floor(height * 0.78);
            const endY = top ? height * 0.22 : height - size - pad;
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

// Align an entire 2D bubble grid (columns x rows) jointly so faint/washed-out
// columns follow their neighbors and no column can jump by ±1 full row.
function locateGrid(pixels, width, height, gridCenters, radius, minRingScore = 0.06) {
    if (!gridCenters.length || !gridCenters[0].length) return gridCenters;
    const numCols = gridCenters.length;
    const numRows = gridCenters[0].length;

    const fullOffsets = [];
    const coarseOffsets = [];
    for (let i = 0; i < 24; i++) {
        const theta = i * Math.PI / 12;
        const entry = [
            Math.round(radius * Math.cos(theta)),
            Math.round(radius * Math.sin(theta)),
            Math.round(radius * 1.32 * Math.cos(theta)),
            Math.round(radius * 1.32 * Math.sin(theta)),
        ];
        fullOffsets.push(entry);
        if (i % 2 === 0) coarseOffsets.push(entry);
    }

    const margin = Math.ceil(radius * 1.4) + 2;
    function ringScore(cx, cy, offsets) {
        const x = Math.round(cx);
        const y = Math.round(cy);
        if (x < margin || x >= width - margin || y < margin || y >= height - margin) return 0;
        let ring = 0;
        let paper = 0;
        for (const [ix, iy, ox, oy] of offsets) {
            ring += pixels[(y + iy) * width + (x + ix)];
            paper += pixels[(y + oy) * width + (x + ox)];
        }
        return (paper - ring) / Math.max(paper, offsets.length * 60);
    }

    const rowPitch = numRows > 1
        ? Math.abs(gridCenters[0][numRows - 1].y - gridCenters[0][0].y) / (numRows - 1)
        : radius * 3;
    const maxDy = numRows >= 15
        ? Math.round(rowPitch * 0.72)
        : Math.min(Math.round(rowPitch * 1.5), 36);
    const maxDx = Math.round(radius * 1.8);

    // Step 1: Coarse 2D translation lock over all rows with top+bottom endpoint ring lock.
    let bestGlobal = { score: -1, rawAvg: 0, dx: 0, dy: 0 };
    for (let dy = -maxDy; dy <= maxDy; dy += 2) {
        for (let dx = -maxDx; dx <= maxDx; dx += 2) {
            let sum = 0;
            let firstRow = 0;
            let lastRow = 0;
            for (let r = 0; r < numRows; r++) {
                let rowSum = 0;
                for (let c = 0; c < numCols; c++) {
                    const pt = gridCenters[c][r];
                    const s = ringScore(pt.x + dx, pt.y + dy, coarseOffsets);
                    if (s > 0) rowSum += s;
                }
                const rowAvg = rowSum / numCols;
                sum += rowAvg;
                if (r === 0) firstRow = rowAvg;
                if (r === numRows - 1) lastRow = rowAvg;
            }
            const avg = sum / numRows;
            const endpointScore = Math.min(firstRow, lastRow);
            const total = avg + 0.5 * endpointScore - Math.abs(dy) * 0.0008;
            if (total > bestGlobal.score) {
                bestGlobal = { score: total, rawAvg: avg, dx, dy };
            }
        }
    }

    if (bestGlobal.rawAvg < minRingScore * 0.5) {
        return gridCenters;
    }

    // Step 2: Smooth row-by-row joint tracking from middle row outward to follow vertical bow.
    const rowDx = new Float64Array(numRows);
    const rowDy = new Float64Array(numRows);
    const midRow = Math.floor(numRows / 2);

    function refineRow(r, initDx, initDy, searchR) {
        let best = { score: -1, dx: initDx, dy: initDy };
        for (let dy = initDy - searchR; dy <= initDy + searchR; dy++) {
            for (let dx = initDx - searchR; dx <= initDx + searchR; dx++) {
                let s = 0;
                for (let c = 0; c < numCols; c++) {
                    const pt = gridCenters[c][r];
                    const rs = ringScore(pt.x + dx, pt.y + dy, fullOffsets);
                    if (rs > 0) s += rs;
                }
                if (s > best.score) best = { score: s, dx, dy };
            }
        }
        return (best.score / numCols >= minRingScore * 0.55) ? best : { dx: initDx, dy: initDy };
    }

    const mid = refineRow(midRow, bestGlobal.dx, bestGlobal.dy, 3);
    rowDx[midRow] = mid.dx;
    rowDy[midRow] = mid.dy;
    for (let r = midRow - 1; r >= 0; r--) {
        const res = refineRow(r, rowDx[r + 1], rowDy[r + 1], 3);
        rowDx[r] = res.dx;
        rowDy[r] = res.dy;
    }
    for (let r = midRow + 1; r < numRows; r++) {
        const res = refineRow(r, rowDx[r - 1], rowDy[r - 1], 3);
        rowDx[r] = res.dx;
        rowDy[r] = res.dy;
    }

    // Step 3: Smooth column-by-column offset tracking from the middle column outward.
    // Adjacent columns can curve smoothly across a bent spine without any column jumping a full row.
    const stepColDy = numRows <= 12
        ? Math.min(4, Math.max(3, Math.floor(rowPitch * 0.18)))
        : Math.min(7, Math.max(4, Math.floor(rowPitch * 0.28)));
    const maxColDx = Math.min(5, Math.max(2, Math.round(radius * 0.45)));
    const colBaseDx = new Float64Array(numCols);
    const colBaseDy = new Float64Array(numCols);

    function refineCol(c, initDx, initDy) {
        let bestCol = { score: -1, dx: initDx, dy: initDy };
        for (let cdy = initDy - stepColDy; cdy <= initDy + stepColDy; cdy++) {
            for (let cdx = initDx - maxColDx; cdx <= initDx + maxColDx; cdx++) {
                let s = 0;
                for (let r = 0; r < numRows; r++) {
                    const pt = gridCenters[c][r];
                    const rs = ringScore(pt.x + rowDx[r] + cdx, pt.y + rowDy[r] + cdy, coarseOffsets);
                    if (rs > 0) s += rs;
                }
                const penalized = s / numRows - (Math.abs(cdx - initDx) + Math.abs(cdy - initDy)) * 0.0004;
                if (penalized > bestCol.score) bestCol = { score: penalized, dx: cdx, dy: cdy };
            }
        }
        return bestCol;
    }

    const midCol = Math.floor(numCols / 2);
    const midColRes = refineCol(midCol, 0, 0);
    colBaseDx[midCol] = midColRes.dx;
    colBaseDy[midCol] = midColRes.dy;
    for (let c = midCol - 1; c >= 0; c--) {
        const res = refineCol(c, colBaseDx[c + 1], colBaseDy[c + 1]);
        colBaseDx[c] = res.dx;
        colBaseDy[c] = res.dy;
    }
    for (let c = midCol + 1; c < numCols; c++) {
        const res = refineCol(c, colBaseDx[c - 1], colBaseDy[c - 1]);
        colBaseDx[c] = res.dx;
        colBaseDy[c] = res.dy;
    }

    // Step 4: Smooth per-cell outward tracking from midRow so 2D paper bow/curl
    // (where column offset varies from top to bottom) stays centered within <1px
    // without any individual cell ever jumping toward an adjacent row.
    const cellStepR = 2;
    const maxDriftX = Math.min(4, Math.max(2, Math.round(radius * 0.35)));
    const maxDriftY = Math.min(8, Math.max(3, Math.round(rowPitch * 0.25)));
    const result = [];
    for (let c = 0; c < numCols; c++) {
        const baseDx = colBaseDx[c];
        const baseDy = colBaseDy[c];
        const colPts = new Array(numRows);
        const snapCell = (r, initOffX, initOffY) => {
            const pt = gridCenters[c][r];
            const bx = pt.x + rowDx[r] + baseDx;
            const by = pt.y + rowDy[r] + baseDy;
            let bestScore = ringScore(bx + initOffX, by + initOffY, fullOffsets) - (Math.abs(initOffX) + Math.abs(initOffY)) * 0.0015;
            let bestOffX = initOffX;
            let bestOffY = initOffY;
            let rawBest = ringScore(bx + initOffX, by + initOffY, fullOffsets);
            for (let sdy = -cellStepR; sdy <= cellStepR; sdy++) {
                const oy = initOffY + sdy;
                if (Math.abs(oy) > maxDriftY) continue;
                for (let sdx = -cellStepR; sdx <= cellStepR; sdx++) {
                    const ox = initOffX + sdx;
                    if (Math.abs(ox) > maxDriftX) continue;
                    const rs = ringScore(bx + ox, by + oy, fullOffsets);
                    const s = rs - (Math.abs(ox) + Math.abs(oy)) * 0.0015;
                    if (s > bestScore) {
                        bestScore = s;
                        rawBest = rs;
                        bestOffX = ox;
                        bestOffY = oy;
                    }
                }
            }
            if (rawBest < minRingScore * 0.6) {
                colPts[r] = { x: bx + initOffX, y: by + initOffY };
                return [initOffX, initOffY];
            }
            colPts[r] = { x: bx + bestOffX, y: by + bestOffY };
            return [bestOffX, bestOffY];
        };

        const [midOffX, midOffY] = snapCell(midRow, 0, 0);
        let upX = midOffX, upY = midOffY;
        for (let r = midRow - 1; r >= 0; r--) {
            [upX, upY] = snapCell(r, upX, upY);
        }
        let dnX = midOffX, dnY = midOffY;
        for (let r = midRow + 1; r < numRows; r++) {
            [dnX, dnY] = snapCell(r, dnX, dnY);
        }
        result.push(colPts);
    }
    return result;
}

module.exports = { findMarkers, createProjection, locateColumn, locateGrid };
