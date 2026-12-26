import { Camera, CheckCircle2, ScanLine } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibleModal } from '@/components/ui/AccessibleModal';
import { Button } from '@/components/ui/button';
import { uploadOmrScansApi } from '../omr.api';
import {
  CORNER_SEARCH_BOUNDS,
  createSheetDetector,
  drawSheet,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  type DetectedCorners,
  type SheetInspection,
  type SheetState,
} from '../sheetDetection';

const EMPTY_CORNERS: DetectedCorners = [null, null, null, null];
const CORNER_ZONES = [
  { key: 'tl', x: CORNER_SEARCH_BOUNDS.margin, y: CORNER_SEARCH_BOUNDS.margin },
  {
    key: 'tr',
    x: FRAME_WIDTH - CORNER_SEARCH_BOUNDS.margin - CORNER_SEARCH_BOUNDS.width,
    y: CORNER_SEARCH_BOUNDS.margin,
  },
  {
    key: 'bl',
    x: CORNER_SEARCH_BOUNDS.margin,
    y: FRAME_HEIGHT - CORNER_SEARCH_BOUNDS.margin - CORNER_SEARCH_BOUNDS.height,
  },
  {
    key: 'br',
    x: FRAME_WIDTH - CORNER_SEARCH_BOUNDS.margin - CORNER_SEARCH_BOUNDS.width,
    y: FRAME_HEIGHT - CORNER_SEARCH_BOUNDS.margin - CORNER_SEARCH_BOUNDS.height,
  },
] as const;

const DIMMED_VIEWFINDER_PATH = [
  `M0 0H${FRAME_WIDTH}V${FRAME_HEIGHT}H0Z`,
  ...CORNER_ZONES.map(
    ({ x, y }) =>
      `M${x} ${y}h${CORNER_SEARCH_BOUNDS.width}v${CORNER_SEARCH_BOUNDS.height}h-${CORNER_SEARCH_BOUNDS.width}Z`
  ),
].join(' ');

const guidance = {
  align: 'Đặt đủ 4 ô đen vào khung',
  hold: 'Giữ yên để lấy nét…',
  capture: 'Đang chụp…',
  replace: 'Đã chụp. Nhấc phiếu ra để quét tiếp.',
};

interface CameraProps {
  examId: string;
  templateCode: string;
  onFinish: (result: { sent: number; review: number; unsent: File[]; chooseFiles?: boolean }) => void;
}

const MAX_QUEUE = 20;
const UPLOAD_CONCURRENCY = 2;

