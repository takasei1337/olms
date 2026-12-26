import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamGenerateTab } from '../components/ExamGenerateTab';
import { getGradingRulesApi } from '../exams.api';
import type { ExamRecord } from '../types';
import type { QuestionType } from '@/features/questions/types';

vi.mock('../exams.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../exams.api')>();
  return {
    ...actual,
    getGradingRulesApi: vi.fn(),
  };
});

describe('ExamGenerateTab - MULTI_CHOICE unsafe partial credit warning', () => {
  const mockExam: ExamRecord = {
    id: 'exam-gen-test',
    code: 'IT4409-GK',
    name: 'Giữa kỳ IT4409',
    subject_id: 'sub-001',
    form_template_id: null,
    delivery_mode: 'ONLINE',
    status: 'DRAFT',
    total_questions: 40,
    duration_minutes: 60,
    opens_at: new Date().toISOString(),
    closes_at: new Date(Date.now() + 3600000).toISOString(),
    total_score: 10,
    result_visibility_mode: 'FULL_REVIEW',
    result_published_at: null,
    created_by: 'user-gv-001',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockTypes: QuestionType[] = [
    {
      id: 'qt-multi',
      code: 'MULTI_CHOICE',
      name: 'Trắc nghiệm nhiều đáp án',
      description: '',
    },
  ];

  beforeEach(() => {
    sessionStorage.clear();
  });

  it('hiển thị cảnh báo khi MULTI_CHOICE dùng PARTIAL_CREDIT và tắt Trừ tỷ lệ chọn sai, và ẩn khi bật lại', async () => {
    const user = userEvent.setup();
    vi.mocked(getGradingRulesApi).mockResolvedValue({
      success: true,
      code: 'SUCCESS',
      message: 'OK',
      data: [
        {
          question_type_id: 'qt-multi',
          scoring_mode: 'PARTIAL_CREDIT',
          penalty_for_wrong: false,
          case_sensitive: false,
          rounding_precision: 2,
          rounding_rule: 'ROUND_HALF_UP',
          allow_negative_marking: false,
        },
      ],
      meta: null,
      timestamp: '',
      trace_id: '',
    });

    render(
      <ExamGenerateTab
        exam={mockExam}
        isDraft={true}
        questionTypes={mockTypes}
        matrixRows={[]}
        rootData={null}
        variants={[]}
        onGeneratedSuccess={vi.fn()}
      />
    );

    expect(
      await screen.findByText(
        'Cảnh báo lỗ hổng chấm điểm (Trắc nghiệm nhiều đáp án)'
      )
    ).toBeInTheDocument();

    const fixBtn = screen.getByRole('button', {
      name: 'Bật lại Trừ tỷ lệ chọn sai',
    });
    await user.click(fixBtn);

    expect(
      screen.queryByText(
        'Cảnh báo lỗ hổng chấm điểm (Trắc nghiệm nhiều đáp án)'
      )
    ).toBeNull();
  });
});
