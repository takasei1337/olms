import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Link2,
  Unlink2,
  XCircle,
} from 'lucide-react';
import type {
  OmrApprovalStatus,
  OmrAssociationStatus,
  OmrDetectionStatus,
  OmrProcessingStatus,
} from '../types';
import {
  OMR_APPROVAL_STATUS_LABELS,
  OMR_ASSOCIATION_STATUS_LABELS,
  OMR_DETECTION_STATUS_LABELS,
  OMR_PROCESSING_STATUS_LABELS,
} from '../utils';

// ==========================================
// 1. Processing Status Badge
// ==========================================
export function OmrProcessingBadge({
  status,
  className,
}: {
  status: OmrProcessingStatus;
  className?: string;
}) {
  switch (status) {
    case 'SUCCESS':
    case 'PROCESSED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-emerald-300 bg-emerald-50 text-[12px] font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
            className
          )}
        >
          <CheckCircle2 aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_PROCESSING_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'NEEDS_REVIEW':
    case 'NEEDS_RESCAN':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-amber-300 bg-amber-50 text-[12px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
            className
          )}
        >
          <AlertCircle aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_PROCESSING_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'PROCESSING':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-sky-300 bg-sky-50 text-[12px] font-medium text-sky-700 animate-pulse dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
            className
          )}
        >
          <Clock aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_PROCESSING_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'FAILED':
    case 'REJECTED':
    case 'FAILED_RETRYABLE':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-rose-300 bg-rose-50 text-[12px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
            className
          )}
        >
          <XCircle aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_PROCESSING_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'PENDING':
    case 'QUEUED':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-slate-300 bg-slate-50 text-[12px] font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
            className
          )}
        >
          <Clock aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_PROCESSING_STATUS_LABELS[status] || status}</span>
        </Badge>
      );
  }
}

// ==========================================
// 2. Association Status Badge
// ==========================================
export function OmrAssociationBadge({
  status,
  className,
}: {
  status: OmrAssociationStatus;
  className?: string;
}) {
  switch (status) {
    case 'LINKED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-teal-300 bg-teal-50 text-[12px] font-medium text-teal-700 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300',
            className
          )}
        >
          <Link2 aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_ASSOCIATION_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'NEEDS_REVIEW':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-amber-300 bg-amber-50 text-[12px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
            className
          )}
        >
          <AlertCircle aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_ASSOCIATION_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'CONFLICT':
    case 'REJECTED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-rose-300 bg-rose-50 text-[12px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
            className
          )}
        >
          <AlertTriangle aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_ASSOCIATION_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'UNLINKED':
    case 'UNMATCHED':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-slate-300 bg-slate-50 text-[12px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
            className
          )}
        >
          <Unlink2 aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_ASSOCIATION_STATUS_LABELS[status] || status}</span>
        </Badge>
      );
  }
}

// ==========================================
// 3. Approval Status Badge
// ==========================================
export function OmrApprovalBadge({
  status,
  className,
}: {
  status: OmrApprovalStatus;
  className?: string;
}) {
  switch (status) {
    case 'APPROVED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-emerald-400 bg-emerald-50 text-[12px] font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
            className
          )}
        >
          <CheckCircle2 aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_APPROVAL_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'REJECTED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-rose-400 bg-rose-50 text-[12px] font-semibold text-rose-800 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
            className
          )}
        >
          <XCircle aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_APPROVAL_STATUS_LABELS[status]}</span>
        </Badge>
      );
    case 'PENDING_REVIEW':
    case 'PENDING':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'gap-1 border-amber-300 bg-amber-50 text-[12px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
            className
          )}
        >
          <Clock aria-hidden="true" className="size-3 shrink-0" />
          <span>{OMR_APPROVAL_STATUS_LABELS[status] || status}</span>
        </Badge>
      );
  }
}

// ==========================================
// 4. Detection Status Badge
// ==========================================
export function OmrDetectionBadge({
  status,
  className,
}: {
  status: OmrDetectionStatus;
  className?: string;
}) {
  switch (status) {
    case 'SELECTED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-emerald-200 bg-emerald-50/80 text-[11px] font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300',
            className
          )}
        >
          {OMR_DETECTION_STATUS_LABELS[status]}
        </Badge>
      );
    case 'MULTIPLE':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-rose-200 bg-rose-50/80 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300',
            className
          )}
        >
          {OMR_DETECTION_STATUS_LABELS[status]}
        </Badge>
      );
    case 'BLANK':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-amber-200 bg-amber-50/80 text-[11px] font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
            className
          )}
        >
          {OMR_DETECTION_STATUS_LABELS[status]}
        </Badge>
      );
    case 'AMBIGUOUS':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
            className
          )}
        >
          <HelpCircle aria-hidden="true" className="mr-0.5 size-2.5 inline shrink-0" />
          {OMR_DETECTION_STATUS_LABELS[status] || status}
        </Badge>
      );
  }
}
