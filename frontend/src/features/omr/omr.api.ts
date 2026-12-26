import { apiRequest, type ApiEnvelope } from '@/api/client';
import type {
  ApproveScanPayload,
  ApproveScanResponse,
  CorrectAnswerPayload,
  DetectedAnswerItem,
  GeneratePrintFilesPayload,
  OmrScanDetail,
  OmrScansListResponse,
  OmrScansQueryParams,
  PrintFilesResponse,
  ResolveScanPayload,
  UploadScansResponse,
  ZipGradeImportResponse,
} from './types';

/**
 * 1. Generate exam print files (booklets, bubble sheets, answer keys).
 */
export async function generatePrintFilesApi(
  examId: string,
  payload: GeneratePrintFilesPayload = {},
  signal?: AbortSignal
): Promise<ApiEnvelope<PrintFilesResponse>> {
  return apiRequest<PrintFilesResponse>(
    `/exams/${encodeURIComponent(examId)}/print-files`,
    {
      method: 'POST',
      body: payload,
      signal,
    }
  );
}

/**
 * 1a. List previously generated print files stored for an exam.
 */
export async function getPrintFilesApi(
  examId: string,
  signal?: AbortSignal
): Promise<ApiEnvelope<{ exam_id: string; files: PrintFilesResponse['files'] }>> {
  return apiRequest<{ exam_id: string; files: PrintFilesResponse['files'] }>(
    `/exams/${encodeURIComponent(examId)}/print-files`,
    {
      method: 'GET',
      signal,
    }
  );
}

export interface FormTemplateItem {
  id: string;
  code: string;
  name: string;
  num_questions?: number;
  is_active?: boolean;
}

/**
 * 1b. Get available OMR form templates.
 */
export async function getOmrTemplatesApi(
  signal?: AbortSignal
): Promise<ApiEnvelope<FormTemplateItem[]>> {
  return apiRequest<FormTemplateItem[]>('/omr/templates', {
    method: 'GET',
    signal,
  });
}

/**
 * 2. List OMR scan images for an exam.
 */
export async function getOmrScansApi(
  examId: string,
  params: OmrScansQueryParams = {},
  signal?: AbortSignal
): Promise<ApiEnvelope<OmrScansListResponse>> {
  return apiRequest<OmrScansListResponse>(
    `/exams/${encodeURIComponent(examId)}/omr/scans`,
    {
      method: 'GET',
      query: {
        association_status: params.association_status || undefined,
        processing_status: params.processing_status || undefined,
        approval_status: params.approval_status || undefined,
        search: params.search?.trim() || undefined,
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
      },
      signal,
    }
  );
}

/**
 * 3. Upload OMR scan images (up to 50 files, 15MB each).
 */
export async function uploadOmrScansApi(
  examId: string,
  files: File[],
  templateCode: string = 'OLMS_STANDARD_40',
  signal?: AbortSignal,
  options?: { asyncProcess?: boolean }
): Promise<ApiEnvelope<UploadScansResponse>> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  formData.append('template_code', templateCode);
  if (options?.asyncProcess) {
    formData.append('async_process', 'true');
  }

  return apiRequest<UploadScansResponse>(
    `/exams/${encodeURIComponent(examId)}/omr/scans`,
    {
      method: 'POST',
      body: formData,
      signal,
    }
  );
}

/**
 * 4. Get detail of a single scan image.
 */
export async function getOmrScanDetailApi(
  scanId: string,
  signal?: AbortSignal
): Promise<ApiEnvelope<OmrScanDetail>> {
  return apiRequest<OmrScanDetail>(
    `/omr/scans/${encodeURIComponent(scanId)}`,
    {
      method: 'GET',
      signal,
    }
  );
}

/**
 * 5. Re-trigger OMR recognition on an existing scan.
 */
export async function rescanOmrScanApi(
  scanId: string,
  options: { force?: boolean; overwrite_manual?: boolean; templateCode?: string } = {},
  signal?: AbortSignal
): Promise<ApiEnvelope<OmrScanDetail>> {
  return apiRequest<OmrScanDetail>(
    `/omr/scans/${encodeURIComponent(scanId)}/rescan`,
    {
      method: 'POST',
      body: options,
      signal,
    }
  );
}

/**
 * 6. Manually correct a detected answer.
 */
export async function correctDetectedAnswerApi(
  scanId: string,
  answerIdOrPos: string | number,
  payload: CorrectAnswerPayload,
  signal?: AbortSignal
): Promise<ApiEnvelope<{ message: string; answer: DetectedAnswerItem }>> {
  return apiRequest<{ message: string; answer: DetectedAnswerItem }>(
    `/omr/scans/${encodeURIComponent(scanId)}/detected-answers/${encodeURIComponent(String(answerIdOrPos))}`,
    {
      method: 'PATCH',
      body: payload,
      signal,
    }
  );
}

/**
 * 7. Resolve candidate identity and link scan image to a participant submission.
 */
export async function resolveOmrScanApi(
  scanId: string,
  payload: ResolveScanPayload,
  signal?: AbortSignal
): Promise<ApiEnvelope<OmrScanDetail>> {
  return apiRequest<OmrScanDetail>(
    `/omr/scans/${encodeURIComponent(scanId)}/resolve`,
    {
      method: 'POST',
      body: payload,
      signal,
    }
  );
}

/**
 * 8. Approve scan and trigger final grading.
 */
export async function approveOmrScanApi(
  scanId: string,
  payload: ApproveScanPayload = {},
  signal?: AbortSignal
): Promise<ApiEnvelope<ApproveScanResponse>> {
  return apiRequest<ApproveScanResponse>(
    `/omr/scans/${encodeURIComponent(scanId)}/approve`,
    {
      method: 'POST',
      body: payload,
      signal,
    }
  );
}

/**
 * 9. Import ZipGrade CSV file or raw CSV text.
 */
export async function importZipGradeCsvApi(
  examId: string,
  input: { file?: File; csvText?: string },
  signal?: AbortSignal
): Promise<ApiEnvelope<ZipGradeImportResponse>> {
  if (input.file) {
    const formData = new FormData();
    formData.append('file', input.file);
    return apiRequest<ZipGradeImportResponse>(
      `/exams/${encodeURIComponent(examId)}/omr/zipgrade/import`,
      {
        method: 'POST',
        body: formData,
        signal,
      }
    );
  }

  return apiRequest<ZipGradeImportResponse>(
    `/exams/${encodeURIComponent(examId)}/omr/zipgrade/import`,
    {
      method: 'POST',
      body: { csv_text: input.csvText || '' },
      signal,
    }
  );
}
