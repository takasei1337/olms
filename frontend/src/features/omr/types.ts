export type OmrProcessingStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'PROCESSED'
  | 'NEEDS_REVIEW'
  | 'NEEDS_RESCAN'
  | 'REJECTED'
  | 'FAILED_RETRYABLE'
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED';

export type OmrAssociationStatus =
  | 'UNMATCHED'
  | 'UNLINKED'
  | 'LINKED'
  | 'NEEDS_REVIEW'
  | 'REJECTED'
  | 'CONFLICT';

export type OmrApprovalStatus =
  | 'PENDING'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export type OmrDetectionStatus = 'SELECTED' | 'MULTIPLE' | 'BLANK' | 'AMBIGUOUS';

export interface PrintFileItem {
  type: 'BOOKLET' | 'BUBBLE_SHEET' | 'ANSWER_KEY';
  file_name: string;
  variant_id?: string;
  variant_code?: string;
  download_url: string;
}

export interface PrintFilesResponse {
  files: PrintFileItem[];
}

export interface GeneratePrintFilesPayload {
  variant_ids?: string[];
  include_booklet?: boolean;
  include_bubble_sheet?: boolean;
  include_answer_key?: boolean;
  template_code?: string;
}

export interface CorrectionHistoryEntry {
  question_position: number;
  previous_options?: string[];
  corrected_options?: string[];
  manual_override_note?: string | null;
  corrected_by?: string | null;
  corrected_at?: string | null;
}

export interface DetectedAnswerItem {
  id?: string;
  question_position: number;
  detected_options: string[];
  fill_scores?: Record<string, number>;
  confidence?: number;
  detection_status: OmrDetectionStatus;
  manually_corrected?: boolean;
  corrected_options?: string[] | null;
  corrected_by?: string | null;
  corrected_at?: string | null;
  manual_override_note?: string | null;
  correction_history?: CorrectionHistoryEntry[];
}

export interface OmrScanSubmissionParticipant {
  id: string;
  student_code?: string;
  full_name_snapshot?: string;
  users?: {
    id: string;
    full_name: string;
    email: string;
  };
}

export interface OmrScanSubmissionVariant {
  id: string;
  variant_code: string;
}

export interface OmrScanSubmissionGrades {
  total_score?: number;
  correct_count?: number;
  wrong_count?: number;
  blank_count?: number;
  graded_at?: string;
}

export interface OmrScanSubmission {
  id: string;
  participant_id?: string;
  variant_id?: string;
  status: string;
  raw_score?: number;
  participants?: OmrScanSubmissionParticipant;
  exam_variants?: OmrScanSubmissionVariant;
  grades?: OmrScanSubmissionGrades;
}

export interface OmrScanItem {
  id: string;
  exam_id: string;
  submission_id?: string | null;
  page_no?: number;
  file_path?: string;
  checksum?: string;
  sharpness_score?: number;
  uploaded_at: string;
  created_at?: string;
  association_status: OmrAssociationStatus;
  processing_status: OmrProcessingStatus;
  approval_status: OmrApprovalStatus;
  approved_at?: string | null;
  image_revision?: number;
  observed_student_code?: string | null;
  observed_variant_code?: string | null;
  binding_at?: string | null;
  binding_note?: string | null;
  has_source_image?: boolean;
  image_url?: string | null;
  submissions?: OmrScanSubmission | null;
}

export interface OmrBubbleMark {
  x: number;
  y: number;
  radius: number;
  field: 'student_code' | 'variant_code' | 'page_number' | 'answer';
  position: number;
  value: string;
  status: Exclude<OmrDetectionStatus, 'BLANK'>;
}

export interface OmrScanDetail extends OmrScanItem {
  data_inconsistency?: string | null;
  recognition_payload?: {
    marks?: OmrBubbleMark[];
    detected_student_code?: string | null;
    detected_variant_code?: string | null;
    detected_answers?: DetectedAnswerItem[];
    metadata?: Record<string, unknown>;
  } | null;
  detected_answers: DetectedAnswerItem[];
}

export interface OmrScansListResponse {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  data: OmrScanItem[];
}

export interface OmrScansQueryParams {
  association_status?: OmrAssociationStatus | '';
  processing_status?: OmrProcessingStatus | '';
  approval_status?: OmrApprovalStatus | '';
  search?: string;
  page?: number;
  page_size?: number;
}

export interface UploadScansResponse {
  uploaded_count: number;
  processed_count: number;
  errors: Array<{
    file_name: string;
    error: string;
  }>;
  scans: OmrScanItem[];
}

export interface ZipGradeImportErrorItem {
  row: number;
  student_code?: string;
  reason: string;
}

export interface ZipGradeImportResponse {
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  errors: ZipGradeImportErrorItem[];
}

export interface ResolveScanPayload {
  student_id?: string;
  participant_id?: string;
  variant_id?: string;
  binding_note: string;
}

export interface CorrectAnswerPayload {
  selected_value: string | null;
  manual_override_note?: string;
}

export interface ApproveScanPayload {
  approval_note?: string;
}

export interface ApproveScanResponse {
  message: string;
  scan_id: string;
  submission_id: string;
  approval_status: 'APPROVED';
  grade: unknown;
}
