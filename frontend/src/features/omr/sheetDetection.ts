// A quarter of the OMR engine's 1200 × 1696 working image.
export const FRAME_WIDTH = 300;
export const FRAME_HEIGHT = 424;

export type CornerPoint = { x: number; y: number };
type Point = CornerPoint;
type Sample = { corners: Point[]; pixels: Uint8ClampedArray };

export const CORNER_SEARCH_BOUNDS = {
  margin: 7,
  width: 67,
  height: 77,
} as const;

// The preview uses object-cover. Analyse and save exactly the same centre crop.
export function drawSheet(ctx: CanvasRenderingContext2D, video: HTMLVideoElement) {
  const scale = Math.min(video.videoWidth / FRAME_WIDTH, video.videoHeight / FRAME_HEIGHT);
  const width = FRAME_WIDTH * scale;
  const height = FRAME_HEIGHT * scale;
  ctx.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2,
    width, height, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

// A printed OLMS marker is a solid square about 7-10 px wide at preview scale.
// Compare its interior with the paper on all four sides, so a desk edge or
// a dark background cannot match. Only search the engine's four corner zones.
function findCorner(data: Uint8ClampedArray, left: boolean, top: boolean): Point | null {
  const intensity = (x: number, y: number) => data[(y * FRAME_WIDTH + x) * 4 + 1];
  let best = 0.38;
  let point = null;
  for (let j = 7; j < 84; j++) {
    const y = top ? j : FRAME_HEIGHT - 1 - j;
    for (let i = 7; i < 74; i++) {
      const x = left ? i : FRAME_WIDTH - 1 - i;
      if (intensity(x, y) > 155) continue;
      for (const radius of [3, 4]) {
        let inner = 0;
        let paper = 255;
        for (let k = -radius; k <= radius; k += radius) {
          inner += intensity(x + k, y - radius) + intensity(x + k, y) + intensity(x + k, y + radius);
          const d = radius + 3;
          paper = Math.min(paper, intensity(x - d, y + k), intensity(x + d, y + k),
            intensity(x + k, y - d), intensity(x + k, y + d));
        }
        const contrast = (paper - inner / 9) / Math.max(85, paper);
        if (paper >= 85 && contrast > best) {
          best = contrast;
          point = { x, y };
        }
      }
    }
  }
  return point;
}

function detectCorners(pixels: Uint8ClampedArray): [Point | null, Point | null, Point | null, Point | null] {
  return [
    findCorner(pixels, true, true),
    findCorner(pixels, false, true),
    findCorner(pixels, true, false),
    findCorner(pixels, false, false),
  ];
}

function buildSample(
  pixels: Uint8ClampedArray,
  detected: [Point | null, Point | null, Point | null, Point | null]
): Sample | null {
  const [a, b, c, d] = detected;
  if (!a || !b || !c || !d) return null;
  const width = (b.x - a.x + d.x - c.x) / 2;
  const height = (c.y - a.y + d.y - b.y) / 2;
  if (width < 120 || height < 180) return null;
  return { corners: [a, b, c, d], pixels };
}

function aligned(a: Sample, b: Sample, tolerance: number) {
  return a.corners.every(({ x, y }, i) =>
    Math.abs(x - b.corners[i].x) <= tolerance && Math.abs(y - b.corners[i].y) <= tolerance);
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
export type DetectedCorners = [
  CornerPoint | null,
  CornerPoint | null,
  CornerPoint | null,
  CornerPoint | null,
];
export type SheetInspection = {
  state: SheetState;
  corners: DetectedCorners;
};

// Hold time before auto-capture so camera autofocus and hand steadiness can settle.
export const HOLD_DURATION_MS = 900;
const STEADY_TOLERANCE_PX = 4;

export function createSheetDetector() {
  let captured: Sample | null = null;
  let holdAnchor: Sample | null = null;
  let holdSince: number | null = null;
  let locked = false;
  let missing = 0;

  function inspectDetailed(pixels: Uint8ClampedArray, now: number): SheetInspection {
    const corners = detectCorners(pixels);
    const current = buildSample(pixels, corners);
    if (!current) {
      // A single missed frame during autofocus should not reset hold or re-arm the shutter.
      if (++missing >= 2) {
        locked = false;
        holdAnchor = null;
        holdSince = null;
      }
      const state: SheetState = locked ? 'replace' : holdSince !== null ? 'hold' : 'align';
      return { state, corners };
    }
    missing = 0;
    if (locked) {
      if (!captured || !changedPage(captured, current)) {
        return { state: 'replace', corners };
      }
      // New page detected under fixed camera: unlock and give autofocus time to settle.
      locked = false;
      captured = null;
    }
    if (!holdAnchor || holdSince === null || !aligned(holdAnchor, current, STEADY_TOLERANCE_PX)) {
      holdAnchor = current;
      holdSince = now;
      return { state: 'hold', corners };
    }
    if (now - holdSince < HOLD_DURATION_MS) {
      return { state: 'hold', corners };
    }
    thisLock(current);
    return { state: 'capture', corners };
  }

  function thisLock(frame: Sample | null = null) {
    captured = frame;
    holdAnchor = null;
    holdSince = null;
    locked = true;
    missing = 0;
  }

  return {
    lock: thisLock,
    inspectDetailed,
    inspect(pixels: Uint8ClampedArray, now: number): SheetState {
      return inspectDetailed(pixels, now).state;
    },
  };
}
