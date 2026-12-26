import { createSheetDetector, type SheetState } from './sheetDetection';

type WorkerRequest =
  | { type: 'inspect'; buffer: ArrayBuffer; now: number }
  | { type: 'lock' };

type WorkerResponse = {
  state: SheetState;
};

const detector = createSheetDetector();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'lock') {
    detector.lock();
    return;
  }
  const state = detector.inspect(new Uint8ClampedArray(msg.buffer), msg.now);
  const response: WorkerResponse = { state };
  self.postMessage(response);
};
