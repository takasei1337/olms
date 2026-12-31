import { useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive, ArrowLeft, Ban, BookOpen, CalendarClock, ChevronDown, ChevronRight, Clock3, Ellipsis,
  Eye, FilePenLine, Files, Globe, Octagon, PlayCircle, RefreshCw, Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { CopyButton } from '@/components/ui/CopyButton';
import { TruncatedText } from '@/components/ui/Tooltip';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  CANCELLABLE_EXAM_STATUSES, DELIVERY_MODE_LABELS, VISIBILITY_MODE_LABELS,
  type ExamRecord,
} from '../types';
import { formatExamDateTime, formatScore } from '../utils';
import { ExamStatusBadge } from './ExamStatusBadge';
import type { ExamLifecycleActionType } from './ExamLifecycleModal';
import type { ExamTimingActionType } from './ExamTimingModal';

interface ExamDetailHeaderProps {
  exam: ExamRecord;
  canManage: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onEdit: () => void;
  onLifecycle: (action: ExamLifecycleActionType) => void;
  onTiming: (action: ExamTimingActionType) => void;
}

function ExamActions({ exam, canManage, refreshing, onRefresh, onEdit, onLifecycle, onTiming }: ExamDetailHeaderProps) {
  // Wait for the menu to return focus before the dialog captures it.
  const pendingDialog = useRef<(() => void) | null>(null);
  const { status } = exam;
  const primary = {
    DRAFT: { label: 'Sửa thông tin', icon: FilePenLine, run: onEdit },
    GENERATED: { label: 'Phát hành kỳ thi', icon: Globe, run: () => onLifecycle('publish') },
    PUBLISHED: { label: 'Bắt đầu kỳ thi', icon: PlayCircle, run: () => onLifecycle('start') },
    IN_PROGRESS: { label: 'Điều chỉnh giờ đóng', icon: Clock3, run: () => onTiming('change-close') },
    RESULT_PUBLISHED: { label: 'Lưu trữ', icon: Archive, run: () => onLifecycle('archive') },
    ENDED: null,
    CANCELLED: null,
    ARCHIVED: null,
  }[status];

  const highlight = status === 'GENERATED' || status === 'PUBLISHED';
  const canCancel = canManage && CANCELLABLE_EXAM_STATUSES.includes(status);
  return (
    <div className="flex shrink-0 items-center gap-2 [&_svg]:size-4">
      {canManage && primary && (
        <Button
          size="sm"
          variant={highlight ? 'default' : 'outline'}
          className={`min-h-11 flex-1 rounded-full px-4 text-sm ${highlight ? '' : 'bg-surface-card'}`}
          onClick={primary.run}
        >
          <primary.icon aria-hidden="true" />
          {primary.label}
        </Button>
      )}
      {canCancel ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" aria-label="Thao tác khác" title="Thao tác khác"
              className="size-11 rounded-full bg-surface-card p-0">
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={() => {
              pendingDialog.current?.();
              pendingDialog.current = null;
            }}
            className="min-w-52 bg-surface-card [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:text-xs [&_svg]:size-4"
          >
            <DropdownMenuItem disabled={refreshing} onSelect={onRefresh}>
              <RefreshCw aria-hidden="true" /> {refreshing ? 'Đang tải…' : 'Tải lại thông tin'}
            </DropdownMenuItem>
            {status === 'PUBLISHED' && (
              <DropdownMenuItem onSelect={() => { pendingDialog.current = () => onTiming('change-close'); }}>
                <Clock3 aria-hidden="true" /> Điều chỉnh giờ đóng
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {status === 'IN_PROGRESS' && (
              <DropdownMenuItem onSelect={() => { pendingDialog.current = () => onTiming('end-early'); }} className="text-semantic-error focus:text-semantic-error dark:text-rose-300 dark:focus:text-rose-300">
                <Octagon aria-hidden="true" /> Kết thúc sớm
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => { pendingDialog.current = () => onLifecycle('cancel'); }} className="text-semantic-error focus:text-semantic-error dark:text-rose-300 dark:focus:text-rose-300">
              <Ban aria-hidden="true" /> Hủy kỳ thi
            </DropdownMenuItem>
            {status === 'DRAFT' && (
              <DropdownMenuItem onSelect={() => { pendingDialog.current = () => onLifecycle('delete'); }} className="text-semantic-error focus:text-semantic-error dark:text-rose-300 dark:focus:text-rose-300">
                <Trash2 aria-hidden="true" /> Xóa bản nháp
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Button size="sm" variant="outline" disabled={refreshing} onClick={onRefresh}
          aria-label="Tải lại thông tin" title="Tải lại thông tin" className="size-11 rounded-full bg-surface-card p-0">
          <RefreshCw aria-hidden="true" className={refreshing ? 'animate-spin' : undefined} />
        </Button>
      )}
    </div>
  );
}

export function ExamDetailHeader(props: ExamDetailHeaderProps) {
  const { exam } = props;
  const facts = [
    { label: 'Mở đề', icon: CalendarClock, value: formatExamDateTime(exam.opens_at) },
    { label: 'Đóng đề', icon: CalendarClock, value: formatExamDateTime(exam.closes_at) },
    { label: 'Thời lượng', icon: Clock3, value: `${exam.duration_minutes} phút` },
    { label: 'Cấu trúc', icon: Files, value: `${exam.total_questions} câu — ${formatScore(exam.total_score)} điểm` },
    { label: 'Hiển thị kết quả', icon: Eye, value: VISIBILITY_MODE_LABELS[exam.result_visibility_mode] },
  ];

  return (
    <header className="space-y-2 sm:space-y-3">
      <div className="flex items-center gap-2 text-xs text-text-secondary">
        <Link to="/exams" className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded font-medium hover:text-brand-600 dark:hover:text-brand-300">
          <ArrowLeft aria-hidden="true" className="size-4" /> Kỳ thi
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <TruncatedText text={exam.code} className="min-w-0 font-medium" />
        <CopyButton value={exam.code} ariaLabel="Sao chép mã kỳ thi" className="min-h-8 border-0 bg-transparent hover:bg-surface-card [&_svg]:size-4" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">{exam.name}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary sm:text-sm">
            {exam.subjects && (
              <span className="inline-flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                <BookOpen aria-hidden="true" className="size-4 shrink-0" />
                {exam.subjects.code} – {exam.subjects.name}
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              <span className="font-medium text-brand-700 dark:text-brand-200">{DELIVERY_MODE_LABELS[exam.delivery_mode]}</span>
              <ExamStatusBadge status={exam.status} className="dark:text-text-primary" />
            </span>
          </div>
        </div>
        <ExamActions {...props} />
      </div>
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="group min-h-10 w-full justify-between px-0 text-text-secondary sm:hidden">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock aria-hidden="true" /> Lịch thi
              <ChevronDown aria-hidden="true" className="group-data-[state=open]:rotate-180" />
            </span>
            <span className="tabular-nums">{exam.total_questions} câu — {exam.duration_minutes} phút</span>
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent forceMount className="max-sm:data-[state=closed]:hidden">
          <dl className="grid grid-cols-2 gap-x-2 gap-y-3 rounded-2xl border border-surface-border bg-card p-4 text-xs shadow-sm sm:p-5 tabular-nums sm:grid-cols-[1.1fr_1.1fr_.85fr_1fr_1.3fr] sm:gap-0 sm:divide-x sm:divide-surface-border">
            {facts.map(({ label, icon: Icon, value }) => (
              <div key={label} className="last:col-span-2 sm:px-3 sm:first:pl-0 sm:last:col-span-1 sm:last:pr-0 xl:px-5">
                <dt className="flex items-center gap-1.5 text-text-secondary">
                  <Icon aria-hidden="true" className="size-4 shrink-0" />{label}
                </dt>
                <dd className="mt-1.5 font-semibold text-text-primary xl:text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        </CollapsibleContent>
      </Collapsible>
    </header>
  );
}
