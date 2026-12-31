import {
  Archive,
  Award,
  Ban,
  CheckCircle2,
  CirclePlay,
  Clock,
  FileCheck2,
  FilePenLine,
  Megaphone,
  type LucideIcon,
  Laptop,
  Printer,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ATTENDANCE_STATUS_LABELS,
  DELIVERY_MODE_LABELS,
  EXAM_STATUS_LABELS,
  PARTICIPANT_STATUS_LABELS,
  type AttendanceStatus,
  type ExamDeliveryMode,
  type ExamStatus,
  type ParticipantStatus,
} from '../types';

const EXAM_STATUS_CLASSES: Record<ExamStatus, string> = {
  DRAFT: 'bg-surface-muted text-text-secondary',
  GENERATED: 'bg-violet-50 text-violet-700 dark:bg-violet-400/15 dark:text-violet-200',
  PUBLISHED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  IN_PROGRESS: 'bg-orange-50 text-orange-800 dark:bg-orange-400/15 dark:text-orange-300',
  ENDED: 'bg-surface-muted text-text-secondary',
  RESULT_PUBLISHED: 'bg-semantic-info-bg text-brand-700 dark:text-brand-200',
  ARCHIVED: 'bg-surface-muted text-text-muted',
  CANCELLED: 'bg-semantic-danger-bg text-semantic-danger',
};

const statusIcons: Record<ExamStatus, LucideIcon> = {
  DRAFT: FilePenLine,
  GENERATED: FileCheck2,
  PUBLISHED: Megaphone,
  IN_PROGRESS: CirclePlay,
  ENDED: CheckCircle2,
  RESULT_PUBLISHED: Award,
  ARCHIVED: Archive,
  CANCELLED: Ban,
};

interface ExamStatusProps {
  status: ExamStatus;
  className?: string;
}

export function ExamStatusIcon({ status, className }: ExamStatusProps) {
  const Icon = statusIcons[status] ?? FileCheck2;
  return (
    <span aria-hidden="true" className={cn(
      'grid size-10 shrink-0 place-items-center rounded-xl',
      EXAM_STATUS_CLASSES[status],
      className
    )}>
      <Icon className="size-5 stroke-[1.75]" />
    </span>
  );
}

export function ExamStatusBadge({
  status,
  className,
}: ExamStatusProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap',
        EXAM_STATUS_CLASSES[status],
        className
      )}
    >
      <span>{EXAM_STATUS_LABELS[status] || status}</span>
    </span>
  );
}

export function DeliveryModeBadge({ mode }: { mode: ExamDeliveryMode }) {
  const Icon = mode === 'PAPER' ? Printer : mode === 'ONLINE' ? Laptop : FileCheck2;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {DELIVERY_MODE_LABELS[mode] || mode}
    </span>
  );
}

export function ParticipantStatusBadge({ status }: { status: ParticipantStatus }) {
  const tone =
    status === 'COMPLETED'
      ? 'border-semantic-success/30 bg-semantic-success-bg text-semantic-success'
      : status === 'IN_PROGRESS'
      ? 'border-semantic-warning/35 bg-semantic-warning-bg text-semantic-warning'
      : 'border-surface-border bg-surface-muted text-text-secondary';

  const Icon =
    status === 'COMPLETED'
      ? CheckCircle2
      : status === 'IN_PROGRESS'
      ? Clock
      : Users;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap',
        tone
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span>{PARTICIPANT_STATUS_LABELS[status] || status}</span>
    </span>
  );
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const tone =
    status === 'PRESENT'
      ? 'border-semantic-success/30 bg-semantic-success-bg text-semantic-success'
      : status === 'ABSENT'
      ? 'border-semantic-danger/30 bg-semantic-danger-bg text-semantic-danger'
      : 'border-surface-border bg-surface-canvas text-text-secondary';

  const Icon =
    status === 'PRESENT'
      ? UserCheck
      : status === 'ABSENT'
      ? UserMinus
      : Clock;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap',
        tone
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span>{ATTENDANCE_STATUS_LABELS[status] || status}</span>
    </span>
  );
}
