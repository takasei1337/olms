import { Button } from '@/components/ui/button';
import { TruncatedText } from '@/components/ui/Tooltip';
import { cn } from '@/lib/utils';
import {
  Circle,
  Diamond,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { OmrBubbleMark } from '../types';
import { resolveApiMediaUrl } from '../utils';

const MARK_STYLES = {
  SELECTED: { label: 'Đã tô', icon: Circle, color: 'text-omr-valid' },
  AMBIGUOUS: { label: 'Tô mờ', icon: Diamond, color: 'text-omr-ambiguous' },
  MULTIPLE: { label: 'Nhiều ô', icon: Square, color: 'text-omr-invalid' },
};

const FIELD_LABELS = {
  student_code: 'SBD, cột',
  variant_code: 'Mã đề, cột',
  page_number: 'Trang, cột',
  answer: 'Câu',
};

function MarkOverlay({ marks, width, height }: {
  marks: OmrBubbleMark[];
  width: number;
  height: number;
}) {
  // SVG's default xMidYMid meet matches object-contain, including letterboxing.
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="absolute inset-0 size-full"
      role="img"
      aria-label="Các ô máy nhận dạng trên phiếu gốc"
    >
      {marks.map(({ x, y, radius, field, position, value, status }) => {
        const { label, icon: Shape, color } = MARK_STYLES[status];
        const size = radius * width * (status === 'AMBIGUOUS' ? 3.9 : field === 'answer' ? 3.25 : 2.9);
        return (
          <g
            key={`${field}-${position}-${value}`}
            transform={`translate(${x * width - size / 2} ${y * height - size / 2})`}
            className={color}
          >
            <title>{`${FIELD_LABELS[field]} ${position} — ${value} — ${label}`}</title>
            <Shape size={size} stroke="white" strokeWidth={6} />
            <Shape size={size} strokeWidth={3.5} fill="currentColor" fillOpacity={0.12} />
          </g>
        );
      })}
    </svg>
  );
}

interface OmrImageViewerProps {
  marks?: OmrBubbleMark[];
  imageUrl?: string | null;
  hasSourceImage?: boolean;
  isCsvImport?: boolean;
  title?: string;
  className?: string;
}

