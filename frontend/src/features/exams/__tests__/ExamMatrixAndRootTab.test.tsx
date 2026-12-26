import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamMatrixAndRootTab } from '../components/ExamMatrixAndRootTab';
import type { ExamRecord, RootQuestionsResponse } from '../types';
import type { QuestionType } from '@/features/questions/types';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { getChaptersBySubjectApi, getLessonsByChapterApi } from '../../catalog/catalog.api';
import { getExamMatrixAvailabilityApi } from '../exams.api';

vi.mock('../../catalog/catalog.api', () => ({
  getChaptersBySubjectApi: vi.fn(),
  getLessonsByChapterApi: vi.fn(),
}));

vi.mock('../exams.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../exams.api')>();
  return {
    ...actual,
    getExamMatrixAvailabilityApi: vi.fn(),
  };
});

describe('ExamMatrixAndRootTab - Root Draft & Isolation Tests', () => {
  const mockUser = {
    id: 'user-gv-001',
    username: 'testa_gv_20261115',
    full_name: 'Giảng viên A',
    email: 'testa@edu.vn',
    role: 'TEACHER' as const,
    status: 'ACTIVE' as const,
  };

  const mockExam: ExamRecord = {
    id: 'exam-test-uuid',
    code: 'QA-OMR-DRAFT-TEST',
    name: 'Kỳ thi thử nghiệm bản nháp',
    subject_id: 'sub-001',
    form_template_id: null,
    delivery_mode: 'PAPER',
    status: 'DRAFT',
    total_questions: 40,
    duration_minutes: 60,
    opens_at: new Date().toISOString(),
    closes_at: new Date(Date.now() + 3600000).toISOString(),
    total_score: 10.0,
    result_visibility_mode: 'FULL_REVIEW',
    result_published_at: null,
    created_by: 'user-gv-001',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockQuestionTypes: QuestionType[] = [
    {
      id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
      code: 'SINGLE_CHOICE',
      name: 'Trắc nghiệm đơn',
      description: 'Chọn 1 đáp án đúng',
    },
  ];

  const mockServerRoot: RootQuestionsResponse = {
    exam_id: 'exam-test-uuid',
    has_root_variant: true,
    variant_id: 'root-variant-uuid',
    variant_code: 'ROOT',
    is_root: true,
    total_questions: 40,
    total_score: 10.0,
    items: Array.from({ length: 40 }, (_, idx) => ({
      position: idx + 1,
      question_id: `q-${idx + 1}`,
      question_version_id: `qv-${idx + 1}`,
      type_id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
      difficulty_level: 'MEDIUM' as const,
      lesson_id: 'lesson-01',
      topic_tag: 'TopicA',
      content: `Câu hỏi số ${idx + 1} từ máy chủ`,
      score: 0.25,
      option_order: { choices: [{ id: 'A' }, { id: 'B' }] },
    })),
  };

  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getChaptersBySubjectApi).mockResolvedValue({
      success: true,
      code: 'SUCCESS',
      message: 'OK',
      data: [],
      meta: null,
      timestamp: '',
      trace_id: '',
    });
    vi.mocked(getLessonsByChapterApi).mockResolvedValue({
      success: true,
      code: 'SUCCESS',
      message: 'OK',
      data: [],
      meta: null,
      timestamp: '',
      trace_id: '',
    });
    vi.mocked(getExamMatrixAvailabilityApi).mockResolvedValue({
      success: true,
      code: 'SUCCESS',
      message: 'OK',
      data: {
        exam_id: 'exam-test-uuid',
        subject_id: 'sub-001',
        total_available: 120,
        buckets: [
          {
            chapter_id: 'ch-1',
            lesson_id: 'lesson-01',
            question_type_id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
            difficulty_level: 'MEDIUM',
            count: 120,
          },
        ],
      },
      meta: null,
      timestamp: '',
      trace_id: '',
    });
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

  afterEach(() => {
    sessionStorage.clear();
  });

  it('1. Hiển thị skeleton loading khi rootData đang tải (null) và không chớp màn hình rỗng', () => {
    const { container } = render(
      <ExamMatrixAndRootTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockQuestionTypes}
        rootData={null}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    // Verify skeleton elements are present
    const skeletons = container.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBeGreaterThan(0);
    // Verify it does NOT flash "Chưa có câu hỏi nào"
    expect(screen.queryByText('Chưa có câu hỏi nào trong đề gốc.')).toBeNull();
  });

  it('uses the saved exam, not the local draft, after questions are locked', () => {
    const draftKey = `olms_exam_root_${mockUser.id}_${mockExam.id}`;
    sessionStorage.setItem(draftKey, JSON.stringify([{ content: 'Câu hỏi chưa lưu' }]));
    render(
      <ExamMatrixAndRootTab
        exam={{ ...mockExam, status: 'PUBLISHED' }}
        isDraft={false}
        questionTypes={mockQuestionTypes}
        rootData={mockServerRoot}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    expect(screen.getByText('Câu hỏi số 1 từ máy chủ')).toBeInTheDocument();
    expect(screen.queryByText('Câu hỏi chưa lưu')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu đề gốc' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Kiểm tra ma trận' })).toBeEnabled();
    expect(screen.getByText('40 câu')).toBeInTheDocument();
  });

  it('2. Khôi phục bản nháp từ sessionStorage và hiển thị banner cảnh báo bản nháp chưa lưu', () => {
    const draftKey = `olms_exam_root_${mockUser.id}_${mockExam.id}`;
    const draftItems = [
      {
        question_id: 'q-draft-1',
        type_id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
        difficulty_level: 'MEDIUM',
        lesson_id: 'lesson-01',
        topic_tag: 'TopicDraft',
        content: 'Câu hỏi nháp chưa lưu số 1',
        score: '0.25',
      },
    ];
    sessionStorage.setItem(draftKey, JSON.stringify(draftItems));

    render(
      <ExamMatrixAndRootTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockQuestionTypes}
        rootData={mockServerRoot}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    // Draft banner must be visible
    expect(
      screen.getByText(/Đang hiển thị bản nháp chưa lưu \(1 câu\)\. Dữ liệu trên máy chủ hiện có 40 câu\./)
    ).toBeInTheDocument();
    expect(screen.getByText('Câu hỏi nháp chưa lưu số 1')).toBeInTheDocument();
  });

  it('3. Bấm "Hủy bản nháp, tải từ máy chủ" xóa nháp trong sessionStorage và khôi phục dữ liệu server', async () => {
    const user = userEvent.setup();
    const draftKey = `olms_exam_root_${mockUser.id}_${mockExam.id}`;
    const draftItems = [
      {
        question_id: 'q-draft-1',
        type_id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
        difficulty_level: 'MEDIUM',
        lesson_id: 'lesson-01',
        topic_tag: 'TopicDraft',
        content: 'Câu hỏi nháp chưa lưu số 1',
        score: '0.25',
      },
    ];
    sessionStorage.setItem(draftKey, JSON.stringify(draftItems));

    render(
      <ExamMatrixAndRootTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockQuestionTypes}
        rootData={mockServerRoot}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    const cancelDraftBtn = screen.getByRole('button', { name: /Hủy bản nháp, tải từ máy chủ/ });
    expect(cancelDraftBtn).toBeInTheDocument();
    await user.click(cancelDraftBtn);

    // Draft key must be cleared from sessionStorage
    expect(sessionStorage.getItem(draftKey)).toBeNull();

    // Server data must be restored (40 questions from server)
    expect(screen.getByText('Câu hỏi số 1 từ máy chủ')).toBeInTheDocument();
    expect(
      screen.queryByText(/Đang hiển thị bản nháp chưa lưu/)
    ).toBeNull();
  });

  it('4. Cô lập bản nháp theo tài khoản (User A không thấy bản nháp của User B)', () => {
    // Draft saved by User B
    const userBOtherId = 'user-other-999';
    const draftKeyUserB = `olms_exam_root_${userBOtherId}_${mockExam.id}`;
    sessionStorage.setItem(
      draftKeyUserB,
      JSON.stringify([
        {
          question_id: 'q-b-draft',
          type_id: '02dc896b-51c3-4add-a369-40c817c9f0f5',
          difficulty_level: 'MEDIUM',
          lesson_id: null,
          topic_tag: null,
          content: 'Nháp của User B',
          score: '0.25',
        },
      ])
    );

    // Current logged in user is User A (mockUser.id = 'user-gv-001')
    render(
      <ExamMatrixAndRootTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockQuestionTypes}
        rootData={mockServerRoot}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    // User A should NOT see User B's draft banner or content
    expect(
      screen.queryByText(/Đang hiển thị bản nháp chưa lưu/)
    ).toBeNull();
    expect(screen.queryByText('Nháp của User B')).toBeNull();
    // User A should see the server root data
    expect(screen.getByText('Câu hỏi số 1 từ máy chủ')).toBeInTheDocument();
  });

  it('5. Hiển thị số câu khả dụng trong ngân hàng và nút Chia đều điểm / Tạo nhanh trên ma trận', async () => {
    const user = userEvent.setup();
    render(
      <ExamMatrixAndRootTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockQuestionTypes}
        rootData={mockServerRoot}
        onRootDataUpdated={vi.fn()}
        onMatrixRowsChanged={vi.fn()}
      />
    );

    expect(await screen.findByText(/Ngân hàng khả dụng:/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Chia đều điểm/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Tạo nhanh/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tạo nhanh/ }));
    expect(screen.getByText('Tạo nhanh ma trận từ ngân hàng hiện có')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Áp dụng mẫu/ }));
    expect(screen.getByText(/Đã tạo nhanh ma trận gồm/)).toBeInTheDocument();
  });
});
