import { createSheetDetector, type SheetInspection } from './sheetDetection';

type WorkerRequest =
  | { type: 'inspect'; buffer: ArrayBuffer; now: number }
  | { type: 'lock' };

const detector = createSheetDetector();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'lock') {
    detector.lock();
    return;
  }
  const result: SheetInspection = detector.inspectDetailed(
    new Uint8ClampedArray(msg.buffer),
    msg.now
  );
  self.postMessage(result);
};
