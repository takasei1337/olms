import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { _resetClientForTests, setApiBaseUrl } from '@/api/client';
import { QuestionEditorPage } from '../pages/QuestionEditorPage';

function createJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('QuestionEditorPage Canonical Lesson Topic Selection & Quick Create', () => {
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

  it('requires selecting a lesson topic, hides quick-create for non-owner teacher, and lets owner quick-create a canonical topic', async () => {
    const user = userEvent.setup();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      status: 'authenticated',
      user: {
        id: 'teacher-owner',
        username: 'gv_owner',
        full_name: 'Giảng viên Sở hữu',
        role: 'TEACHER',
        status: 'ACTIVE',
      },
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

    const topicsList: Array<Record<string, unknown>> = [];
    let createdPayload: Record<string, unknown> | undefined;

    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/question-types')) {
        return createJsonResponse(200, {
          success: true,
          data: [
            { id: 'type-sc', code: 'SINGLE_CHOICE', name: 'Trắc nghiệm một đáp án', is_active: true },
          ],
        });
      }
      if (url.includes('/subjects/sub-1/chapters')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'chap-1', subject_id: 'sub-1', name: 'Chương 1', order_no: 1 }],
        });
      }
      if (url.includes('/subjects')) {
        return createJsonResponse(200, {
          success: true,
          data: [
            { id: 'sub-1', code: 'MMT', name: 'Mạng máy tính', description: null, created_by: 'teacher-owner' },
            { id: 'sub-other', code: 'CSDL', name: 'Cơ sở dữ liệu', description: null, created_by: 'teacher-other' },
          ],
        });
      }
      if (url.includes('/chapters/chap-1/lessons')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'les-1', chapter_id: 'chap-1', name: 'Bài 1', order_no: 1 }],
        });
      }
      if (url.includes('/lessons/les-1/topics') && method === 'GET') {
        return createJsonResponse(200, { success: true, data: topicsList });
      }
      if (url.includes('/lessons/les-1/topics') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        const created = {
          id: 'topic-1',
          lesson_id: 'les-1',
          code: body.code,
          name: body.name,
          description: body.description ?? null,
          order_no: body.order_no ?? 1,
          topic_tag: body.code,
          total_questions: 0,
          active_questions: 0,
        };
        topicsList.push(created);
        return createJsonResponse(201, { success: true, data: created });
      }
      if (url.endsWith('/questions') && method === 'POST') {
        createdPayload = JSON.parse(String(init?.body || '{}'));
        return createJsonResponse(201, {
          success: true,
          data: { id: 'q-new', ...createdPayload, status: 'DRAFT' },
        });
      }
      return createJsonResponse(404, { success: false, message: 'Not found' });
    });

    render(
      <MemoryRouter initialEntries={['/questions/new?subject_id=sub-1&chapter_id=chap-1&lesson_id=les-1']}>
        <Routes>
          <Route path="/questions/new" element={<QuestionEditorPage />} />
          <Route path="/questions" element={<div>Questions List</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Bài học chưa có chủ đề chuẩn/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tạo nhanh chủ đề/i })).toBeInTheDocument();

    // Free-text input for topic_tag must not exist
    expect(screen.queryByPlaceholderText(/Ví dụ: gioihan_hamso/i)).not.toBeInTheDocument();

    // Submitting without selecting a canonical topic must fail client validation
    await user.type(screen.getByLabelText(/Nội dung câu hỏi/i), 'Câu hỏi kiểm tra chủ đề chuẩn');
    const optionInputs = screen.getAllByPlaceholderText(/Nội dung lựa chọn/i);
    for (let idx = 0; idx < optionInputs.length; idx += 1) {
      await user.type(optionInputs[idx], `Đáp án ${String.fromCharCode(65 + idx)}`);
    }
    await user.click(screen.getByRole('button', { name: /Tạo câu hỏi/i }));
    expect(await screen.findByText(/Vui lòng chọn Chủ đề từ danh sách/i)).toBeInTheDocument();
    expect(createdPayload).toBeUndefined();

    // Quick-create topic from QuestionEditorPage
    await user.click(screen.getByRole('button', { name: /Tạo nhanh chủ đề/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Tên chủ đề/i), 'Giao thức TCP/IP');
    expect(within(dialog).getByLabelText(/Mã chủ đề/i)).toHaveValue('giao_thuc_tcp_ip');
    await user.click(within(dialog).getByRole('button', { name: 'Thêm chủ đề' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Tạo câu hỏi/i }));

    await waitFor(() => {
      expect(createdPayload).toEqual(
        expect.objectContaining({
          lesson_id: 'les-1',
          topic_tag: 'giao_thuc_tcp_ip',
        })
      );
    });
  }, 15000);

  it('hides quick-create topic button when teacher does not own the selected subject', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      status: 'authenticated',
      user: {
        id: 'teacher-guest',
        username: 'gv_guest',
        full_name: 'Giảng viên Khác',
        role: 'TEACHER',
        status: 'ACTIVE',
      },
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

    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/question-types')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'type-sc', code: 'SINGLE_CHOICE', name: 'Trắc nghiệm một đáp án', is_active: true }],
        });
      }
      if (url.includes('/subjects/sub-other/chapters')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'chap-2', subject_id: 'sub-other', name: 'Chương 2', order_no: 1 }],
        });
      }
      if (url.includes('/subjects')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'sub-other', code: 'CSDL', name: 'Cơ sở dữ liệu', description: null, created_by: 'teacher-owner' }],
        });
      }
      if (url.includes('/chapters/chap-2/lessons')) {
        return createJsonResponse(200, {
          success: true,
          data: [{ id: 'les-2', chapter_id: 'chap-2', name: 'Bài 2', order_no: 1 }],
        });
      }
      if (url.includes('/lessons/les-2/topics')) {
        return createJsonResponse(200, { success: true, data: [] });
      }
      return createJsonResponse(404, { success: false });
    });

    render(
      <MemoryRouter initialEntries={['/questions/new?subject_id=sub-other&chapter_id=chap-2&lesson_id=les-2']}>
        <Routes>
          <Route path="/questions/new" element={<QuestionEditorPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Liên hệ giảng viên phụ trách môn/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tạo nhanh chủ đề/i })).not.toBeInTheDocument();
  });
});