function captureSheet(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas');
  // Match backend OMR engine working size (1200x1696 = 4x preview) to cut encode & upload time ~3-4x.
  const scale = Math.min(4, video.videoWidth / FRAME_WIDTH, video.videoHeight / FRAME_HEIGHT);
  canvas.width = Math.round(FRAME_WIDTH * scale);
  canvas.height = Math.round(FRAME_HEIGHT * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  drawSheet(ctx, video);
  return new Promise<File>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob?.size) return reject(new Error('Empty photo'));
      resolve(new File([blob], `phieu-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.85);
  });
}

export function OmrCamera({ examId, templateCode, onFinish }: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [detector] = useState(createSheetDetector);
  const workerRef = useRef<Worker | null>(null);
  const workerBusy = useRef(false);
  const capturing = useRef(false);
  const [cameraError, setCameraError] = useState('');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [state, setState] = useState<SheetState>('align');
  const [corners, setCorners] = useState<DetectedCorners>(EMPTY_CORNERS);
  const supportsAuto = templateCode.startsWith('OLMS_STANDARD_');
  const [auto, setAuto] = useState(supportsAuto);
  const [queue, setQueue] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [sent, setSent] = useState(0);
  const [review, setReview] = useState(0);
  const paused = queue.length >= MAX_QUEUE || !!uploadError;
  const inFlightFiles = useRef<Map<File, AbortController>>(new Map());

  // Abort any in-flight uploads only on unmount.
  useEffect(() => {
    const active = inFlightFiles.current;
    return () => {
      for (const controller of active.values()) controller.abort();
      active.clear();
    };
  }, []);

  // Stream 2 (Upload): up to UPLOAD_CONCURRENCY parallel requests, independent of capture loop.
  useEffect(() => {
    if (uploadError) return;
    const active = inFlightFiles.current;
    for (const file of queue) {
      if (active.size >= UPLOAD_CONCURRENCY) break;
      if (active.has(file)) continue;
      const controller = new AbortController();
      active.set(file, controller);
      const timer = window.setTimeout(() => controller.abort(), 60000);
      void (async () => {
        try {
          const { data } = await uploadOmrScansApi(
            examId,
            [file],
            templateCode,
            controller.signal,
            { asyncProcess: true }
          );
          if (controller.signal.aborted) return;
          if (!data.uploaded_count) throw new Error(data.errors?.[0]?.error || 'Ảnh chưa được tải lên.');
          setSent(n => n + 1);
          if (
            data.scans?.some(
              scan => !['PROCESSED', 'SUCCESS', 'QUEUED', 'PROCESSING'].includes(scan.processing_status)
            )
          ) {
            setReview(n => n + 1);
          }
          active.delete(file);
          setQueue(files => files.filter(f => f !== file));
        } catch (error) {
          active.delete(file);
          if (controller.signal.aborted) return;
          setUploadError(
            error instanceof Error ? error.message : 'Không gửi được ảnh.'
          );
        } finally {
          window.clearTimeout(timer);
        }
      })();
    }
  }, [queue, examId, templateCode, uploadError]);

  useEffect(() => {
    if (finishing && !queue.length) onFinish({ sent, review, unsent: queue });
  }, [finishing, queue, sent, review, onFinish]);

  function handleClose() {
    if (capturing.current) return;
    if (!queue.length || uploadError) onFinish({ sent, review, unsent: queue, chooseFiles: !!cameraError });
    else setFinishing(true);
  }

  const takePhoto = useCallback(async (manual: boolean) => {
    const video = videoRef.current;
    if (capturing.current || paused || !ready || !video?.videoWidth || video.readyState < 2) return;
    capturing.current = true;
    setSaving(true);
    if (manual) {
      detector.lock();
      workerRef.current?.postMessage({ type: 'lock' });
    }
    setState('capture');
    try {
      const file = await captureSheet(video);
      navigator.vibrate?.(35);
      setQueue(files => [...files, file]);
      setState('replace');
    } catch {
      setCameraError('Không lưu được ảnh. Hãy mở lại camera.');
    } finally {
      setSaving(false);
      capturing.current = false;
    }
  }, [ready, paused, detector]);

  // Stream 1 (Detection & Capture): offload 4-corner detection to Web Worker when available.
  useEffect(() => {
    if (!ready || paused || !auto || finishing || cameraError) return;
    const canvas = document.createElement('canvas');
    canvas.width = FRAME_WIDTH;
    canvas.height = FRAME_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let worker: Worker | null = null;
    if (typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL('../sheetDetector.worker.ts', import.meta.url), {
          type: 'module',
        });
        workerRef.current = worker;
        workerBusy.current = false;
        worker.onmessage = (event: MessageEvent<SheetInspection>) => {
          workerBusy.current = false;
          const next = event.data;
          setState(next.state);
          setCorners(next.corners);
          if (next.state === 'capture') void takePhoto(false);
        };
        worker.onerror = () => {
          workerBusy.current = false;
          worker?.terminate();
          worker = null;
          workerRef.current = null;
        };
      } catch {
        worker = null;
        workerRef.current = null;
      }
    }

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || capturing.current || document.hidden) return;
      if (worker) {
        if (workerBusy.current) return;
        drawSheet(ctx, video);
        const frame = ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
        workerBusy.current = true;
        worker.postMessage({ type: 'inspect', buffer: frame.data.buffer, now: performance.now() }, [
          frame.data.buffer,
        ]);
        return;
      }
      drawSheet(ctx, video);
      const frame = ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
      const next = detector.inspectDetailed(frame.data, performance.now());
      setState(next.state);
      setCorners(next.corners);
      if (next.state === 'capture') void takePhoto(false);
    }, 65);
    return () => {
      window.clearInterval(timer);
      workerBusy.current = false;
      if (worker) {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };
  }, [ready, paused, auto, finishing, cameraError, detector, takePhoto]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || finishing || cameraError) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    function interrupted() {
      if (!disposed) setCameraError('Camera đã dừng. Mở lại để tiếp tục quét.');
    }
    function stop() {
      disposed = true;
      stream?.getVideoTracks()[0]?.removeEventListener('ended', interrupted);
      stream?.getTracks().forEach(track => track.stop());
      if (video) video.srcObject = null;
    }
    function onVisibilityChange() {
      if (document.hidden) {
        interrupted();
        stop();
      }
    }
    async function open(element: HTMLVideoElement) {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(window.isSecureContext ? 'Trình duyệt này không hỗ trợ quét trực tiếp.'
          : 'Cần mở trang bằng HTTPS để sử dụng camera.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        stream.getVideoTracks()[0]?.addEventListener('ended', interrupted);
        element.srcObject = stream;
        await element.play();
        if (disposed) return;
        setReady(true);
      } catch (error) {
        if (!disposed) setCameraError((error as { name?: string } | null)?.name === 'NotAllowedError'
          ? 'Hãy cấp quyền camera trong trình duyệt rồi thử lại.'
          : 'Không mở được camera. Kiểm tra thiết bị hoặc chọn ảnh có sẵn.');
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    void open(video);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stop();
    };
  }, [finishing, cameraError]);

  const detectedCount = corners.filter(Boolean).length;
  const hint = !ready
    ? 'Đang mở camera…'
    : paused
      ? 'Tạm dừng để gửi ảnh'
      : auto || saving
        ? state === 'align' && detectedCount > 0
          ? `Đã nhận ${detectedCount}/4 góc — Căn đủ 4 ô đen`
          : guidance[state]
        : 'Căn phiếu rồi nhấn Chụp';

  return (
    <AccessibleModal isOpen title="Quét phiếu OMR" onClose={handleClose}
      isBusy={saving || (finishing && !uploadError)} maxWidthClass="max-w-md">
      <div className="space-y-3">
        <div className="flex flex-wrap justify-between gap-1 text-xs font-medium tabular-nums text-text-secondary" role="status">
          <span>Đã gửi {sent} ảnh</span>
          {review > 0 && <span>Cần kiểm tra {review}</span>}
          <span>{queue.length ? `${queue.length} ảnh chưa gửi` : 'Tự tải lên sau khi chụp'}</span>
        </div>
        {finishing ? (
          !uploadError && <p role="status" className="text-sm">Đang gửi các ảnh còn lại…</p>
        ) : cameraError ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-text-secondary">{cameraError}</p>
            <Button variant="outline" onClick={() => {
              setReady(false);
              setCameraError('');
            }}>Mở lại camera</Button>
          </div>
        ) : (
          <>
            <div className="relative mx-auto aspect-[300/424] w-full max-w-[max(120px,calc(60dvh-174px))] overflow-hidden rounded-lg bg-brand-950">
              <video ref={videoRef} muted playsInline aria-label="Khung ngắm phiếu trả lời"
                className="absolute inset-0 size-full object-cover" />
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${FRAME_WIDTH} ${FRAME_HEIGHT}`}
                fill="none"
                className="pointer-events-none absolute inset-0 size-full"
              >
                <path
                  d={DIMMED_VIEWFINDER_PATH}
                  fill="rgba(2, 6, 23, 0.42)"
                  fillRule="evenodd"
                />
                {CORNER_ZONES.map((zone, idx) => {
                  const pt = auto ? corners[idx] : null;
                  const found = Boolean(pt);
                  return (
                    <g key={zone.key}>
                      <rect
                        x={zone.x}
                        y={zone.y}
                        width={CORNER_SEARCH_BOUNDS.width}
                        height={CORNER_SEARCH_BOUNDS.height}
                        rx={4}
                        stroke={found ? '#22c55e' : 'rgba(255, 255, 255, 0.65)'}
                        strokeWidth={found ? 2.5 : 1.5}
                        fill={found ? 'rgba(34, 197, 94, 0.08)' : 'none'}
                      />
                      {pt ? (
                        <rect
                          x={pt.x - 8}
                          y={pt.y - 8}
                          width={16}
                          height={16}
                          rx={2}
                          stroke="#22c55e"
                          strokeWidth={2.5}
                          fill="rgba(34, 197, 94, 0.22)"
                        />
                      ) : null}
                    </g>
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-center">
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs"
                >
                  {state === 'replace' && auto && !paused ? (
                    <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <ScanLine
                      aria-hidden="true"
                      className={`size-3.5 shrink-0 ${
                        state === 'hold' || detectedCount === 4 ? 'text-emerald-400' : 'text-brand-300'
                      }`}
                    />
                  )}
                  <span className="tabular-nums">{hint}</span>
                </span>
              </div>
            </div>
          </>
        )}
        {uploadError && (
          <div role="alert" className="space-y-2 text-sm text-semantic-danger">
            <p>{uploadError}</p>
            <Button variant="outline" onClick={() => setUploadError('')}>Thử gửi lại</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!cameraError && !finishing && (
            <>
              {supportsAuto && <label className="mr-auto flex min-h-11 items-center gap-1.5 text-sm">
                <input type="checkbox" name="autoCapture" checked={auto} onChange={e => setAuto(e.target.checked)}
                  className="size-4 accent-brand" />
                Tự chụp
              </label>}
              <Button variant="outline" className="min-h-11 px-3" disabled={!ready || paused || saving} onClick={() => takePhoto(true)}>
                <Camera aria-hidden="true" />Chụp
              </Button>
            </>
          )}
          <Button className="min-h-11 px-3" disabled={saving || (finishing && !uploadError)} onClick={handleClose}>
            {uploadError ? 'Giữ ảnh chưa gửi' : cameraError ? 'Về tải ảnh' : 'Xong'}
          </Button>
        </div>
      </div>
    </AccessibleModal>
  );
}
