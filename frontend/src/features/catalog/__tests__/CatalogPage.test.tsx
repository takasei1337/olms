import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { _resetClientForTests, setApiBaseUrl } from '@/api/client';
import { CatalogPage } from '../pages/CatalogPage';

function createJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('CatalogPage Subject Counter Sync', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    _resetClientForTests();
    setApiBaseUrl('http://localhost:3000/api/v1');
    global.fetch = vi.fn();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      status: 'authenticated',
      user: {
        id: 'admin-1',
        username: 'admin',
        full_name: 'OLMS ADMIN',
        role: 'ADMIN',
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
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('updates the Môn học count badge immediately when adding or deleting a subject from an empty catalog', async () => {
    const user = userEvent.setup();

    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/subjects') && method === 'GET') {
        return createJsonResponse(200, {
          success: true,
          data: [],
          meta: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
        });
      }
      if (url.endsWith('/subjects') && method === 'POST') {
        return createJsonResponse(201, {
          success: true,
          data: {
            id: 'sub-mmt',
            code: 'MMT',
            name: 'Mạng máy tính',
            description: 'Môn học về mạng máy tính',
            created_by: 'admin-1',
          },
        });
      }
      if (url.includes('/chapters')) {
        return createJsonResponse(200, { success: true, data: [] });
      }
      if (url.endsWith('/subjects/sub-mmt') && method === 'DELETE') {
        return createJsonResponse(200, { success: true, data: {} });
      }
      return createJsonResponse(404, { success: false, message: 'Not found' });
    });

    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <Routes>
          <Route path="/catalog" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Chưa có môn học nào/i)).toBeInTheDocument();
    const subjectHeading = screen.getByText('Môn học').closest('[class*="font-bold"]');
    expect(subjectHeading).toHaveTextContent('Môn học0');

    await user.click(screen.getByRole('button', { name: /Thêm môn học/i }));
    const addDialog = await screen.findByRole('dialog');
    await user.type(within(addDialog).getByLabelText(/Mã môn học/i), 'MMT');
    await user.type(within(addDialog).getByLabelText(/Tên môn học/i), 'Mạng máy tính');
    await user.click(within(addDialog).getByRole('button', { name: 'Thêm môn học' }));

    await waitFor(() => {
      expect(screen.getByText('MMT')).toBeInTheDocument();
      expect(subjectHeading).toHaveTextContent('Môn học1');
    });

    await user.click(screen.getByRole('button', { name: 'Thao tác với môn học Mạng máy tính' }));
    await user.click(await screen.findByText('Xóa môn học'));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận xóa' }));

    await waitFor(() => {
      expect(subjectHeading).toHaveTextContent('Môn học0');
    });
  });
});
