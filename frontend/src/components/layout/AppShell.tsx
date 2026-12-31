import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Award, BookOpen, ChevronDown, ClipboardList, Files, History, KeyRound, LayoutDashboard,
  LogOut, Menu, Shapes, Users, X, type LucideIcon,
} from 'lucide-react';
import { Brand } from '@/components/ui/Brand';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth } from '@/features/auth/AuthContext';
import { ROLE_LABELS } from '@/features/auth/types';
import { cn } from '@/lib/utils';

type Destination = [string, string, LucideIcon];

const teaching: Destination[] = [
  ['/catalog', 'Môn & Bài học', BookOpen],
  ['/questions', 'Ngân hàng câu hỏi', Files],
  ['/exams', 'Kỳ thi & Đề thi', ClipboardList],
];
const student: Destination[] = [
  ['/my-exams', 'Kỳ thi của tôi', ClipboardList],
  ['/my-results', 'Kết quả thi', Award],
];
const administration: Destination[] = [
  ['/admin/users', 'Quản lý tài khoản', Users],
  ['/admin/question-types', 'Dạng câu hỏi', Shapes],
  ['/admin/audit-logs', 'Nhật ký hệ thống', History],
];

export function AppShell() {
  const { user, logout, isLoggingOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  const primary: Destination[] = [
    ['/', 'Tổng quan', LayoutDashboard],
    ...(user.role === 'STUDENT' ? student : teaching),
  ];
  const secondary: Destination[] = user.role === 'ADMIN' ? [...administration] : [];
  if (user.role !== 'STUDENT') secondary.push(['/account/password', 'Đổi mật khẩu', KeyRound]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Chuyển đến nội dung chính
      </a>
      <header className="border-b border-surface-border bg-surface-card">
        <div className="mx-auto flex h-16 max-w-[85rem] items-center gap-3 px-4 sm:px-6 lg:h-[4.75rem] lg:gap-6 xl:gap-12 xl:px-10">
          <Link to="/" className="mr-auto flex lg:mr-0"><Brand /></Link>
          <nav aria-label="Điều hướng chính" className="mr-auto hidden h-full gap-5 lg:flex xl:gap-8">
            {primary.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) => cn(
                  'flex items-center gap-2 border-b-[3px] pt-[3px] text-sm font-semibold',
                  isActive
                    ? 'border-brand-600 text-brand-700 dark:border-brand-300 dark:text-brand-200'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                )}
              >
                <Icon aria-hidden="true" className="size-[18px] stroke-[1.8]" />
                {label}
              </NavLink>
            ))}
          </nav>
          <ThemeToggle className="size-10 shrink-0 rounded-full border-transparent bg-surface-canvas shadow-none" />
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger aria-label="Mở menu điều hướng" className="flex items-center gap-2 rounded-full lg:-ml-3 xl:-ml-7">
              <Menu className="size-10 p-2 lg:hidden" aria-hidden="true" />
              <span aria-hidden="true" className="hidden size-10 shrink-0 place-items-center rounded-full bg-amber-100 text-sm font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200 lg:grid">
                {user.full_name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()}
              </span>
              <span className="hidden max-w-40 text-left xl:block">
                <span className="block truncate text-sm font-bold">{user.full_name}</span>
                <span className="block text-xs text-text-secondary">{ROLE_LABELS[user.role]}</span>
              </span>
              <ChevronDown className="hidden size-4 text-text-secondary lg:block" aria-hidden="true" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-surface-overlay lg:bg-black/10" />
              <Dialog.Content
                aria-describedby={undefined}
                className="fixed inset-y-0 right-0 z-50 w-80 max-w-[92vw] overflow-y-auto overscroll-contain bg-surface-card p-4 shadow-lg lg:bottom-auto lg:right-[max(1.5rem,calc(50vw-41.5rem))] lg:top-[4.25rem] lg:max-h-[calc(100dvh-5rem)] lg:rounded-2xl"
              >
                <Dialog.Title className="sr-only">Thanh điều hướng ứng dụng</Dialog.Title>
                <div className="flex items-start justify-between gap-2 border-b border-surface-border pb-4 pl-3 pt-2">
                  <div className="min-w-0">
                    <Tooltip content={user.full_name}>
                      <p className="truncate text-sm font-bold">{user.full_name}</p>
                    </Tooltip>
                    <p className="mt-1 text-xs text-text-secondary">{ROLE_LABELS[user.role]}</p>
                  </div>
                  <Dialog.Close aria-label="Đóng menu điều hướng" className="rounded-md p-2 text-text-secondary hover:bg-surface-muted">
                    <X aria-hidden="true" className="size-5" />
                  </Dialog.Close>
                </div>
                <nav aria-label="Điều hướng chính">
                  {[primary, secondary].map((links, index) => links.length > 0 && (
                    <div key={links[0][0]} className={cn('space-y-1 border-b border-surface-border py-3', index === 0 && 'lg:hidden')}>
                      {links.map(([to, label, Icon]) => (
                        <NavLink
                          key={to}
                          to={to}
                          end={to === '/'}
                          onClick={() => setOpen(false)}
                          className={({ isActive }) => cn(
                            'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium',
                            isActive ? 'bg-brand-600 text-white' : 'hover:bg-surface-muted'
                          )}
                        >
                          <Icon aria-hidden="true" className="size-5 stroke-[1.75]" />
                          {label}
                        </NavLink>
                      ))}
                    </div>
                  ))}
                </nav>
                <Button variant="ghost" onClick={handleLogout} disabled={isLoggingOut} className="mt-3 w-full justify-start gap-3 px-3">
                  <LogOut aria-hidden="true" />
                  {isLoggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </Button>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[85rem] flex-1 px-4 py-5 focus:outline-none sm:p-6 xl:p-10">
        {user.role === 'ADMIN' && pathname.startsWith('/admin/') && (
          <nav aria-label="Quản trị" className="mb-6 grid grid-cols-3 gap-1 border-b border-surface-border pb-3 sm:flex sm:flex-wrap sm:gap-2">
            {administration.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => cn(
                  'inline-flex flex-col items-center gap-1.5 rounded-xl px-1 py-2.5 text-center text-xs font-semibold sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm',
                  isActive
                    ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100'
                    : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                <span className="text-balance">{label}</span>
              </NavLink>
            ))}
          </nav>
        )}
        <Outlet />
      </main>
    </div>
  );
}
