import { AccessibleModal } from '@/components/ui/AccessibleModal';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Upload,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { importZipGradeCsvApi } from '../omr.api';
import type { ZipGradeImportResponse } from '../types';

interface ZipGradeImportModalProps {
  isOpen: boolean;
  examId: string;
  onClose: () => void;
  onSuccess: (result: ZipGradeImportResponse) => void;
}

export function ZipGradeImportModal({
  isOpen,
  examId,
  onClose,
  onSuccess,
}: ZipGradeImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'FILE' | 'TEXT'>('FILE');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ZipGradeImportResponse | null>(null);

  const resetState = () => {
    setSelectedFile(null);
    setCsvText('');
    setErrorMessage(null);
    setValidationError(null);
    setImportResult(null);
    setIsSubmitting(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetState();
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValidationError(null);
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
        setValidationError('Vui lòng chọn tệp có định dạng .csv');
        return;
      }
      setSelectedFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setErrorMessage(null);

    if (mode === 'FILE' && !selectedFile) {
      setValidationError('Vui lòng chọn tệp CSV kết quả ZipGrade.');
      return;
    }
    if (mode === 'TEXT' && !csvText.trim()) {
      setValidationError('Vui lòng dán nội dung CSV kết quả.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await importZipGradeCsvApi(examId, {
        file: mode === 'FILE' ? (selectedFile || undefined) : undefined,
        csvText: mode === 'TEXT' ? csvText.trim() : undefined,
      });
      setImportResult(res.data);
      onSuccess(res.data);
    } catch (err: unknown) {
      setErrorMessage((err as Error)?.message || 'Nhập CSV ZipGrade thất bại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Nhập kết quả trắc nghiệm từ CSV ZipGrade"
      description="Nhập bảng điểm trích xuất từ ZipGrade để tự động đồng bộ bài làm và tính điểm trong OLMS."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Format Explanation Guide */}
        <div className="rounded-lg border border-surface-border bg-surface-muted/30 p-3 text-xs text-text-secondary space-y-1.5">
          <p className="font-semibold text-text-primary">Định dạng CSV tương thích:</p>
          <ul className="list-disc pl-4 space-y-0.5 text-[12px]">
            <li>
              Cột số báo danh: <code>ZipGradeID</code>, <code>StudentID</code>, <code>MSSV</code> hoặc <code>SBD</code>.
            </li>
            <li>
              Cột mã đề thi: <code>Key</code>, <code>QuizKey</code>, <code>Variant</code> hoặc <code>Mã đề</code>.
            </li>
            <li>
              Các cột câu hỏi: <code>1</code>, <code>2</code>, ... hoặc <code>Q1</code>, <code>Q2</code>... chứa đáp án (VD: <code>A</code>, <code>B</code>, <code>C</code>, <code>D</code>).
            </li>
          </ul>
        </div>

        {/* Input Mode Selector */}
        {!importResult ? (
          <div className="flex border-b border-surface-border">
            <button
              type="button"
              onClick={() => {
                setMode('FILE');
                setValidationError(null);
              }}
              className={cn(
                'flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
                mode === 'FILE'
                  ? 'border-brand text-brand dark:border-brand-400 dark:text-brand-300'
                  : 'border-transparent text-text-secondary hover:text-text-primary'
              )}
            >
              <FileSpreadsheet className="size-5" />
              <span>Tải tệp .CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('TEXT');
                setValidationError(null);
              }}
              className={cn(
                'flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
                mode === 'TEXT'
                  ? 'border-brand text-brand dark:border-brand-400 dark:text-brand-300'
                  : 'border-transparent text-text-secondary hover:text-text-primary'
              )}
            >
              <FileText className="size-5" />
              <span>Dán nội dung CSV</span>
            </button>
          </div>
        ) : null}

        {/* File Input */}
        {!importResult && mode === 'FILE' ? (
          <div className="space-y-2">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-surface-border bg-surface-muted/30 p-6 text-center cursor-pointer hover:bg-surface-muted/50 transition-colors"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <FileSpreadsheet className="size-8 text-brand dark:text-brand-400 mb-2" />
              <p className="text-xs font-semibold text-text-primary">
                {selectedFile ? selectedFile.name : 'Chọn tệp CSV từ máy tính'}
              </p>
              <p className="text-[12px] text-text-secondary mt-1">
                {selectedFile
                  ? `${Math.round(selectedFile.size / 1024)} KB - Nhấp để thay đổi`
                  : 'Chỉ chấp nhận tệp định dạng .csv'}
              </p>
            </div>
          </div>
        ) : null}

        {/* Text Input */}
        {!importResult && mode === 'TEXT' ? (
          <div className="space-y-1.5">
            <label htmlFor="csv-raw-textarea" className="text-xs font-medium text-text-primary">
              Nội dung văn bản CSV:
            </label>
            <Textarea
              id="csv-raw-textarea"
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="ZipGradeID,QuizKey,Q1,Q2,Q3,Q4&#10;SV001,101,A,B,C,D&#10;SV002,102,B,B,A,C"
              className="font-mono text-xs"
            />
          </div>
        ) : null}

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

        {/* Import Results Banner */}
        {importResult ? (
          <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
            <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
              <span>Nhập dữ liệu ZipGrade hoàn tất!</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-slate-700 dark:text-slate-300">
              <div>
                Tổng số dòng:{' '}
                <strong className="tabular-nums font-semibold text-text-primary">
                  {importResult.total_rows}
                </strong>
              </div>
              <div>
                Đã nhập thành công:{' '}
                <strong className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">
                  {importResult.imported_count}
                </strong>
              </div>
              <div>
                Bỏ qua:{' '}
                <strong className="tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                  {importResult.skipped_count}
                </strong>
              </div>
            </div>

            {importResult.errors && importResult.errors.length > 0 ? (
              <div className="mt-2 space-y-1.5 border-t border-emerald-200/60 pt-2 dark:border-emerald-900/60">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Chi tiết các dòng không thể nhập ({importResult.errors.length}):
                </span>
                <div className="max-h-36 overflow-y-auto divide-y divide-amber-200/40 rounded border border-amber-200/60 bg-amber-50/40 p-2 text-[12px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {importResult.errors.map((err, i) => (
                    <div key={i} className="py-1 flex items-center justify-between gap-2">
                      <span>
                        Dòng <strong>{err.row}</strong> (SBD: {err.student_code || 'Không có'}):
                      </span>
                      <span className="truncate max-w-[280px]" title={err.reason}>
                        {err.reason}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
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

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            disabled={isSubmitting}
            className="text-xs"
          >
            {importResult ? 'Đóng' : 'Hủy'}
          </Button>

          {!importResult ? (
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="gap-1.5 text-xs font-semibold"
            >
              <Upload className="size-5" />
              <span>{isSubmitting ? 'Đang xử lý...' : 'Nhập dữ liệu ZipGrade'}</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={handleClose}
              className="text-xs font-semibold"
            >
              Xem danh sách bài thi
            </Button>
          )}
        </div>
      </form>
    </AccessibleModal>
  );
}
