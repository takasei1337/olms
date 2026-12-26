import { AccessibleModal } from '@/components/ui/AccessibleModal';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TruncatedText } from '@/components/ui/Tooltip';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileImage,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import React, { useState } from 'react';
import { uploadOmrScansApi } from '../omr.api';
import type { UploadScansResponse } from '../types';
import { OmrCamera } from './OmrCamera';

interface OmrUploadModalProps {
  initialMode: 'camera' | 'files';
  examId: string;
  totalQuestions: number;
  onCameraUpload: (sent: number, review: number) => void;
  onClose: () => void;
  onSuccess: (result: UploadScansResponse) => void;
}

const TEMPLATES = [
  { code: 'OLMS_STANDARD_40', label: 'OLMS Chuẩn 40 câu' },
  { code: 'OLMS_STANDARD_MULTI', label: 'OLMS Nhiều trang (40 câu/trang)' },
  { code: 'ZIPGRADE_20', label: 'ZipGrade 20 câu' },
  { code: 'ZIPGRADE_50', label: 'ZipGrade 50 câu' },
  { code: 'ZIPGRADE_100', label: 'ZipGrade 100 câu' },
];

const MAX_FILES = 50;
const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB

export function OmrUploadModal({
  initialMode,
  examId,
  totalQuestions,
  onCameraUpload,
  onClose,
  onSuccess,
}: OmrUploadModalProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [templateCode, setTemplateCode] = useState(totalQuestions > 40 ? 'OLMS_STANDARD_MULTI' : 'OLMS_STANDARD_40');
  const [cameraOpen, setCameraOpen] = useState(initialMode === 'camera');
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadScansResponse | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleClose = () => {
    if (isUploading) return;
    onClose();
  };

  const validateAndAddFiles = (newFiles: FileList | File[]) => {
    setValidationError(null);
    const valid: File[] = [];
    const errors: string[] = [];

    const fileList = Array.from(newFiles);
    if (selectedFiles.length + fileList.length > MAX_FILES) {
      setValidationError(`Tối đa chỉ tải lên ${MAX_FILES} ảnh cùng một lúc.`);
      return;
    }

    for (const file of fileList) {
      if (!file.type.startsWith('image/')) {
        errors.push(`${file.name}: Không phải định dạng ảnh hợp lệ.`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: Dung lượng vượt quá 15MB.`);
        continue;
      }
      valid.push(file);
    }

    if (errors.length > 0) {
      setValidationError(errors.slice(0, 3).join('; ') + (errors.length > 3 ? ` (+${errors.length - 3} file khác)` : ''));
    }

    if (valid.length > 0) {
      setSelectedFiles((prev) => [...prev, ...valid]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndAddFiles(e.target.files);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndAddFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setValidationError('Vui lòng chọn ít nhất 1 ảnh bài thi để tải lên.');
      return;
    }

    setIsUploading(true);
    setErrorMessage(null);
    setValidationError(null);

    try {
      const res = await uploadOmrScansApi(examId, selectedFiles, templateCode);
      setUploadResult(res.data);
      onSuccess(res.data);
    } catch (err: unknown) {
      setErrorMessage((err as Error)?.message || 'Tải lên ảnh bài thi thất bại.');
    } finally {
      setIsUploading(false);
    }
  };

  if (cameraOpen) {
    return (
      <OmrCamera
        examId={examId}
        templateCode={templateCode}
        onFinish={({ sent, review, unsent, chooseFiles }) => {
          setCameraOpen(false);
          if (sent) onCameraUpload(sent, review);
          if (unsent.length) {
            setSelectedFiles(unsent);
            setValidationError('Các ảnh chưa gửi được giữ bên dưới. Kiểm tra kết nối rồi tải lại.');
          } else if (!chooseFiles && (sent || initialMode === 'camera')) {
            handleClose();
          }
        }}
      />
    );
  }

  return (
    <AccessibleModal
      isOpen
      onClose={handleClose}
      title="Tải lên ảnh bài thi trắc nghiệm OMR"
      isBusy={isUploading}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Template Select */}
        <div className="space-y-1.5">
          <label htmlFor="omr-template-select" className="text-xs font-medium text-text-primary">
            Mẫu phiếu trả lời trắc nghiệm:
          </label>
          <Select
            value={templateCode}
            onValueChange={setTemplateCode}
            disabled={isUploading || Boolean(uploadResult)}
          >
            <SelectTrigger id="omr-template-select" className="min-h-11 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="w-[var(--radix-select-trigger-width)]">
              {TEMPLATES.map(({ code, label }) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!uploadResult && !selectedFiles.length && (
          <Button type="button" className="min-h-11 w-full" onClick={() => {
            setValidationError(null);
            setErrorMessage(null);
            setCameraOpen(true);
          }}>
            <Camera aria-hidden="true" /> Quét bằng camera
          </Button>
        )}

        {/* Dropzone */}
        {!uploadResult ? (
          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              'flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center focus-within:ring-2 focus-within:ring-ring cursor-pointer transition-colors',
              isDragOver
                ? 'border-brand bg-brand-50/30 dark:border-brand-400 dark:bg-brand-500/15'
                : 'border-surface-border bg-surface-muted/30 hover:bg-surface-muted/50'
            )}
          >
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/jpg"
              onChange={handleFileChange}
              className="sr-only"
              disabled={isUploading}
            />
            <UploadCloud aria-hidden="true" className="mb-2 size-8 text-semantic-info" />
            <span className="text-xs font-semibold">Kéo thả ảnh hoặc chọn tệp</span>
            <span className="mt-1 text-xs text-text-secondary">Tối đa 50 ảnh PNG hoặc JPEG, 15 MB mỗi ảnh</span>
          </label>
        ) : null}

        {/* Validation error */}
        {validationError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-semantic-danger/30 bg-semantic-danger-bg p-2.5 text-xs text-semantic-danger font-medium"
          >
            <AlertCircle className="size-6 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        ) : null}

        {/* Selected files preview */}
        {selectedFiles.length > 0 && !uploadResult ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-text-primary">
              <span>Đã chọn ({selectedFiles.length} tệp):</span>
              <button
                type="button"
                onClick={() => setSelectedFiles([])}
                disabled={isUploading}
                className="text-[12px] text-semantic-danger hover:underline"
              >
                Xóa tất cả
              </button>
            </div>

            <div className="max-h-48 overflow-y-auto rounded-md border border-surface-border divide-y divide-surface-border">
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between gap-2 p-2 text-xs bg-surface"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <FileImage className="size-5 text-brand dark:text-brand-400 shrink-0" />
                    <TruncatedText text={file.name} className="min-w-0 font-medium" />
                    <span className="shrink-0 text-[11px] text-text-secondary tabular-nums">
                      ({Math.round(file.size / 1024)} KB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(idx)}
                    disabled={isUploading}
                    aria-label={`Xóa ${file.name}`}
                    className="text-text-secondary hover:text-semantic-danger p-1 rounded"
                    title="Xóa tệp này"
                  >
                    <Trash2 aria-hidden="true" className="size-5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Upload success result banner */}
        {uploadResult ? (
          <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
            <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
              <span>Xử lý ảnh tải lên hoàn tất!</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
              <div>
                Tải lên thành công:{' '}
                <strong className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">
                  {uploadResult.uploaded_count}
                </strong>
              </div>
              <div>
                Nhận dạng thành công:{' '}
                <strong className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">
                  {uploadResult.processed_count ?? uploadResult.scans.filter(scan => scan.processing_status === 'PROCESSED').length}
                </strong>
              </div>
            </div>

            {uploadResult.errors && uploadResult.errors.length > 0 ? (
              <div className="mt-2 space-y-1">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Một số ảnh gặp cảnh báo / lỗi:
                </span>
                <ul className="list-disc pl-4 text-[12px] text-amber-700 dark:text-amber-300 space-y-0.5">
                  {uploadResult.errors.map((err, i) => (
                    <li key={i}>
                      {err.file_name}: {err.error}
                    </li>
                  ))}
                </ul>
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
            disabled={isUploading}
            className="text-xs"
          >
            {uploadResult ? 'Đóng' : 'Hủy'}
          </Button>

          {!uploadResult && selectedFiles.length > 0 ? (
            <Button
              type="submit"
              size="sm"
              disabled={isUploading || selectedFiles.length === 0}
              className="gap-1.5 text-xs font-semibold"
            >
              {isUploading ? (
                <>
                  <UploadCloud aria-hidden="true" className="size-5" />
                  <span>Đang tải lên và nhận dạng…</span>
                </>
              ) : (
                <>
                  <UploadCloud className="size-5" />
                  <span>Bắt đầu tải lên ({selectedFiles.length})</span>
                </>
              )}
            </Button>
          ) : uploadResult ? (
            <Button
              type="button"
              size="sm"
              onClick={handleClose}
              className="text-xs font-semibold"
            >
              Xem danh sách bài quét
            </Button>
          ) : null}
        </div>
      </form>
    </AccessibleModal>
  );
}
