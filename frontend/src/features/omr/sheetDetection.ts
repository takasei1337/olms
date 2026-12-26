// A quarter of the OMR engine's 1200 × 1696 working image.
export const FRAME_WIDTH = 300;
export const FRAME_HEIGHT = 424;

type Point = { x: number; y: number };
type Sample = { corners: Point[]; pixels: Uint8ClampedArray };

// The preview uses object-cover. Analyse and save exactly the same centre crop.
export function drawSheet(ctx: CanvasRenderingContext2D, video: HTMLVideoElement) {
  const scale = Math.min(video.videoWidth / FRAME_WIDTH, video.videoHeight / FRAME_HEIGHT);
  const width = FRAME_WIDTH * scale;
  const height = FRAME_HEIGHT * scale;
  ctx.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2,
    width, height, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

// A printed OLMS marker is a solid square about 10 px wide at preview scale.
// Compare its interior with the paper on all four sides, so a desk edge or
// a dark background cannot match. Only search the engine's four corner zones.
function findCorner(data: Uint8ClampedArray, left: boolean, top: boolean): Point | null {
  const intensity = (x: number, y: number) => data[(y * FRAME_WIDTH + x) * 4 + 1];
  let best = 0.5;
  let point = null;
  for (let j = 9; j < 78; j++) {
    const y = top ? j : FRAME_HEIGHT - 1 - j;
    for (let i = 9; i < 65; i++) {
      const x = left ? i : FRAME_WIDTH - 1 - i;
      if (intensity(x, y) > 130) continue;
      for (const radius of [3, 4]) {
        let inner = 0;
        let paper = 255;
        for (let k = -radius; k <= radius; k += radius) {
          inner += intensity(x + k, y - radius) + intensity(x + k, y) + intensity(x + k, y + radius);
          const d = radius + 3;
          paper = Math.min(paper, intensity(x - d, y + k), intensity(x + d, y + k),
            intensity(x + k, y - d), intensity(x + k, y + d));
        }
        const contrast = (paper - inner / 9) / Math.max(100, paper);
        if (paper >= 100 && contrast > best) {
          best = contrast;
          point = { x, y };
        }
      }
    }
  }
  return point;
}

function sample(pixels: Uint8ClampedArray): Sample | null {
  const a = findCorner(pixels, true, true);
  const b = findCorner(pixels, false, true);
  const c = findCorner(pixels, true, false);
  const d = findCorner(pixels, false, false);
  if (!a || !b || !c || !d) return null;
  const width = (b.x - a.x + d.x - c.x) / 2;
  const height = (c.y - a.y + d.y - b.y) / 2;
  if (width < 196 || height < 285 || Math.abs(width / height - 0.686) > 0.09 ||
      Math.max(Math.abs(a.y - b.y), Math.abs(c.y - d.y), Math.abs(a.x - c.x), Math.abs(b.x - d.x)) > 30) {
    return null;
  }
  return { corners: [a, b, c, d], pixels };
}

function aligned(a: Sample, b: Sample, tolerance: number) {
  return a.corners.every(({ x, y }, i) =>
    Math.abs(x - b.corners[i].x) <= tolerance && Math.abs(y - b.corners[i].y) <= tolerance);
}

function isMoving(previous: Sample, current: Sample) {
  if (!aligned(previous, current, 3)) return true;
  let changes = 0;
  for (let i = 1; i < current.pixels.length; i += 4 * 13) {
    if (Math.abs(current.pixels[i] - previous.pixels[i]) > 45) changes++;
  }
  return changes > FRAME_WIDTH * FRAME_HEIGHT / 13 * 0.045;
}

// With a stack under a fixed phone, a fast page turn can leave all four
// markers in place. Look for both added AND removed ink in several bands.
// Ignore thin outlines and small shifts. This does not grade the answers.
function changedPage(a: Sample, b: Sample) {
  if (!aligned(a, b, 1)) return false;
  const ink = (data: Uint8ClampedArray, index: number) => {
    let total = 0;
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) total += data[index + (y * FRAME_WIDTH + x) * 4];
    }
    return total / 9;
  };
  let bands = 0;
  for (let row = 150; row < 370; row += 44) {
    let added = 0;
    let removed = 0;
    for (let y = row; y < row + 44; y++) {
      for (let x = 45; x < 274; x++) {
        const index = (y * FRAME_WIDTH + x) * 4 + 1;
        if (Math.abs(a.pixels[index] - b.pixels[index]) < 140) continue;
        const diff = ink(a.pixels, index) - ink(b.pixels, index);
        if (diff > 165) added++;
        if (diff < -165) removed++;
      }
    }
    if (added >= 6 && removed >= 6) bands++;
  }
  return bands >= 3;
}

export type SheetState = 'align' | 'hold' | 'capture' | 'replace';

export function createSheetDetector() {
  let previous: Sample | null = null;
  let captured: Sample | null = null;
  let steadySince = 0;
  let lastSeen = 0;
  let locked = false;
  let missing = 0;

  return {
    lock(frame: Sample | null = null) {
      captured = frame;
      locked = true;
      previous = null;
      missing = 0;
    },
    inspect(pixels: Uint8ClampedArray, now: number): SheetState {
      const current = sample(pixels);
      if (!current) {
        previous = null;
        // A single missed frame during autofocus should not re-arm the shutter.
        if (++missing >= 2) locked = false;
        return locked ? 'replace' : 'align';
      }
      missing = 0;
      if (locked && (!captured || !changedPage(captured, current))) {
        previous = null;
        return 'replace';
      }
      if (!previous || now - lastSeen > 300 || isMoving(previous, current)) {
        steadySince = now;
        previous = current;
      }
      lastSeen = now;
      if (now - steadySince < 450) return 'hold';
      this.lock(current);
      return 'capture';
    },
  };
}
