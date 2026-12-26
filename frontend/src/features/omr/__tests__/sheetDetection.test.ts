import { describe, expect, it } from 'vitest';
import { createSheetDetector, FRAME_HEIGHT, FRAME_WIDTH, HOLD_DURATION_MS } from '../sheetDetection';

function frame(markers = 4, dx = 0, choice = 0) {
  const pixels = new Uint8ClampedArray(FRAME_WIDTH * FRAME_HEIGHT * 4).fill(235);
  function square(x: number, y: number, size: number) {
    for (let row = y; row < y + size; row++) {
      const offset = (row * FRAME_WIDTH + x + dx) * 4;
      pixels.fill(25, offset, offset + size * 4);
    }
  }
  const corners = [[14, 15], [277, 15], [14, 399], [277, 399]];
  for (const [x, y] of corners.slice(0, markers)) square(x, y, 10);
  for (let y = 155; y < 370; y += 13) square(60 + choice * 22, y, 6);
  return pixels;
}

describe('OMR automatic shutter', () => {
  it('holds for autofocus before capturing and avoids double-capturing', () => {
    const reader = createSheetDetector();
    const positions = [0, 1, 2, 1, 0, 2, 3, 1];
    const states = Array.from({ length: 20 }, (_, i) => {
      const dx = positions[i % positions.length];
      const pixels = frame(4, dx);
      return reader.inspect(pixels, i * 100);
    });
    expect(states[0]).toBe('hold');
    expect(states.slice(0, 9).every(state => state === 'hold')).toBe(true);
    expect(states[9]).toBe('capture');
    expect(states.filter(state => state === 'capture')).toHaveLength(1);
    expect(states.slice(10).every(state => state === 'replace')).toBe(true);
  });

  it('detects tilted, zoomed-out, lower-contrast sheets after holding steady', () => {
    const pixels = new Uint8ClampedArray(FRAME_WIDTH * FRAME_HEIGHT * 4).fill(185);
    const drawSquare = (cx: number, cy: number, size: number) => {
      const half = Math.floor(size / 2);
      for (let y = cy - half; y < cy - half + size; y++) {
        const offset = (y * FRAME_WIDTH + (cx - half)) * 4;
        pixels.fill(65, offset, offset + size * 4);
      }
    };
    drawSquare(56, 68, 9);
    drawSquare(248, 44, 9);
    drawSquare(36, 376, 9);
    drawSquare(228, 352, 9);
    const reader = createSheetDetector();
    expect(reader.inspect(pixels, 0)).toBe('hold');
    expect(reader.inspect(pixels, HOLD_DURATION_MS - 100)).toBe('hold');
    expect(reader.inspect(pixels, HOLD_DURATION_MS)).toBe('capture');
  });

  it('resets focus timer when the sheet shifts significantly', () => {
    const reader = createSheetDetector();
    expect(reader.inspect(frame(4, 0), 0)).toBe('hold');
    expect(reader.inspect(frame(4, 0), 600)).toBe('hold');
    // Shift by 8px (> STEADY_TOLERANCE_PX) resets hold timer
    expect(reader.inspect(frame(4, 8), 700)).toBe('hold');
    expect(reader.inspect(frame(4, 8), 700 + HOLD_DURATION_MS - 100)).toBe('hold');
    expect(reader.inspect(frame(4, 8), 700 + HOLD_DURATION_MS)).toBe('capture');
  });

  it('does not fire on a solid background or when fewer than four markers are visible', () => {
    const reader = createSheetDetector();
    const empty = reader.inspectDetailed(frame().fill(0), 0);
    expect(empty.state).toBe('align');
    expect(empty.corners).toEqual([null, null, null, null]);

    const partial = reader.inspectDetailed(frame(3), 100);
    expect(partial.state).toBe('align');
    expect(partial.corners.slice(0, 3).every(Boolean)).toBe(true);
    expect(partial.corners[3]).toBeNull();
  });

  it('takes one picture per sheet and waits for replacement', () => {
    const reader = createSheetDetector();
    const sheet = frame();
    expect(reader.inspect(sheet, 0)).toBe('hold');
    expect(reader.inspect(sheet, HOLD_DURATION_MS)).toBe('capture');
    expect(reader.inspect(sheet, HOLD_DURATION_MS + 100)).toBe('replace');
    expect(reader.inspect(frame(2), HOLD_DURATION_MS + 200)).toBe('replace');
    expect(reader.inspect(sheet, HOLD_DURATION_MS + 300)).toBe('replace');
    reader.inspect(frame(0), HOLD_DURATION_MS + 400);
    expect(reader.inspect(frame(0), HOLD_DURATION_MS + 500)).toBe('align');
    expect(reader.inspect(sheet, HOLD_DURATION_MS + 600)).toBe('hold');
    expect(reader.inspect(sheet, HOLD_DURATION_MS * 2 + 600)).toBe('capture');
  });

  it('recognizes a quick change of answers with the four corners still aligned after holding', () => {
    const reader = createSheetDetector();
    const first = frame();
    const next = frame(4, 0, 2);
    expect(reader.inspect(first, 0)).toBe('hold');
    expect(reader.inspect(first, HOLD_DURATION_MS)).toBe('capture');
    expect(reader.inspect(frame(4, 1), HOLD_DURATION_MS + 100)).toBe('replace');
    expect(reader.inspect(next, HOLD_DURATION_MS + 200)).toBe('hold');
    expect(reader.inspect(next, HOLD_DURATION_MS * 2 + 200)).toBe('capture');
    expect(reader.inspect(next, HOLD_DURATION_MS * 2 + 300)).toBe('replace');
  });
});
