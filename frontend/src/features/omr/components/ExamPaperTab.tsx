import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  ExamRecord,
  ExamVariantSummary,
  RootQuestionsResponse,
} from '@/features/exams/types';
import { KIND_LABELS, type QuestionType } from '@/features/questions/types';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Printer,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { generatePrintFilesApi, getPrintFilesApi } from '../omr.api';
import type { PrintFileItem } from '../types';
import { resolveApiMediaUrl } from '../utils';

interface ExamPaperTabProps {
  exam: ExamRecord;
  variants: ExamVariantSummary[];
  canManage: boolean;
  questionTypes?: QuestionType[];
  onOpenVariants?: () => void;
  rootData?: RootQuestionsResponse | null;
}

const NON_CHOICE_CODES = new Set(['MATCHING', 'DROPDOWN', 'INPUT']);

export function ExamPaperTab({
  exam,
  variants,
  canManage,
  questionTypes = [],
  rootData = null,
  onOpenVariants,
}: ExamPaperTabProps) {
  const isOnlineOnly = exam.delivery_mode === 'ONLINE';
  const hasVariants = variants.length > 0;

  const nonChoiceKindNames = React.useMemo(() => {
    if (!rootData?.items || rootData.items.length === 0 || questionTypes.length === 0) {
      return [];
    }
    const typeById = new Map(questionTypes.map((qt) => [qt.id, qt]));
    const found = new Set<string>();
    for (const item of rootData.items) {
      const qt = typeById.get(item.type_id);
      if (qt && NON_CHOICE_CODES.has(qt.code)) {
        found.add(KIND_LABELS[qt.code] || qt.name);
      }
    }
    return Array.from(found);
  }, [rootData, questionTypes]);

  const hasNonChoiceQuestions = nonChoiceKindNames.length > 0;

  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>(() =>
    variants.map((v) => v.id)
  );
  const [includeBooklet, setIncludeBooklet] = useState(true);
  const [includeBubbleSheet, setIncludeBubbleSheet] = useState(true);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [templateCode, setTemplateCode] = useState(() =>
    hasNonChoiceQuestions
      ? 'OLMS_MIXED_100'
      : exam.total_questions > 40
      ? 'OLMS_STANDARD_MULTI'
      : 'OLMS_STANDARD_40'
  );
  const isBubbleSheetUnsupported =
    templateCode !== 'OLMS_MIXED_100' && hasNonChoiceQuestions;

  useEffect(() => {
    if (hasNonChoiceQuestions && templateCode !== 'OLMS_MIXED_100') {
      setTemplateCode('OLMS_MIXED_100');
    }
  }, [hasNonChoiceQuestions, templateCode]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [generatedFiles, setGeneratedFiles] = useState<PrintFileItem[]>([]);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!exam.id) return;
    const controller = new AbortController();
    setIsLoadingFiles(true);
    getPrintFilesApi(exam.id, controller.signal)
      .then((res) => {
        if (res.data?.files && res.data.files.length > 0) {
          setGeneratedFiles(res.data.files);
        }
      })
      .catch(() => {
        // Ignore if no print files exist yet or offline in unit tests
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingFiles(false);
        }
      });
    return () => controller.abort();
  }, [exam.id]);

  const handleToggleAllVariants = (checked: boolean) => {
    if (checked) {
      setSelectedVariantIds(variants.map((v) => v.id));
    } else {
      setSelectedVariantIds([]);
    }
  };

  const handleToggleVariant = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedVariantIds((prev) => [...prev, id]);
    } else {
      setSelectedVariantIds((prev) => prev.filter((vId) => vId !== id));
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasVariants) return;
    const effectiveBubbleSheet = isBubbleSheetUnsupported ? false : includeBubbleSheet;
    if (!includeBooklet && !effectiveBubbleSheet && !includeAnswerKey) {
      setErrorMessage('Vui lòng chọn ít nhất một loại tài liệu cần xuất tệp in.');
      return;
    }

    if ((includeBooklet || includeAnswerKey) && selectedVariantIds.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất một mã đề để xuất tệp in đề thi hoặc bảng đáp án.');
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    setSuccessBanner(null);

    try {
      const res = await generatePrintFilesApi(exam.id, {
        variant_ids: selectedVariantIds.length > 0 ? selectedVariantIds : undefined,
        include_booklet: includeBooklet,
        include_bubble_sheet: effectiveBubbleSheet,
        include_answer_key: includeAnswerKey,
        template_code: templateCode,
      });

      setGeneratedFiles(res.data.files || []);
      setSuccessBanner(`Đã tạo thành công ${res.data.files?.length || 0} tệp in PDF.`);
    } catch (err: unknown) {
      setErrorMessage((err as Error)?.message || 'Tạo tệp in thất bại.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Non-choice or >40 questions notice */}
      {hasNonChoiceQuestions ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Đã khóa mẫu phiếu OMR chuẩn (40 câu) do đề có dạng ngoài trắc nghiệm: {nonChoiceKindNames.join(', ')}
            </p>
            <p className="text-[12px] leading-relaxed">
              Hệ thống đã chuyển sang mẫu <strong>Phiếu trả lời tổng hợp (OLMS_MIXED_100)</strong> với thiết kế ô trả lời riêng cho từng dạng câu hỏi (ô tròn 1 ĐA, ô vuông Nhiều ĐA, ô ghép cặp, ô điền chỗ trống, ô nhập đáp án).
            </p>
          </div>
        </div>
      ) : exam.total_questions > 40 ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Kỳ thi có {exam.total_questions} câu — khuyến nghị dùng mẫu Phiếu trả lời tổng hợp (OLMS_MIXED_100)
            </p>
            <p className="text-[12px] leading-relaxed">
              Mẫu phiếu quét OMR chuẩn chỉ có 40 ô câu hỏi; mẫu tổng hợp hỗ trợ tối đa 100 câu theo từng mã đề.
            </p>
          </div>
        </div>
      ) : null}

      {/* Online only warning banner */}
      {isOnlineOnly ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        >
          <AlertCircle className="size-6 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Kỳ thi này hiện được thiết lập hình thức: Thi trực tuyến
            </p>
            <p className="text-[12px] leading-relaxed">
              Bạn có thể in thử. Để chấm phiếu OMR, hãy chọn hình thức thi giấy hoặc kết hợp khi kỳ thi còn là bản nháp.
            </p>
          </div>
        </div>
      ) : null}

      {!hasVariants ? (
        <Card className="flex flex-col items-center gap-3 px-4 py-10 text-center shadow-sm">
          <Printer aria-hidden="true" className="size-8 text-text-secondary" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text-primary">Chưa có mã đề để in</h2>
            <p className="text-xs text-text-secondary">Cần có mã đề để tạo tệp PDF đề thi, phiếu trả lời và đáp án.</p>
          </div>
          {onOpenVariants && (
            <Button size="sm" onClick={onOpenVariants}>Mở mục Mã đề</Button>
          )}
        </Card>
      ) : (
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex flex-wrap gap-2 items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="size-6 text-brand dark:text-brand-400" />
                <span>Cấu hình xuất đề thi &amp; Phiếu trả lời trắc nghiệm</span>
              </div>
              <Badge variant="outline" className="text-[12px]">
                {variants.length} mã đề thi khả dụng
              </Badge>
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleGenerate} className="space-y-4">
              {/* Options group */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Booklet */}
                <label
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors text-xs',
                    includeBooklet
                      ? 'border-brand bg-brand-50/20 dark:bg-brand-950/20'
                      : 'border-surface-border bg-surface hover:bg-surface-muted/30'
                  )}
                >
                  <Checkbox
                    checked={includeBooklet}
                    onCheckedChange={(checked) => setIncludeBooklet(Boolean(checked))}
                    className="mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <span className="font-semibold text-text-primary flex items-center gap-1.5">
                      <FileText className="size-5 text-brand dark:text-brand-400" />
                      Đề thi trắc nghiệm
                    </span>
                    <p className="text-[12px] text-text-secondary">
                      Câu hỏi và lựa chọn theo từng mã đề.
                    </p>
                  </div>
                </label>

                {/* Bubble Sheet */}
                <label
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 transition-colors text-xs',
                    isBubbleSheetUnsupported
                      ? 'cursor-not-allowed border-surface-border bg-surface-muted/40 opacity-60'
                      : includeBubbleSheet
                      ? 'cursor-pointer border-brand bg-brand-50/20 dark:bg-brand-950/20'
                      : 'cursor-pointer border-surface-border bg-surface hover:bg-surface-muted/30'
                  )}
                >
                  <Checkbox
                    checked={!isBubbleSheetUnsupported && includeBubbleSheet}
                    disabled={isBubbleSheetUnsupported}
                    onCheckedChange={(checked) => {
                      if (!isBubbleSheetUnsupported) {
                        setIncludeBubbleSheet(Boolean(checked));
                      }
                    }}
                    className="mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <span className="font-semibold text-text-primary flex items-center gap-1.5">
                      <FileSpreadsheet className="size-5 text-teal-600 dark:text-teal-400" />
                      {templateCode === 'OLMS_MIXED_100'
                        ? 'Phiếu trả lời tổng hợp (5 dạng)'
                        : 'Phiếu trả lời'}
                    </span>
                    <p className="text-[12px] text-text-secondary">
                      {isBubbleSheetUnsupported
                        ? `Không khả dụng cho đề có câu hỏi ngoài trắc nghiệm (chọn mẫu tổng hợp).`
                        : templateCode === 'OLMS_MIXED_100'
                        ? 'Phiếu 2 cột theo từng mã đề (tối đa 100 câu): ô tô A–D cho trắc nghiệm và ô viết đáp án cho Ghép cặp, Điền, Nhập.'
                        : templateCode === 'OLMS_STANDARD_MULTI'
                        ? 'Phiếu trắc nghiệm OMR nhiều trang (40 câu/trang, tự đánh số trang) hỗ trợ đề không giới hạn số câu.'
                        : 'Phiếu trắc nghiệm tiêu chuẩn 40 câu có điểm định vị căn chỉnh ảnh quét.'}
                    </p>
                  </div>
                </label>

                {/* Answer Key */}
                <label
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors text-xs',
                    includeAnswerKey
                      ? 'border-brand bg-brand-50/20 dark:bg-brand-950/20'
                      : 'border-surface-border bg-surface hover:bg-surface-muted/30'
                  )}
                >
                  <Checkbox
                    checked={includeAnswerKey}
                    onCheckedChange={(checked) => setIncludeAnswerKey(Boolean(checked))}
                    className="mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <span className="font-semibold text-text-primary flex items-center gap-1.5">
                      <FileCheck className="size-5 text-indigo-600 dark:text-indigo-400" />
                      Bảng đáp án
                    </span>
                    <p className="text-[12px] text-text-secondary">
                      Đáp án đúng theo từng mã đề.
                    </p>
                  </div>
                </label>
              </div>

              {/* Template & Variants selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-surface-border pt-3">
                {/* Template selector */}
                <div className="space-y-1.5">
                  <label htmlFor="paper-tab-template" className="text-xs font-semibold text-text-primary">
                    Mẫu phiếu OMR:
                  </label>
                  <Select value={templateCode} onValueChange={setTemplateCode}>
                    <SelectTrigger
                      id="paper-tab-template"
                      aria-label="Mẫu phiếu OMR"
                      className="min-h-10 bg-surface-card text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem
                        value="OLMS_STANDARD_40"
                        disabled={hasNonChoiceQuestions}
                      >
                        OLMS Chuẩn 40 câu (Chỉ ABCD — Quét OMR)
                      </SelectItem>
                      <SelectItem
                        value="OLMS_STANDARD_MULTI"
                        disabled={hasNonChoiceQuestions}
                      >
                        OLMS Nhiều trang (Không giới hạn câu — Quét OMR)
                      </SelectItem>
                      <SelectItem value="OLMS_MIXED_100">
                        OLMS Tổng hợp (Tối đa 100 câu — 5 dạng)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Variants checklist */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text-primary">Mã đề áp dụng:</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleAllVariants(selectedVariantIds.length !== variants.length)
                      }
                      className="text-[12px] text-brand dark:text-brand-300 hover:underline"
                    >
                      {selectedVariantIds.length === variants.length
                        ? 'Bỏ chọn tất cả'
                        : 'Chọn tất cả'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto p-1.5 rounded border border-surface-border bg-surface-muted/20">
                    {variants.map((v) => {
                      const isChecked = selectedVariantIds.includes(v.id);
                      return (
                        <label
                          key={v.id}
                          className={cn(
                            'flex items-center gap-1.5 rounded px-2 py-1 text-xs cursor-pointer border transition-colors',
                            isChecked
                              ? 'border-brand bg-brand-50/60 dark:border-brand-400 dark:bg-brand-500/15 text-brand dark:text-brand-200 font-medium'
                              : 'border-surface-border bg-surface text-text-secondary'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => handleToggleVariant(v.id, e.target.checked)}
                            className="size-3 text-brand rounded"
                          />
                          <span className="tabular-nums">Mã {v.variant_code}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {errorMessage ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-semantic-danger/30 bg-semantic-danger-bg p-2.5 text-xs text-semantic-danger font-medium"
                >
                  <AlertCircle className="size-6 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              ) : null}

              {successBanner ? (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
                  <span>{successBanner}</span>
                </div>
              ) : null}

              {/* Submit button */}
              <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
                <Button
                  type="submit"
                  disabled={isGenerating || !canManage || !hasVariants || (!includeBooklet && !includeBubbleSheet && !includeAnswerKey)}
                  className="gap-1.5 text-xs font-semibold"
                >
                  {isGenerating ? (
                    <>
                      <Sparkles className="size-5 animate-spin" />
                      <span>Đang biên soạn tệp PDF...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="size-5" />
                      <span>Tạo tệp in PDF ({selectedVariantIds.length} mã đề)</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Generated Files List */}
      {isLoadingFiles && generatedFiles.length === 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <Skeleton className="h-5 w-64" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </CardContent>
        </Card>
      ) : generatedFiles.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="size-6 text-emerald-600 dark:text-emerald-400" />
                <span>Danh sách tệp in đã tạo sẵn sàng tải xuống</span>
              </div>
              <span className="text-xs text-text-secondary font-normal">
                {generatedFiles.length} tệp tài liệu
              </span>
            </CardTitle>
          </CardHeader>

          <CardContent>
            <div className="overflow-x-auto rounded-md border border-surface-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/60 text-text-secondary uppercase text-[11px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Loại tài liệu</th>
                    <th className="py-2.5 px-3">Mã đề thi</th>
                    <th className="py-2.5 px-3">Tên tệp</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border bg-surface">
                  {generatedFiles.map((f, idx) => {
                    const fullDownloadUrl = resolveApiMediaUrl(f.download_url);
                    const typeLabel =
                      f.type === 'BOOKLET'
                        ? 'Đề thi trắc nghiệm'
                        : f.type === 'BUBBLE_SHEET'
                        ? 'Phiếu trả lời'
                        : 'Bảng đáp án';

                    return (
                      <tr key={idx} className="hover:bg-surface-muted/30 transition-colors">
                        <td className="py-2.5 px-3 font-medium text-text-primary whitespace-nowrap">
                          <span className="flex items-center gap-1.5">
                            {f.type === 'BOOKLET' ? (
                              <FileText className="size-5 shrink-0 text-brand dark:text-brand-400" />
                            ) : f.type === 'BUBBLE_SHEET' ? (
                              <FileSpreadsheet className="size-5 shrink-0 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <FileCheck className="size-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                            )}
                            {typeLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-semibold text-text-primary whitespace-nowrap">
                          {f.variant_code ? `Mã ${f.variant_code}` : 'Chung'}
                        </td>
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <Tooltip content={f.file_name}>
                            <p className="truncate font-mono text-[12px] text-text-secondary">
                              {f.file_name}
                            </p>
                          </Tooltip>
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          <a
                            href={fullDownloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface px-2 py-1 text-[12px] font-medium text-text-primary hover:bg-surface-muted transition-colors"
                          >
                            <ExternalLink className="size-3" />
                            <span>Mở xem</span>
                          </a>
                          <a
                            href={fullDownloadUrl}
                            download={f.file_name}
                            className="inline-flex items-center gap-1 rounded bg-brand px-2 py-1 text-[12px] font-semibold text-white hover:bg-brand/90 transition-colors"
                          >
                            <Download className="size-3" />
                            <span>Tải xuống</span>
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
