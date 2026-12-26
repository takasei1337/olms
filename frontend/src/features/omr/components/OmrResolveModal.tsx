import { AccessibleModal } from '@/components/ui/AccessibleModal';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/LoadingState';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip } from '@/components/ui/Tooltip';
import { getParticipantsApi } from '@/features/exams/exams.api';
import type { ExamVariantSummary, ParticipantRecord } from '@/features/exams/types';
import { cn } from '@/lib/utils';
import { AlertCircle, Check, Link2, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { resolveOmrScanApi } from '../omr.api';
import type { OmrScanDetail, OmrScanItem } from '../types';

interface OmrResolveModalProps {
  isOpen: boolean;
  scan: OmrScanItem | OmrScanDetail;
  examId: string;
  variants: ExamVariantSummary[];
  onClose: () => void;
  onSuccess: (updatedScan: OmrScanDetail) => void;
}

export function OmrResolveModal({
  isOpen,
  scan,
  examId,
  variants,
  onClose,
  onSuccess,
}: OmrResolveModalProps) {
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [isLoadingParts, setIsLoadingParts] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [bindingNote, setBindingNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Load participants for this exam
  useEffect(() => {
    if (!isOpen || !examId) return;

    let isMounted = true;
    setIsLoadingParts(true);

    getParticipantsApi(examId, { page: 1, page_size: 100 })
      .then((res) => {
        if (!isMounted) return;
        setParticipants(res.data || []);
      })
      .catch((err) => {
        if (!isMounted) return;
        setErrorMessage((err as Error)?.message || 'Không thể tải danh sách thí sinh.');
      })
      .finally(() => {
        if (isMounted) setIsLoadingParts(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, examId]);

  // Pre-fill suggested participant & variant from observed codes
  useEffect(() => {
    if (!isOpen) return;

    // Reset fields
    setBindingNote(
      scan.observed_student_code
        ? `Khớp nhận dạng SBD ${scan.observed_student_code} đối chiếu thí sinh phòng thi`
        : 'Liên kết thủ công bài thi giấy với thí sinh và mã đề'
    );
    setValidationError(null);
    setErrorMessage(null);

    // Try finding matching variant by observed code
    if (scan.observed_variant_code && variants.length > 0) {
      const matchV = variants.find(
        (v) => v.variant_code.toLowerCase() === scan.observed_variant_code?.toLowerCase()
      );
      if (matchV) {
        setSelectedVariantId(matchV.id);
      } else {
        setSelectedVariantId(variants[0].id);
      }
    } else if (variants.length > 0) {
      setSelectedVariantId(variants[0].id);
    }
  }, [isOpen, scan, variants]);

  // Pre-select participant if observed code matches
  useEffect(() => {
    if (!isOpen || participants.length === 0) return;
    if (scan.observed_student_code) {
      const matchP = participants.find(
        (p) =>
          p.student_code?.toLowerCase() === scan.observed_student_code?.toLowerCase()
      );
      if (matchP) {
        setSelectedParticipantId(matchP.id);
        if (matchP.variant_id) {
          setSelectedVariantId(matchP.variant_id);
        }
      }
    }
  }, [isOpen, participants, scan.observed_student_code]);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => {
      const code = (p.student_code || '').toLowerCase();
      const name = (p.full_name_snapshot || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }, [participants, searchQuery]);

  const selectedParticipant = useMemo(
    () => participants.find((p) => p.id === selectedParticipantId),
    [participants, selectedParticipantId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setErrorMessage(null);

    if (!selectedParticipantId) {
      setValidationError('Vui lòng chọn thí sinh tương ứng với bài thi.');
      return;
    }
    if (!selectedVariantId) {
      setValidationError('Vui lòng chọn mã đề thi tương ứng.');
      return;
    }
    if (!bindingNote.trim() || bindingNote.trim().length < 8) {
      setValidationError('Ghi chú liên kết bắt buộc tối thiểu 8 ký tự.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resolveOmrScanApi(scan.id, {
        participant_id: selectedParticipantId,
        variant_id: selectedVariantId,
        binding_note: bindingNote.trim(),
      });
      onSuccess(res.data);
      onClose();
    } catch (err: unknown) {
      setErrorMessage((err as Error)?.message || 'Liên kết thí sinh thất bại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Liên kết bài thi OMR với thí sinh"
      description="Xác định danh tính thí sinh và mã đề cho bài làm trắc nghiệm quét từ giấy."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Scan observed identity info */}
        <div className="rounded-lg border border-surface-border bg-surface-muted/40 p-3 text-xs">
          <div className="font-semibold text-text-primary mb-1.5">
            Thông tin nhận dạng từ ảnh quét:
          </div>
          <div className="grid grid-cols-2 gap-2 text-text-secondary">
            <div>
              SBD nhận dạng:{' '}
              <strong className="font-semibold text-text-primary tabular-nums">
                {scan.observed_student_code || '(Không nhận dạng được)'}
              </strong>
            </div>
            <div>
              Mã đề nhận dạng:{' '}
              <strong className="font-semibold text-text-primary tabular-nums">
                {scan.observed_variant_code || '(Không nhận dạng được)'}
              </strong>
            </div>
          </div>
        </div>

        {/* Participant Selection */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-text-primary">
            Chọn thí sinh trong kỳ thi: <span className="text-semantic-danger">*</span>
          </label>

          {/* Search box */}
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo SBD, họ tên hoặc email thí sinh..."
            className="min-h-11 py-1.5 text-xs"
          />

          {/* Participant listbox */}
          <div className="max-h-40 overflow-y-auto rounded-md border border-surface-border divide-y divide-surface-border bg-surface">
            {isLoadingParts ? (
              <LoadingState compact label="Đang tải danh sách thí sinh" />
            ) : filteredParticipants.length === 0 ? (
              <div className="p-3 text-center text-xs text-text-secondary">
                Không tìm thấy thí sinh nào phù hợp.
              </div>
            ) : (
              filteredParticipants.map((p) => {
                const isSelected = p.id === selectedParticipantId;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      setSelectedParticipantId(p.id);
                      if (p.variant_id) setSelectedVariantId(p.variant_id);
                    }}
                    className={cn(
                      'flex items-center justify-between p-2 text-xs cursor-pointer transition-colors',
                      isSelected
                        ? 'bg-brand-50/50 dark:bg-brand-950/30 font-medium'
                        : 'hover:bg-surface-muted/50'
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <User className="size-5 text-text-secondary shrink-0" />
                      <Tooltip
                        content={`${p.student_code || '(Chưa có SBD)'} — ${p.full_name_snapshot || 'Thí sinh'}`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold tabular-nums text-text-primary mr-2">
                            {p.student_code || '(Chưa có SBD)'}
                          </span>
                          <span className="text-text-secondary">
                            {p.full_name_snapshot || 'Thí sinh'}
                          </span>
                        </div>
                      </Tooltip>
                    </div>
                    {isSelected ? (
                      <Check className="size-6 text-brand dark:text-brand-400 shrink-0" />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          {selectedParticipant ? (
            <div className="text-[12px] text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/30 p-2 rounded border border-teal-200 dark:border-teal-900/40">
              Đã chọn: <strong>{selectedParticipant.student_code}</strong> - {selectedParticipant.full_name_snapshot}
            </div>
          ) : null}
        </div>

        {/* Variant Select */}
        <div className="space-y-1.5">
          <label htmlFor="resolve-variant-select" className="text-xs font-semibold text-text-primary">
            Mã đề thi trắc nghiệm: <span className="text-semantic-danger">*</span>
          </label>
          <Select
            value={selectedVariantId || 'NONE'}
            onValueChange={(value) => setSelectedVariantId(value === 'NONE' ? '' : value)}
            disabled={isSubmitting || variants.length === 0}
          >
            <SelectTrigger id="resolve-variant-select" aria-required="true" className="min-h-11 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">{variants.length ? 'Chọn mã đề thi' : 'Chưa có mã đề thi'}</SelectItem>
              {variants.map((variant) => (
                <SelectItem key={variant.id} value={variant.id}>
                  Mã đề {variant.variant_code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Binding Note */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="resolve-binding-note" className="text-xs font-semibold text-text-primary">
              Ghi chú liên kết (tối thiểu 8 ký tự): <span className="text-semantic-danger">*</span>
            </label>
            <span className="text-[12px] tabular-nums text-text-secondary">
              {bindingNote.length} ký tự
            </span>
          </div>
          <Textarea
            id="resolve-binding-note"
            rows={3}
            value={bindingNote}
            onChange={(e) => setBindingNote(e.target.value)}
            placeholder="VD: Đối chiếu số báo danh và chữ ký trên danh sách phòng thi..."
            className="text-xs"
          />
        </div>

        {/* Validation Error */}
        {validationError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-semantic-danger/30 bg-semantic-danger-bg p-2.5 text-xs text-semantic-danger font-medium"
          >
            <AlertCircle className="size-6 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-semantic-danger/30 bg-semantic-danger-bg p-2.5 text-xs text-semantic-danger font-medium"
          >
            <AlertCircle className="size-6 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-xs"
          >
            Hủy
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isSubmitting || !selectedParticipantId || !selectedVariantId}
            className="gap-1.5 text-xs font-semibold"
          >
            <Link2 className="size-5" />
            <span>{isSubmitting ? 'Đang liên kết...' : 'Xác nhận liên kết'}</span>
          </Button>
        </div>
      </form>
    </AccessibleModal>
  );
}
