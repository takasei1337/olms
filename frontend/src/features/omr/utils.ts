import { getApiBaseUrl } from '@/api/client';
import type {
  OmrApprovalStatus,
  OmrAssociationStatus,
  OmrDetectionStatus,
  OmrProcessingStatus,
} from './types';

export const OMR_PROCESSING_STATUS_LABELS: Record<OmrProcessingStatus, string> = {
  QUEUED: 'Đang chờ xử lý',
  PENDING: 'Đang chờ xử lý',
  PROCESSING: 'Đang nhận dạng',
  PROCESSED: 'Nhận dạng hoàn tất',
  SUCCESS: 'Nhận dạng thành công',
  NEEDS_REVIEW: 'Cần kiểm tra',
  NEEDS_RESCAN: 'Cần quét lại',
  REJECTED: 'Ảnh bị từ chối',
  FAILED_RETRYABLE: 'Lỗi tạm thời',
  FAILED: 'Nhận dạng thất bại',
};

export const OMR_ASSOCIATION_STATUS_LABELS: Record<OmrAssociationStatus, string> = {
  LINKED: 'Đã liên kết thí sinh',
  UNMATCHED: 'Chưa liên kết',
  UNLINKED: 'Chưa liên kết',
  NEEDS_REVIEW: 'Cần kiểm tra liên kết',
  REJECTED: 'Từ chối liên kết',
  CONFLICT: 'Xung đột liên kết',
};

export const OMR_APPROVAL_STATUS_LABELS: Record<OmrApprovalStatus, string> = {
  PENDING: 'Chờ duyệt điểm',
  PENDING_REVIEW: 'Chờ duyệt điểm',
  APPROVED: 'Đã duyệt & chấm',
  REJECTED: 'Bị từ chối',
};

export const OMR_DETECTION_STATUS_LABELS: Record<OmrDetectionStatus, string> = {
  SELECTED: 'Đã nhận dạng đáp án',
  MULTIPLE: 'Tô nhiều ô đồng thời',
  BLANK: 'Bỏ trống câu hỏi',
  AMBIGUOUS: 'Độ mờ / không rõ ràng',
};

/**
 * Resolve an API media URL (e.g. /api/v1/omr/scans/.../image?token=...)
 * with the active API base URL without duplicating `/api/v1`.
 */
export function resolveApiMediaUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) {
    return rawUrl;
  }

  const baseUrl = getApiBaseUrl(); // e.g. "http://localhost:3000/api/v1"
  const cleanPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;

  // If path starts with /api/v1 and baseUrl ends with /api/v1, strip prefix
  if (cleanPath.startsWith('/api/v1/') && baseUrl.endsWith('/api/v1')) {
    const origin = baseUrl.slice(0, -'/api/v1'.length);
    return `${origin}${cleanPath}`;
  }

  if (cleanPath.startsWith('/api/v1')) {
    const origin = baseUrl.replace(/\/api\/v1\/?$/, '');
    return `${origin}${cleanPath}`;
  }

  return `${baseUrl}${cleanPath}`;
}

/**
 * Format confidence percentage nicely (e.g. 0.985 -> "98.5%").
 */
export function formatConfidence(score?: number | null): string {
  if (score === undefined || score === null || isNaN(score)) {
    return '--';
  }
  const pct = Math.round(score * 1000) / 10;
  return `${pct.toFixed(1)}%`;
}

/**
 * Returns Tailwind class for confidence badge.
 */
export function getConfidenceBadgeClass(score?: number | null): string {
  if (score === undefined || score === null) {
    return 'bg-surface-muted text-text-secondary border-surface-border';
  }
  if (score >= 0.85) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (score >= 0.65) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
}