export function OmrImageViewer({
  marks,
  imageUrl,
  hasSourceImage = true,
  isCsvImport = false,
  title = 'Ảnh bài thi trắc nghiệm OMR',
  className,
}: OmrImageViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMarks, setShowMarks] = useState(true);
  const [image, setImage] = useState<{ src: string; width: number; height: number } | null>(null);
  const [failedUrl, setFailedUrl] = useState('');

  const resolvedUrl = resolveApiMediaUrl(imageUrl);
  const loaded = !isCsvImport && hasSourceImage && image?.src === resolvedUrl && failedUrl !== resolvedUrl;

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.25, 4));
  const handleZoomOut = () => {
    if (scale <= 1.25) setPosition({ x: 0, y: 0 });
    setScale((s) => Math.max(s - 0.25, 0.5));
  };
  const handleRotate = () => setRotation((r) => (r + 90) % 360);
  const handleReset = () => {
    setScale(1);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  };

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      await document.exitFullscreen();
    } else {
      await containerRef.current?.requestFullscreen?.();
    }
  };

  // Drag & Pan handlers
  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (scale <= 1 || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !e.isPrimary) return;
    setPosition({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  if (isCsvImport || !hasSourceImage || !resolvedUrl) {
    return (
      <div className={cn('flex items-start gap-3 rounded-xl border border-surface-border bg-surface-card p-4 text-sm', className)}>
        <FileSpreadsheet aria-hidden="true" className="size-5 shrink-0 text-text-secondary" />
        {isCsvImport || !hasSourceImage ? (
          <div>
            <p className="font-semibold">Bản ghi nhập từ CSV không có ảnh nguồn</p>
            <p className="mt-1 text-xs text-text-secondary">
              Dữ liệu bài làm này được nhập trực tiếp từ tệp ZipGrade CSV nên không thể quét lại.
            </p>
          </div>
        ) : <p>Chưa có ảnh phiếu trả lời.</p>}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-card text-text-primary shadow-sm',
        isFullscreen ? 'h-dvh w-screen rounded-none' : 'min-h-[500px] h-[640px]',
        className
      )}
    >
      {/* Viewer toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border bg-surface-muted/60 px-3 py-2 text-xs">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
          <TruncatedText
            text={title}
            className="min-w-0 font-medium text-text-primary"
          />
          <span className="shrink-0 rounded border border-surface-border bg-surface-card px-1.5 py-0.5 text-[12px] tabular-nums text-text-secondary">
            {Math.round(scale * 100)}%
          </span>
          {rotation > 0 ? (
            <span className="shrink-0 rounded border border-surface-border bg-surface-card px-1.5 py-0.5 text-[12px] tabular-nums text-text-secondary">
              {rotation}°
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleZoomIn}
            aria-label="Phóng to ảnh"
            title="Phóng to"
            className="h-9 w-9 p-0 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
          >
            <ZoomIn className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleZoomOut}
            aria-label="Thu nhỏ ảnh"
            title="Thu nhỏ"
            className="h-9 w-9 p-0 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
          >
            <ZoomOut className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleRotate}
            aria-label="Xoay 90 độ"
            title="Xoay 90°"
            className="h-9 w-9 p-0 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
          >
            <RotateCw className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            aria-label="Đặt lại góc nhìn"
            title="Về ban đầu"
            className="h-9 w-9 p-0 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
          >
            <RefreshCw className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình'}
            title={isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
            className="h-9 w-9 p-0 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
          >
            {isFullscreen ? (
              <Minimize2 className="size-5" />
            ) : (
              <Maximize2 className="size-5" />
            )}
          </Button>
        </div>
      </div>

      {/* Main Image Viewport */}
      <div
        className={cn(
          'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-surface-muted/40 p-3 select-none [container-type:size] dark:bg-surface-input',
          scale > 1 ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-default'
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onLostPointerCapture={() => setIsDragging(false)}
      >
        {failedUrl === resolvedUrl ? (
          <div className="max-w-sm text-center text-xs text-semantic-error">
            Không thể tải ảnh bài thi. Vui lòng kiểm tra lại quyền truy cập hoặc thử tải lại trang.
          </div>
        ) : (
          <div
            className={cn('relative shrink-0', rotation % 180 ? 'h-[100cqw] w-[100cqh]' : 'size-full')}
            style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)` }}
          >
            <img
              src={resolvedUrl}
              alt={title}
              onLoad={({ currentTarget }) => {
                setImage({ src: resolvedUrl, width: currentTarget.naturalWidth, height: currentTarget.naturalHeight });
              }}
              onError={() => setFailedUrl(resolvedUrl)}
              draggable={false}
              className="size-full object-contain"
            />
            {loaded && showMarks && marks?.length ? (
              <MarkOverlay marks={marks} width={image.width} height={image.height} />
            ) : null}
          </div>
        )}
      </div>

      {loaded ? (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-surface-border bg-surface-muted/60 px-3 py-1 text-xs text-text-primary">
          {marks?.length ? (
            <>
              {showMarks ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-text-secondary">
                  {Object.values(MARK_STYLES).map(({ label, icon: Icon, color }) => (
                    <span key={label} className="inline-flex items-center gap-1">
                      <Icon aria-hidden="true" className={cn('size-3.5', color)} strokeWidth={3} />
                      {label}
                    </span>
                  ))}
                </div>
              ) : <span className="text-text-secondary">Ảnh gốc</span>}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                title="Dấu nhận dạng theo ảnh gốc, trước khi sửa tay"
                onClick={() => setShowMarks((shown) => !shown)}
                className="min-h-9 gap-1 px-2 text-text-secondary hover:bg-surface-card hover:text-text-primary dark:hover:bg-surface-muted"
              >
                {showMarks ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                {showMarks ? 'Ẩn dấu' : 'Hiện dấu'}
              </Button>
            </>
          ) : (
            <span className="py-2 text-text-secondary">
              {marks ? 'Không có ô tô được nhận dạng.' : 'Phiếu này chưa có tọa độ ô tô.'}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
