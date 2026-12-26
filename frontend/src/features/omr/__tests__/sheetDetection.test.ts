import { describe, expect, it } from 'vitest';
import { createSheetDetector, FRAME_HEIGHT, FRAME_WIDTH } from '../sheetDetection';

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
  it('does not fire on a solid background, missing markers, movement or a suspended tab', () => {
    const reader = createSheetDetector();
    expect(reader.inspect(frame().fill(0), 0)).toBe('align');
    expect(reader.inspect(frame(3), 100)).toBe('align');
    for (let i = 0; i < 10; i++) {
      expect(reader.inspect(frame(4, i % 2 ? 6 : 0), 200 + i * 100)).toBe('hold');
    }
    expect(reader.inspect(frame(4, 6), 5000)).toBe('hold');
  });

  it('takes one picture per stable sheet and waits for replacement', () => {
    const reader = createSheetDetector();
    const sheet = frame();
    const states = Array.from({ length: 12 }, (_, i) => reader.inspect(sheet, i * 100));
    expect(states.filter(state => state === 'capture')).toHaveLength(1);
    expect(reader.inspect(frame(2), 1200)).toBe('replace');
    expect(reader.inspect(sheet, 1300)).toBe('replace');
    reader.inspect(frame(0), 1400);
    expect(reader.inspect(frame(0), 1500)).toBe('align');
    for (let i = 0; i < 5; i++) expect(reader.inspect(sheet, 1600 + 100 * i)).toBe('hold');
    expect(reader.inspect(sheet, 2100)).toBe('capture');
  });

  it('recognizes a quick change of answers with the four corners still aligned', () => {
    const reader = createSheetDetector();
    const first = frame();
    const next = frame(4, 0, 2);
    for (let i = 0; i <= 5; i++) reader.inspect(first, i * 100);
    expect(reader.inspect(frame(4, 1), 600)).toBe('replace');
    for (let i = 0; i < 5; i++) expect(reader.inspect(next, 700 + i * 100)).toBe('hold');
    expect(reader.inspect(next, 1200)).toBe('capture');
    expect(reader.inspect(next, 1300)).toBe('replace');
  });
});
