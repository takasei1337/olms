import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Check, Edit2, UserCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import type { CorrectAnswerPayload, DetectedAnswerItem } from '../types';
import { formatConfidence, getConfidenceBadgeClass } from '../utils';
import { OmrDetectionBadge } from './OmrStatusBadges';

interface DetectedAnswerRowProps {
  answer: DetectedAnswerItem;
  canEdit: boolean;
  onSaveCorrection: (answer: DetectedAnswerItem, payload: CorrectAnswerPayload) => Promise<void>;
}

const OPTION_CHOICES = ['A', 'B', 'C', 'D'] as const;

export function DetectedAnswerRow({
  answer,
  canEdit,
  onSaveCorrection,
}: DetectedAnswerRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedValue, setSelectedValue] = useState<string | null>(() => {
    if (answer.corrected_options && answer.corrected_options.length > 0) {
      return answer.corrected_options[0];
    }
    if (answer.detected_options && answer.detected_options.length > 0) {
      return answer.detected_options[0];
    }
    return null;
  });
  const [note, setNote] = useState<string>(answer.manual_override_note || '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const displayChoice =
    answer.manually_corrected && answer.corrected_options
      ? answer.corrected_options.join(', ') || 'Bỏ trống'
      : answer.detected_options && answer.detected_options.length > 0
      ? answer.detected_options.join(', ')
      : 'Bỏ trống';

  const isMultiple = answer.detection_status === 'MULTIPLE' || (answer.detected_options || []).length > 1;
  const isAmbiguous = answer.detection_status === 'AMBIGUOUS';
  const isLowConfidence = (answer.confidence ?? 1) < 0.7;
  const needsAttention = isMultiple || isAmbiguous || isLowConfidence;

  const handleStartEdit = () => {
    setSelectedValue(
      answer.corrected_options && answer.corrected_options.length > 0
        ? answer.corrected_options[0]
        : answer.detected_options && answer.detected_options.length > 0
        ? answer.detected_options[0]
        : null
    );
    setNote(answer.manual_override_note || '');
    setIsEditing(true);
    setErrorMsg(null);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveCorrection(answer, {
        selected_value: selectedValue,
        manual_override_note: note.trim() || 'Sửa đáp án nhận dạng',
      });
      setIsEditing(false);
    } catch (err: unknown) {
      setErrorMsg((err as Error)?.message || 'Không thể lưu sửa đổi đáp án.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className={cn(
        'group flex flex-col gap-2 rounded-lg border px-3 py-2 text-xs transition-colors',
        isEditing
          ? 'border-brand bg-brand-50/20 dark:bg-brand-950/20'
          : answer.manually_corrected
          ? 'border-teal-200 bg-teal-50/30 dark:border-teal-900/40 dark:bg-teal-950/20'
          : needsAttention
          ? 'border-amber-200 bg-amber-50/30 dark:border-amber-900/40 dark:bg-amber-950/20'
          : 'border-surface-border bg-surface hover:bg-surface-muted/30'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        {/* Left: Position & Badges */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-text-primary tabular-nums">
            Câu {answer.question_position}:
          </span>

          <span
            className={cn(
              'inline-flex items-center justify-center rounded px-2 py-0.5 font-bold text-xs tabular-nums',
              displayChoice === 'Bỏ trống'
                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                : 'bg-brand text-white dark:bg-brand dark:text-white'
            )}
          >
            {displayChoice === 'Bỏ trống' && answer.detection_status === 'BLANK' ? '—' : displayChoice}
          </span>

          <OmrDetectionBadge status={answer.detection_status} />

          <Badge
            variant="outline"
            className={cn('tabular-nums text-[11px] py-0 px-1.5', getConfidenceBadgeClass(answer.confidence))}
          >
            Tin cậy: {formatConfidence(answer.confidence)}
          </Badge>

          {answer.manually_corrected ? (
            <Badge
              variant="outline"
              className="gap-1 border-teal-300 bg-teal-50 text-[11px] text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
            >
              <UserCheck className="size-2.5" />
              <span>Đã sửa tay</span>
            </Badge>
          ) : null}
        </div>

        {/* Right: Edit Button */}
        {canEdit && !isEditing ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleStartEdit}
            className="h-7 gap-1 px-2 text-[12px] font-medium text-text-secondary hover:text-brand dark:hover:text-brand-300"
            title="Chỉnh sửa nhận dạng câu hỏi này"
          >
            <Edit2 className="size-3" />
            <span>Sửa</span>
          </Button>
        ) : null}
      </div>

      {/* Manual correction note & history */}
      {answer.manually_corrected && (answer.manual_override_note || (answer.correction_history && answer.correction_history.length > 0)) && !isEditing ? (
        <div className="space-y-1 text-[12px] text-teal-800 dark:text-teal-300 bg-teal-50/60 dark:bg-teal-950/40 px-2.5 py-1.5 rounded border border-teal-200/60 dark:border-teal-900/40">
          {answer.manual_override_note ? (
            <div>
              <span className="font-semibold">Lý do sửa:</span> {answer.manual_override_note}
            </div>
          ) : null}
          {answer.correction_history && answer.correction_history.length > 1 ? (
            <div className="text-[11px] text-teal-700/80 dark:text-teal-400/80">
              Lịch sử sửa: {answer.correction_history.length} lần (gần nhất: {(answer.correction_history[answer.correction_history.length - 1]?.previous_options || []).join(', ') || 'Bỏ trống'} → {(answer.correction_history[answer.correction_history.length - 1]?.corrected_options || []).join(', ') || 'Bỏ trống'})
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Edit Form */}
      {isEditing ? (
        <form onSubmit={handleSave} className="mt-2 space-y-2.5 border-t border-brand/20 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-medium text-text-secondary">Chọn đáp án đúng:</span>
            <div className="flex items-center gap-1.5">
              {OPTION_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => setSelectedValue(choice)}
                  className={cn(
                    'flex size-7 items-center justify-center rounded border font-semibold text-xs transition-colors',
                    selectedValue === choice
                      ? 'border-brand bg-brand text-white shadow-sm'
                      : 'border-surface-border bg-surface text-text-primary hover:bg-surface-muted'
                  )}
                >
                  {choice}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setSelectedValue(null)}
                className={cn(
                  'px-2 min-h-10 h-auto py-1 rounded border text-[12px] font-medium transition-colors',
                  selectedValue === null
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-surface-border bg-surface text-text-secondary hover:bg-surface-muted'
                )}
              >
                Bỏ trống
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`override-note-${answer.question_position}`} className="text-[12px] text-text-secondary">
              Lý do / Ghi chú sửa đổi:
            </label>
            <Input
              id={`override-note-${answer.question_position}`}
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Thí sinh tẩy câu B, tô lại rõ ô C..."
              className="min-h-9 text-xs"
            />
          </div>

          {errorMsg ? (
            <div className="text-[12px] text-semantic-danger font-medium">{errorMsg}</div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={handleCancelEdit}
              className="min-h-10 h-auto py-1 gap-1 px-2.5 text-xs"
            >
              <X className="size-3" />
              <span>Hủy</span>
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSaving}
              className="min-h-10 h-auto py-1 gap-1 px-2.5 text-xs font-semibold"
            >
              <Check className="size-3" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu đáp án'}</span>
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
