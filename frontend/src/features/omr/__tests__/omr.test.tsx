import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { _resetClientForTests, setApiBaseUrl } from '../../../api/client';
import { DetectedAnswerRow } from '../components/DetectedAnswerRow';
import { ExamOmrScansTab } from '../components/ExamOmrScansTab';
import { ExamPaperTab } from '../components/ExamPaperTab';
import { OmrImageViewer } from '../components/OmrImageViewer';
import { OmrScanDetailPage } from '../pages/OmrScanDetailPage';
import {
  OmrApprovalBadge,
  OmrAssociationBadge,
  OmrDetectionBadge,
  OmrProcessingBadge,
} from '../components/OmrStatusBadges';
import {
  approveOmrScanApi,
  correctDetectedAnswerApi,
  generatePrintFilesApi,
  getOmrScansApi,
  importZipGradeCsvApi,
  resolveOmrScanApi,
  uploadOmrScansApi,
} from '../omr.api';
import type { DetectedAnswerItem, OmrScanDetail } from '../types';
import type { ExamRecord, ExamVariantSummary } from '@/features/exams/types';
import {
  formatConfidence,
  getConfidenceBadgeClass,
  resolveApiMediaUrl,
} from '../utils';

function createJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OMR Subsystem Frontend - Unit & Component Tests', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    _resetClientForTests();
    setApiBaseUrl('http://localhost:3000/api/v1');
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  // ==========================================
  // 1. Utils & URL resolution
  // ==========================================
  describe('OMR Utilities', () => {
    it('resolveApiMediaUrl correctly resolves relative paths without duplicating /api/v1', () => {
      expect(resolveApiMediaUrl('/api/v1/omr/scans/123/image?token=abc')).toBe(
        'http://localhost:3000/api/v1/omr/scans/123/image?token=abc'
      );
      expect(resolveApiMediaUrl('https://cdn.example.com/sheet.png')).toBe(
        'https://cdn.example.com/sheet.png'
      );
      expect(resolveApiMediaUrl('')).toBe('');
      expect(resolveApiMediaUrl(null)).toBe('');
    });

    it('formatConfidence formats percentages with 1 decimal place', () => {
      expect(formatConfidence(0.9856)).toBe('98.6%');
      expect(formatConfidence(1.0)).toBe('100.0%');
      expect(formatConfidence(0.5)).toBe('50.0%');
      expect(formatConfidence(undefined)).toBe('--');
      expect(formatConfidence(null)).toBe('--');
    });

    it('getConfidenceBadgeClass assigns proper colors based on threshold', () => {
      expect(getConfidenceBadgeClass(0.9)).toContain('emerald');
      expect(getConfidenceBadgeClass(0.75)).toContain('amber');
      expect(getConfidenceBadgeClass(0.4)).toContain('rose');
      expect(getConfidenceBadgeClass(null)).toContain('surface-muted');
    });
  });

  // ==========================================
  // 2. Badges Rendering
  // ==========================================
  describe('OMR Status Badges', () => {
    it('renders all processing statuses properly', () => {
      const { rerender } = render(<OmrProcessingBadge status="SUCCESS" />);
      expect(screen.getByText('Nhận dạng thành công')).toBeInTheDocument();

      rerender(<OmrProcessingBadge status="PROCESSING" />);
      expect(screen.getByText('Đang nhận dạng')).toBeInTheDocument();

      rerender(<OmrProcessingBadge status="FAILED" />);
      expect(screen.getByText('Nhận dạng thất bại')).toBeInTheDocument();

      rerender(<OmrProcessingBadge status="PENDING" />);
      expect(screen.getByText('Đang chờ xử lý')).toBeInTheDocument();
    });

    it('renders all association statuses properly', () => {
      const { rerender } = render(<OmrAssociationBadge status="LINKED" />);
      expect(screen.getByText('Đã liên kết thí sinh')).toBeInTheDocument();

      rerender(<OmrAssociationBadge status="UNLINKED" />);
      expect(screen.getByText('Chưa liên kết')).toBeInTheDocument();

      rerender(<OmrAssociationBadge status="NEEDS_REVIEW" />);
      expect(screen.getByText('Cần kiểm tra liên kết')).toBeInTheDocument();

      rerender(<OmrAssociationBadge status="CONFLICT" />);
      expect(screen.getByText('Xung đột liên kết')).toBeInTheDocument();
    });

    it('renders all approval statuses properly', () => {
      const { rerender } = render(<OmrApprovalBadge status="APPROVED" />);
      expect(screen.getByText('Đã duyệt & chấm')).toBeInTheDocument();

      rerender(<OmrApprovalBadge status="PENDING_REVIEW" />);
      expect(screen.getByText('Chờ duyệt điểm')).toBeInTheDocument();

      rerender(<OmrApprovalBadge status="REJECTED" />);
      expect(screen.getByText('Bị từ chối')).toBeInTheDocument();
    });

    it('renders detection statuses properly', () => {
      const { rerender } = render(<OmrDetectionBadge status="SELECTED" />);
      expect(screen.getByText('Đã nhận dạng đáp án')).toBeInTheDocument();

      rerender(<OmrDetectionBadge status="MULTIPLE" />);
      expect(screen.getByText('Tô nhiều ô đồng thời')).toBeInTheDocument();

      rerender(<OmrDetectionBadge status="BLANK" />);
      expect(screen.getByText('Bỏ trống câu hỏi')).toBeInTheDocument();
    });
  });

  // ==========================================
  // 3. API Client Integrations
  // ==========================================
  describe('OMR API Client Calls', () => {
    it('generatePrintFilesApi calls POST /exams/:examId/print-files with payload', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(200, {
          success: true,
          code: 'PRINT_FILES_GENERATED',
          message: 'Success',
          data: { files: [{ type: 'BOOKLET', file_name: 'test.pdf', download_url: '/download' }] },
        })
      );

      const res = await generatePrintFilesApi('exam-123', {
        include_booklet: true,
        include_bubble_sheet: true,
      });

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/exams/exam-123/print-files',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ include_booklet: true, include_bubble_sheet: true }),
        })
      );
      expect(res.data.files).toHaveLength(1);
    });

    it('getOmrScansApi builds query parameters correctly', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(200, {
          success: true,
          code: 'SCANS_LISTED',
          message: 'Success',
          data: { total: 1, page: 1, page_size: 20, total_pages: 1, data: [] },
        })
      );

      await getOmrScansApi('exam-123', {
        association_status: 'UNLINKED',
        search: 'SBD001',
        page: 2,
        page_size: 10,
      });

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/exams/exam-123/omr/scans?association_status=UNLINKED&search=SBD001&page=2&page_size=10'),
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('uploadOmrScansApi submits multipart FormData with files and template code', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(201, {
          success: true,
          code: 'SCANS_UPLOADED',
          message: 'Success',
          data: { uploaded_count: 1, processed_count: 1, errors: [], scans: [] },
        })
      );

      const fakeFile = new File(['fake content'], 'test.png', { type: 'image/png' });
      await uploadOmrScansApi('exam-123', [fakeFile], 'OLMS_STANDARD_40');

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/exams/exam-123/omr/scans',
        expect.objectContaining({
          method: 'POST',
          body: expect.any(FormData),
        })
      );
    });

    it('correctDetectedAnswerApi calls PATCH /omr/scans/:scanId/detected-answers/:id', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(200, {
          success: true,
          code: 'ANSWER_CORRECTED',
          message: 'Success',
          data: { message: 'Corrected', answer: { question_position: 1, detected_options: ['C'] } },
        })
      );

      await correctDetectedAnswerApi('scan-123', '1', {
        selected_value: 'C',
        manual_override_note: 'Teacher manual override',
      });

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/omr/scans/scan-123/detected-answers/1',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            selected_value: 'C',
            manual_override_note: 'Teacher manual override',
          }),
        })
      );
    });

    it('resolveOmrScanApi calls POST /omr/scans/:scanId/resolve', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(200, {
          success: true,
          code: 'SCAN_RESOLVED',
          message: 'Success',
          data: { id: 'scan-123', association_status: 'LINKED' } as unknown as OmrScanDetail,
        })
      );

      await resolveOmrScanApi('scan-123', {
        participant_id: 'part-1',
        variant_id: 'var-1',
        binding_note: 'Thí sinh tô mờ mã đề, đã đối chiếu danh sách',
      });

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/omr/scans/scan-123/resolve',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            participant_id: 'part-1',
            variant_id: 'var-1',
            binding_note: 'Thí sinh tô mờ mã đề, đã đối chiếu danh sách',
          }),
        })
      );
    });

    it('approveOmrScanApi calls POST /omr/scans/:scanId/approve', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(
        createJsonResponse(200, {
          success: true,
          code: 'SCAN_APPROVED',
          message: 'Success',
          data: { message: 'Approved', scan_id: 'scan-123', approval_status: 'APPROVED' },
        })
      );

      await approveOmrScanApi('scan-123');

      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/omr/scans/scan-123/approve',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({}),
        })
      );
    });

    it('importZipGradeCsvApi supports both file upload and raw CSV text', async () => {
      vi.mocked(global.fetch).mockImplementation(() =>
        Promise.resolve(
          createJsonResponse(200, {
            success: true,
            code: 'ZIPGRADE_IMPORTED',
            message: 'Success',
            data: { total_rows: 5, imported_count: 5, skipped_count: 0, errors: [] },
          })
        )
      );

      // Raw CSV text
      await importZipGradeCsvApi('exam-123', { csvText: 'ZipGradeID,QuizKey,Q1\nSV01,101,A' });
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/exams/exam-123/omr/zipgrade/import',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ csv_text: 'ZipGradeID,QuizKey,Q1\nSV01,101,A' }),
        })
      );

      // File
      const fakeCsvFile = new File(['ZipGradeID,QuizKey,Q1'], 'grades.csv', { type: 'text/csv' });
      await importZipGradeCsvApi('exam-123', { file: fakeCsvFile });
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/exams/exam-123/omr/zipgrade/import',
        expect.objectContaining({
          method: 'POST',
          body: expect.any(FormData),
        })
      );
    });
  });

  // ==========================================
  // 4. DetectedAnswerRow Component
  // ==========================================
  describe('DetectedAnswerRow Component', () => {
    const mockAnswer: DetectedAnswerItem = {
      id: 'ans-1',
      question_position: 1,
      detected_options: ['B'],
      confidence: 0.95,
      detection_status: 'SELECTED',
      manually_corrected: false,
    };

    it('renders question position, detected option and confidence score', () => {
      render(
        <DetectedAnswerRow
          answer={mockAnswer}
          canEdit={true}
          onSaveCorrection={vi.fn()}
        />
      );

      expect(screen.getByText('Câu 1:')).toBeInTheDocument();
      expect(screen.getByText('B')).toBeInTheDocument();
      expect(screen.getByText('Tin cậy: 95.0%')).toBeInTheDocument();
      expect(screen.getByText('Sửa')).toBeInTheDocument();
    });

    it('clicking Sửa opens inline choice picker and allows saving new choice', async () => {
      const user = userEvent.setup();
      const mockSave = vi.fn().mockResolvedValue(undefined);

      render(
        <DetectedAnswerRow
          answer={mockAnswer}
          canEdit={true}
          onSaveCorrection={mockSave}
        />
      );

      await user.click(screen.getByText('Sửa'));

      // Check choice options A, B, C, D exist
      expect(screen.getByText('Chọn đáp án đúng:')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'C' })).toBeInTheDocument();

      // Click C
      await user.click(screen.getByRole('button', { name: 'C' }));

      // Click Lưu đáp án
      await user.click(screen.getByRole('button', { name: /Lưu đáp án/i }));

      expect(mockSave).toHaveBeenCalledWith(
        mockAnswer,
        expect.objectContaining({
          selected_value: 'C',
        })
      );
    });

    it('displays saved manual_override_note and pre-fills it when editing again', async () => {
      const user = userEvent.setup();
      const editedAnswer: DetectedAnswerItem = {
        ...mockAnswer,
        manually_corrected: true,
        corrected_options: ['C'],
        manual_override_note: 'Kiểm thử QA sửa đáp án nhận dạng',
      };

      render(
        <DetectedAnswerRow
          answer={editedAnswer}
          canEdit={true}
          onSaveCorrection={vi.fn()}
        />
      );

      expect(screen.getByText(/Lý do sửa:/)).toBeInTheDocument();
      expect(screen.getByText(/Kiểm thử QA sửa đáp án nhận dạng/)).toBeInTheDocument();

      await user.click(screen.getByText('Sửa'));
      const noteInput = screen.getByLabelText(/Lý do \/ Ghi chú sửa đổi/i) as HTMLInputElement;
      expect(noteInput.value).toBe('Kiểm thử QA sửa đáp án nhận dạng');
    });
  });

  describe('OMR scan controls', () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation(async () => createJsonResponse(200, {
        success: true,
        data: { total: 0, page: 1, page_size: 20, total_pages: 1, data: [] },
      }));
      render(
        <MemoryRouter>
          <ExamOmrScansTab exam={{ id: 'exam-1' } as ExamRecord} variants={[]} canManage />
        </MemoryRouter>
      );
    });

    it('combines status filters and removes only the filter reset to all', async () => {
      const user = userEvent.setup();
      const select = async (label: string, option: string) => {
        await user.click(screen.getByRole('combobox', { name: `Lọc theo trạng thái ${label}` }));
        await user.click(await screen.findByRole('option', { name: option }));
      };
      const query = () => new URL(String(vi.mocked(global.fetch).mock.calls.at(-1)?.[0])).searchParams;

      await select('liên kết', 'Chưa liên kết');
      await select('nhận dạng', 'Cần kiểm tra');
      await select('duyệt', 'Chờ duyệt điểm');
      expect(query().get('association_status')).toBe('UNMATCHED');
      expect(query().get('processing_status')).toBe('NEEDS_REVIEW');
      expect(query().get('approval_status')).toBe('PENDING');
      await select('liên kết', 'Tất cả trạng thái liên kết');
      expect(query().has('association_status')).toBe(false);
      expect(query().get('processing_status')).toBe('NEEDS_REVIEW');
      expect(query().get('page')).toBe('1');
      await user.click(await screen.findByRole('button', { name: 'Xóa bộ lọc' }));
      expect(query().has('approval_status')).toBe(false);
      expect(query().has('processing_status')).toBe(false);
      expect(await screen.findByText('Chưa có bài thi OMR nào')).toBeInTheDocument();
    });

    it('closes the template menu with Escape without closing the upload dialog', async () => {
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Tải lên ảnh bài thi' }));
      const trigger = screen.getByRole('combobox', { name: /Mẫu phiếu trả lời trắc nghiệm/ });
      await waitFor(() => expect(trigger).toHaveFocus());
      await user.keyboard('{Enter}');
      expect(await screen.findByRole('listbox')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  // ==========================================
  // 5. ExamPaperTab Component
  // ==========================================
  describe('ExamPaperTab Component', () => {
    const mockExam = {
      id: 'exam-1',
      name: 'Kỳ thi Giữa kỳ',
      delivery_mode: 'PAPER',
      status: 'PUBLISHED',
    } as unknown as ExamRecord;

    const mockVariants = [
      { id: 'v1', variant_code: '101' },
      { id: 'v2', variant_code: '102' },
    ] as unknown as ExamVariantSummary[];

    it('links to variant creation when there is nothing to print', async () => {
      const onOpenVariants = vi.fn();
      render(<ExamPaperTab exam={mockExam} variants={[]} canManage onOpenVariants={onOpenVariants} />);
      await userEvent.click(screen.getByRole('button', { name: 'Mở mục Mã đề' }));
      expect(onOpenVariants).toHaveBeenCalledOnce();
      expect(screen.queryByRole('button', { name: /Tạo tệp in PDF/ })).toBeNull();
    });

    it('renders print options, template select, and variants count', () => {
      render(
        <MemoryRouter>
          <ExamPaperTab
            exam={mockExam}
            variants={mockVariants}
            canManage={true}
          />
        </MemoryRouter>
      );

      expect(screen.getByText(/Cấu hình xuất đề thi & Phiếu trả lời trắc nghiệm/i)).toBeInTheDocument();
      expect(screen.getByText(/2 mã đề thi khả dụng/i)).toBeInTheDocument();
      expect(screen.getByText(/Đề thi trắc nghiệm \(Booklet\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Phiếu trả lời OMR \(Bubble Sheet\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Bảng đáp án \(Answer Key\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Mã 101/i)).toBeInTheDocument();
      expect(screen.getByText(/Mã 102/i)).toBeInTheDocument();
    });

    it('shows warning when exam is ONLINE only', () => {
      render(
        <MemoryRouter>
          <ExamPaperTab
            exam={{ ...mockExam, delivery_mode: 'ONLINE' }}
            variants={mockVariants}
            canManage={true}
          />
        </MemoryRouter>
      );

      expect(
        screen.getByText(/Kỳ thi này hiện được thiết lập hình thức: Thi trực tuyến/i)
      ).toBeInTheDocument();
    });
  });

  // ==========================================
  // 6. OmrImageViewer & Missing Source Image
  // ==========================================
  describe('OmrImageViewer Component', () => {
    it('toggles the detected marks on the original photo and clears them on image failure', async () => {
      const user = userEvent.setup();
      render(
        <OmrImageViewer
          imageUrl="/scan.jpg"
          title="Phiếu thử"
          marks={[
            { field: 'answer', position: 1, value: 'A', x: 0.2, y: 0.4, radius: 0.01, status: 'SELECTED' },
            { field: 'answer', position: 2, value: 'B', x: 0.3, y: 0.5, radius: 0.01, status: 'AMBIGUOUS' },
          ]}
        />
      );
      const photo = screen.getByRole('img', { name: 'Phiếu thử' });
      Object.defineProperties(photo, {
        naturalWidth: { value: 900 },
        naturalHeight: { value: 1200 },
      });
      fireEvent.load(photo);
      const overlay = () => screen.queryByRole('img', { name: /Các ô máy nhận dạng/ });
      expect(overlay()).toHaveAttribute('viewBox', '0 0 900 1200');
      expect(overlay()).toHaveTextContent('Câu 2 · B · Tô mờ');
      await user.click(screen.getByRole('button', { name: 'Ẩn dấu' }));
      expect(overlay()).not.toBeInTheDocument();
      expect(photo).toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(overlay()).toBeInTheDocument();
      fireEvent.error(photo);
      expect(overlay()).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Ẩn dấu' })).not.toBeInTheDocument();
    });

    it('renders "Bản ghi nhập từ CSV không có ảnh nguồn" when hasSourceImage is false', () => {
      render(
        <OmrImageViewer
          imageUrl={null}
          hasSourceImage={false}
          isCsvImport={true}
          title="Phiếu OMR sv2026003"
        />
      );

      expect(screen.getByText('Bản ghi nhập từ CSV không có ảnh nguồn')).toBeInTheDocument();
      expect(
        screen.getByText(/Dữ liệu bài làm này được nhập trực tiếp từ tệp ZipGrade CSV/i)
      ).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('renders img element when hasSourceImage is true and valid imageUrl provided', () => {
      render(
        <OmrImageViewer
          imageUrl="/api/v1/omr/scans/123/image?token=abc"
          hasSourceImage={true}
          isCsvImport={false}
          title="Phiếu OMR sv2026001"
        />
      );

      const img = screen.getByRole('img');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute(
        'src',
        'http://localhost:3000/api/v1/omr/scans/123/image?token=abc'
      );
    });
  });

  // ==========================================
  // 7. OmrScanDetailPage Rescan Confirmation & Consistency Guards
  // ==========================================
  describe('OmrScanDetailPage Rescan Dialog & Guards', () => {
    const mockUser = {
      id: 'teacher-1',
      username: 'testa_gv',
      full_name: 'Giảng viên A',
      email: 'testa@edu.vn',
      role: 'TEACHER' as const,
      status: 'ACTIVE' as const,
    };

    beforeEach(() => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        status: 'authenticated',
        user: mockUser,
        sessionNotice: null,
        isLoggingOut: false,
        login: vi.fn(),
        logout: vi.fn(),
        clearNotice: vi.fn(),
        setNotice: vi.fn(),
        handlePasswordChanged: vi.fn(),
        updateCurrentUser: vi.fn(),
        refreshProfile: vi.fn().mockResolvedValue(mockUser),
      });
    });

    it('opens AlertDialog when rescanning with manual edits, leaves data unchanged on Cancel, and supports keep/overwrite actions', async () => {
      const user = userEvent.setup();

      const baseScan = {
        id: 'scan-1',
        exam_id: 'exam-1',
        submission_id: 'sub-1',
        has_source_image: true,
        image_url: '/api/v1/omr/scans/scan-1/image?token=tok',
        processing_status: 'PROCESSED',
        association_status: 'LINKED',
        approval_status: 'PENDING',
        observed_student_code: '202601',
        observed_variant_code: '101',
        detected_answers: [
          {
            id: 'ans-1',
            question_position: 1,
            detected_options: ['A'],
            corrected_options: ['C'],
            manually_corrected: true,
            manual_override_note: 'Sửa Q1 thành C',
            detection_status: 'SELECTED',
            confidence: 0.9,
          },
        ],
        submissions: {
          id: 'sub-1',
          status: 'SUBMITTED',
          participants: { id: 'p1', student_code: 'sv2026001', full_name_snapshot: 'Nguyễn Văn A' },
          exam_variants: { id: 'v1', variant_code: '101' },
        },
      };

      const rescanPayloads: Array<{ overwrite_manual?: boolean }> = [];

      vi.mocked(global.fetch).mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.endsWith('/exams/exam-1')) {
          return createJsonResponse(200, {
            success: true,
            data: { id: 'exam-1', name: 'Kỳ thi OMR', created_by: 'teacher-1', status: 'ENDED' },
          });
        }
        if (url.endsWith('/exams/exam-1/variants')) {
          return createJsonResponse(200, { success: true, data: [{ id: 'v1', variant_code: '101' }] });
        }
        if (url.includes('/rescan')) {
          const body = JSON.parse(String(init?.body || '{}'));
          rescanPayloads.push(body);
          return createJsonResponse(200, {
            success: true,
            data: {
              ...baseScan,
              detected_answers: [
                {
                  ...baseScan.detected_answers[0],
                  manually_corrected: !body.overwrite_manual,
                  corrected_options: body.overwrite_manual ? null : ['C'],
                  manual_override_note: body.overwrite_manual ? null : 'Sửa Q1 thành C',
                },
              ],
            },
          });
        }
        if (url.includes('/omr/scans/scan-1')) {
          return createJsonResponse(200, { success: true, data: baseScan });
        }
        return createJsonResponse(404, { success: false, message: 'Not found' });
      });

      render(
        <MemoryRouter initialEntries={['/exams/exam-1/omr/scans/scan-1']}>
          <Routes>
            <Route path="/exams/:examId/omr/scans/:scanId" element={<OmrScanDetailPage />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByText('Quét lại ảnh')).toBeInTheDocument());

      // 1. Click Rescan -> opens React AlertDialog, no POST yet
      await user.click(screen.getByRole('button', { name: /Quét lại ảnh/i }));
      expect(await screen.findByText('Xác nhận quét lại ảnh phiếu làm bài')).toBeInTheDocument();
      expect(rescanPayloads).toHaveLength(0);

      // 2. Click Hủy bỏ -> closes dialog without calling API
      await user.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
      expect(rescanPayloads).toHaveLength(0);
      expect(screen.getByText(/Đã sửa tay: 1/)).toBeInTheDocument();

      // 3. Re-open and choose "Giữ 1 câu sửa tay & quét lại" -> sends overwrite_manual: false
      await user.click(screen.getByRole('button', { name: /Quét lại ảnh/i }));
      await user.click(await screen.findByRole('button', { name: /Giữ 1 câu sửa tay/i }));
      await waitFor(() => expect(rescanPayloads).toEqual([{ overwrite_manual: false }]));
      expect(screen.getByText(/Đã sửa tay: 1/)).toBeInTheDocument();

      // 4. Re-open and choose "Quét lại & xóa sửa tay" -> sends overwrite_manual: true
      await user.click(screen.getByRole('button', { name: /Quét lại ảnh/i }));
      await user.click(await screen.findByRole('button', { name: /Quét lại & xóa sửa tay/i }));
      await waitFor(() =>
        expect(rescanPayloads).toEqual([{ overwrite_manual: false }, { overwrite_manual: true }])
      );
      expect(screen.getByText(/Đã sửa tay: 0/)).toBeInTheDocument();
    }, 15000);

    it('disables Approve button and shows alert when linked scan has missing detected_answers', async () => {
      vi.mocked(global.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/exams/exam-1')) {
          return createJsonResponse(200, {
            success: true,
            data: { id: 'exam-1', name: 'Kỳ thi OMR', created_by: 'teacher-1', status: 'ENDED' },
          });
        }
        if (url.endsWith('/exams/exam-1/variants')) {
          return createJsonResponse(200, { success: true, data: [] });
        }
        if (url.includes('/omr/scans/scan-broken')) {
          return createJsonResponse(200, {
            success: true,
            data: {
              id: 'scan-broken',
              exam_id: 'exam-1',
              submission_id: 'sub-broken',
              has_source_image: true,
              processing_status: 'PROCESSED',
              association_status: 'LINKED',
              approval_status: 'PENDING',
              data_inconsistency: 'Dữ liệu đáp án chi tiết trong CSDL đang trống.',
              detected_answers: [],
            },
          });
        }
        return createJsonResponse(404, { success: false });
      });

      render(
        <MemoryRouter initialEntries={['/exams/exam-1/omr/scans/scan-broken']}>
          <Routes>
            <Route path="/exams/:examId/omr/scans/:scanId" element={<OmrScanDetailPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByText('Phát hiện dữ liệu đáp án không đồng bộ')).toBeInTheDocument();
      const approveBtn = screen.getByRole('button', { name: /Duyệt & Chấm điểm/i });
      expect(approveBtn).toBeDisabled();
    });

    it('locks re-linking on LINKED/APPROVED scans and hides manage actions for non-owner teacher', async () => {
      vi.mocked(global.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/exams/exam-1')) {
          return createJsonResponse(200, {
            success: true,
            data: { id: 'exam-1', name: 'Kỳ thi OMR', created_by: 'teacher-1', status: 'ENDED' },
          });
        }
        if (url.endsWith('/exams/exam-1/variants')) {
          return createJsonResponse(200, { success: true, data: [{ id: 'v1', variant_code: '101' }] });
        }
        if (url.includes('/omr/scans/scan-linked')) {
          return createJsonResponse(200, {
            success: true,
            data: {
              id: 'scan-linked',
              exam_id: 'exam-1',
              submission_id: 'sub-1',
              has_source_image: true,
              processing_status: 'PROCESSED',
              association_status: 'LINKED',
              approval_status: 'APPROVED',
              observed_student_code: '202601',
              observed_variant_code: '101',
              detected_answers: [
                {
                  id: 'ans-1',
                  question_position: 1,
                  detected_options: ['A'],
                  detection_status: 'SELECTED',
                  confidence: 0.95,
                },
              ],
              submissions: {
                id: 'sub-1',
                status: 'GRADED',
                raw_score: 3.25,
                participants: { id: 'p1', student_code: 'sv2026001', full_name_snapshot: 'Nguyễn Văn A' },
                exam_variants: { id: 'v1', variant_code: '101' },
              },
            },
          });
        }
        return createJsonResponse(404, { success: false });
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/exams/exam-1/omr/scans/scan-linked']}>
          <Routes>
            <Route path="/exams/:examId/omr/scans/:scanId" element={<OmrScanDetailPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByText('Liên kết đã khóa')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Đổi liên kết/i })).not.toBeInTheDocument();
      unmount();

      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        status: 'authenticated',
        user: { ...mockUser, id: 'teacher-2' },
        sessionNotice: null,
        isLoggingOut: false,
        login: vi.fn(),
        logout: vi.fn(),
        clearNotice: vi.fn(),
        setNotice: vi.fn(),
        handlePasswordChanged: vi.fn(),
        updateCurrentUser: vi.fn(),
        refreshProfile: vi.fn(),
      });

      render(
        <MemoryRouter initialEntries={['/exams/exam-1/omr/scans/scan-linked']}>
          <Routes>
            <Route path="/exams/:examId/omr/scans/:scanId" element={<OmrScanDetailPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByText('Liên kết đã khóa')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    });
  });
});
