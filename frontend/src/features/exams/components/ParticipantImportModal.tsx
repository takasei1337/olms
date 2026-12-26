import React, { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TruncatedText } from '@/components/ui/Tooltip';
import { ApiError } from '../../../api/client';
import { AccessibleModal } from '../../../components/ui/AccessibleModal';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import {
  commitParticipantsImportApi,
  downloadIssuedCredentialsPdfApi,
  downloadIssuedCredentialsXlsxApi,
  downloadParticipantsImportTemplateApi,
  previewParticipantsImportApi,
} from '../exams.api';
import type {
  ParticipantImportCommitResult,
  ParticipantImportPreviewResult,
} from '../types';
import { buildParticipantsCsvTemplate, downloadTextFile } from '../utils';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

interface ParticipantImportModalProps {
  isOpen: boolean;
  examId: string;
  examCode: string;
  onClose: () => void;
  onSuccess: (summary: ParticipantImportCommitResult) => void;
}

export function ParticipantImportModal({
  isOpen,
  examId,
  examCode,
  onClose,
  onSuccess,
}: ParticipantImportModalProps) {
  const fileInputId = useId();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<unknown>(null);

  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [downloadingCredentialsFormat, setDownloadingCredentialsFormat] =
    useState<'xlsx' | 'pdf' | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [previewResult, setPreviewResult] =
    useState<ParticipantImportPreviewResult | null>(null);
  const [commitResult, setCommitResult] =
    useState<ParticipantImportCommitResult | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedFile(null);
    setClientError(null);
    setApiError(null);
    setPreviewResult(null);
    setCommitResult(null);
    setCopiedCredentials(false);
  }, [isOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setClientError(null);
    setApiError(null);
    setPreviewResult(null);

    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xls')) {
      setClientError(
        'Không hỗ trợ định dạng .xls cũ. Vui lòng chuyển sang .xlsx hoặc .csv.'
      );
      setSelectedFile(null);
      return;
    }
    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.xlsx')) {
      setClientError('Vui lòng chỉ chọn tệp định dạng .csv hoặc .xlsx.');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setClientError('Dung lượng tệp vượt quá giới hạn tối đa 5MB.');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleDownloadCsvTemplate = () => {
    downloadTextFile(
      buildParticipantsCsvTemplate(),
      `mau-thi-sinh-${examCode.toLowerCase()}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadExcelTemplate = async () => {
    setClientError(null);
    setApiError(null);
    setIsDownloadingTemplate(true);
    try {
      const { blob, fileName } =
        await downloadParticipantsImportTemplateApi(examId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setApiError(err);
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handlePreviewUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);
    setApiError(null);

    if (!selectedFile) {
      setClientError('Vui lòng chọn tệp danh sách thí sinh (.csv hoặc .xlsx).');
      return;
    }

    setIsPreviewing(true);
    try {
      const res = await previewParticipantsImportApi(examId, selectedFile);
      setPreviewResult(res.data);
    } catch (err) {
      setApiError(err);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleCommitImport = async () => {
    if (!previewResult?.import_token) return;
    setClientError(null);
    setApiError(null);
    setIsCommitting(true);

    try {
      const res = await commitParticipantsImportApi(
        examId,
        previewResult.import_token
      );
      onSuccess(res.data);
      if (
        res.data.issued_credentials &&
        res.data.issued_credentials.length > 0
      ) {
        setCommitResult(res.data);
      } else {
        onClose();
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_IMPORT_TOKEN') {
        setPreviewResult(null);
      }
      setApiError(err);
    } finally {
      setIsCommitting(false);
    }
  };

  const errorMessage =
    clientError ||
    (apiError instanceof ApiError
      ? apiError.message
      : apiError
      ? 'Không thể xử lý tệp import. Vui lòng kiểm tra lại.'
      : null);

  const handleDownloadCredentialsFile = async (format: 'xlsx' | 'pdf') => {
    const creds = commitResult?.issued_credentials || [];
    if (creds.length === 0) return;
    setApiError(null);
    setDownloadingCredentialsFormat(format);
    try {
      const { blob, fileName } =
        format === 'pdf'
          ? await downloadIssuedCredentialsPdfApi(examId, creds)
          : await downloadIssuedCredentialsXlsxApi(examId, creds);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setApiError(err);
    } finally {
      setDownloadingCredentialsFormat(null);
    }
  };

  const handleCopyCredentials = async () => {
    const creds = commitResult?.issued_credentials || [];
    if (creds.length === 0) return;
    const text = creds
      .map(
        (c) =>
          `${c.student_code}\t${c.full_name}\t${c.username}\t${c.initial_password}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredentials(true);
      setTimeout(() => setCopiedCredentials(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      isBusy={isPreviewing || isCommitting}
      maxWidthClass="max-w-3xl"
      title="Import danh sách thí sinh từ CSV / XLSX"
      description="Quy trình 2 bước: tải tệp để kiểm tra hợp lệ từng dòng trước khi xác nhận ghi danh hàng loạt."
    >
      <div className="space-y-4">
        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-semantic-danger/30 bg-semantic-danger-bg px-3.5 py-2.5 text-xs text-semantic-danger"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium leading-relaxed">{errorMessage}</p>
              {apiError instanceof ApiError ? (
                <TechnicalDetails
                  code={apiError.code}
                  traceId={apiError.traceId}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {commitResult ? (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-semantic-warning/35 bg-semantic-warning-bg px-3.5 py-2.5 text-xs text-semantic-warning"
            >
              <KeyRound aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Đã ghi danh {commitResult.created_count} thí sinh — Lưu lại mật khẩu ngay
                </p>
                <p className="text-text-primary">
                  Mật khẩu tạm thời chỉ hiển thị <strong>1 lần duy nhất</strong> tại đây. Hãy sao chép hoặc tải file về trước khi đóng cửa sổ này.
                </p>
              </div>
            </div>

            <div className="max-h-64 overflow-auto rounded-lg border border-surface-border">
              <table className="w-full min-w-[560px] table-fixed text-left text-xs">
                <thead className="sticky top-0 border-b border-surface-border bg-surface-muted text-[12px] font-semibold text-text-secondary">
                  <tr>
                    <th scope="col" className="w-28 px-3 py-2 whitespace-nowrap">
                      MSSV
                    </th>
                    <th scope="col" className="px-3 py-2">
                      Họ và tên
                    </th>
                    <th scope="col" className="w-40 px-3 py-2 whitespace-nowrap">
                      Tài khoản
                    </th>
                    <th scope="col" className="w-36 px-3 py-2 whitespace-nowrap">
                      Mật khẩu
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {(commitResult.issued_credentials || []).map((cred) => (
                    <tr key={`${cred.student_code}-${cred.username}`}>
                      <td className="px-3 py-2 font-mono text-xs font-medium text-text-primary">
                        <TruncatedText as="p" text={cred.student_code} />
                      </td>
                      <td className="px-3 py-2 text-xs text-text-primary">
                        <TruncatedText as="p" text={cred.full_name} />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-text-primary">
                        <TruncatedText as="p" text={cred.username} />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-brand-700 dark:text-brand-300 whitespace-nowrap">
                        {cred.initial_password}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={downloadingCredentialsFormat !== null}
                  onClick={() => handleDownloadCredentialsFile('xlsx')}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  {downloadingCredentialsFormat === 'xlsx' ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-5 animate-spin"
                    />
                  ) : (
                    <Download aria-hidden="true" className="size-5" />
                  )}
                  <span>Tải Excel (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={downloadingCredentialsFormat !== null}
                  onClick={() => handleDownloadCredentialsFile('pdf')}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  {downloadingCredentialsFormat === 'pdf' ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-5 animate-spin"
                    />
                  ) : (
                    <Download aria-hidden="true" className="size-5" />
                  )}
                  <span>Tải PDF</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyCredentials}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  {copiedCredentials ? (
                    <Check aria-hidden="true" className="size-5 text-semantic-success" />
                  ) : (
                    <Copy aria-hidden="true" className="size-5" />
                  )}
                  <span>{copiedCredentials ? 'Đã sao chép' : 'Sao chép tất cả'}</span>
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={onClose}
                className="min-h-9 text-xs font-semibold"
              >
                Đã lưu, đóng cửa sổ
              </Button>
            </div>
          </div>
        ) : !previewResult ? (
          <form onSubmit={handlePreviewUpload} className="space-y-4">
            <div className="flex flex-col justify-between gap-2 rounded-lg border border-surface-border bg-surface-muted/35 p-3.5 text-xs sm:flex-row sm:items-center">
              <div className="space-y-0.5">
                <p className="font-semibold text-text-primary">
                  Tệp mẫu chuẩn (student_code, full_name, email)
                </p>
                <p className="text-[12px] text-text-secondary">
                  Hỗ trợ .xlsx hoặc .csv tối đa 5MB. Các cột mssv / ma_sv / ho_ten đều được nhận diện.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDownloadingTemplate}
                  onClick={handleDownloadExcelTemplate}
                  className="min-h-9 gap-1.5 text-xs font-medium"
                >
                  {isDownloadingTemplate ? (
                    <Loader2
                      aria-hidden="true"
                      className="size-5 animate-spin"
                    />
                  ) : (
                    <Download aria-hidden="true" className="size-5" />
                  )}
                  <span>Tải Excel mẫu (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDownloadCsvTemplate}
                  className="min-h-9 px-2 text-xs text-text-secondary"
                >
                  CSV
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-dashed border-surface-border bg-surface-card p-5 text-center">
              <FileSpreadsheet
                aria-hidden="true"
                className="mx-auto mb-2 size-7 text-text-secondary"
              />
              <label
                htmlFor={fileInputId}
                className="block cursor-pointer text-xs font-medium text-text-primary"
              >
                Chọn tệp danh sách thí sinh (.csv hoặc .xlsx)
              </label>
              <input
                id={fileInputId}
                type="file"
                accept=".csv,.xlsx"
                onChange={handleFileChange}
                disabled={isPreviewing}
                className="sr-only"
              />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                <label
                  htmlFor={fileInputId}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-surface-border bg-surface-muted px-3.5 py-1.5 text-xs font-medium text-text-primary transition-colors hover:bg-surface-border/40"
                >
                  Chọn tệp
                </label>
                <Tooltip
                  content={
                    selectedFile
                      ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                      : undefined
                  }
                >
                  <span className="max-w-[260px] truncate text-xs text-text-secondary">
                    {selectedFile
                      ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                      : 'Chưa chọn tệp nào'}
                  </span>
                </Tooltip>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={isPreviewing}
                className="min-h-9 text-xs font-medium"
              >
                Đóng
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPreviewing || !selectedFile}
                className="min-h-9 gap-1.5 text-xs font-semibold"
              >
                {isPreviewing ? (
                  <Loader2
                    aria-hidden="true"
                    className="size-5 animate-spin"
                  />
                ) : (
                  <Upload aria-hidden="true" className="size-5" />
                )}
                <span>Bước 1: Kiểm tra &amp; Xem trước</span>
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Summary strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-semantic-success/30 bg-semantic-success-bg px-3 py-2 text-xs">
                <p className="text-[12px] text-semantic-success">Hợp lệ</p>
                <p className="text-base font-bold tabular-nums text-semantic-success">
                  {previewResult.valid_count}
                </p>
              </div>
              <div className="rounded-lg border border-semantic-warning/35 bg-semantic-warning-bg px-3 py-2 text-xs">
                <p className="text-[12px] text-semantic-warning">Trùng lặp</p>
                <p className="text-base font-bold tabular-nums text-semantic-warning">
                  {previewResult.duplicate_count}
                </p>
              </div>
              <div className="rounded-lg border border-semantic-danger/30 bg-semantic-danger-bg px-3 py-2 text-xs">
                <p className="text-[12px] text-semantic-danger">Lỗi / Bỏ qua</p>
                <p className="text-base font-bold tabular-nums text-semantic-danger">
                  {previewResult.invalid_count}
                </p>
              </div>
            </div>

            {/* Rows preview */}
            <div className="max-h-64 overflow-auto rounded-lg border border-surface-border">
              <table className="w-full min-w-[600px] table-fixed text-left text-xs">
                <thead className="sticky top-0 border-b border-surface-border bg-surface-muted text-[12px] font-semibold text-text-secondary">
                  <tr>
                    <th scope="col" className="w-16 px-3 py-2 whitespace-nowrap">
                      Dòng
                    </th>
                    <th scope="col" className="w-32 px-3 py-2 whitespace-nowrap">
                      MSSV
                    </th>
                    <th scope="col" className="w-44 px-3 py-2 whitespace-nowrap">
                      Họ và tên
                    </th>
                    <th scope="col" className="w-24 px-3 py-2 whitespace-nowrap">
                      Kết quả
                    </th>
                    <th scope="col" className="px-3 py-2">
                      Ghi chú
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {previewResult.rows.map((row) => (
                    <tr key={`${row.row_no}-${row.student_code}`}>
                      <td className="px-3 py-2 font-mono text-[12px] tabular-nums text-text-secondary">
                        #{row.row_no}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs font-medium text-text-primary">
                        <TruncatedText as="p" text={row.student_code || '—'} />
                      </td>
                      <td className="px-3 py-2 text-xs text-text-primary">
                        <TruncatedText as="p" text={row.full_name || '—'} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {row.valid ? (
                          <Badge variant="outline" className="text-[11px] text-semantic-success border-semantic-success/40">
                            Hợp lệ
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[11px]">
                            Bỏ qua
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-[12px] text-text-secondary">
                        <TruncatedText as="p" text={row.warning || 'Sẵn sàng ghi danh'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isCommitting}
                onClick={() => {
                  setPreviewResult(null);
                  setApiError(null);
                }}
                className="min-h-9 text-xs font-medium"
              >
                Chọn lại tệp khác
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isCommitting || previewResult.valid_count === 0}
                onClick={handleCommitImport}
                className="min-h-9 gap-1.5 text-xs font-semibold"
              >
                {isCommitting ? (
                  <Loader2
                    aria-hidden="true"
                    className="size-5 animate-spin"
                  />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="size-5" />
                )}
                <span>
                  Bước 2: Xác nhận ghi danh ({previewResult.valid_count} hợp lệ)
                </span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </AccessibleModal>
  );
}
