import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Award, BookOpen, ClipboardList, Files, History, KeyRound, LayoutDashboard,
  LogOut, Menu, Shapes, Users, X, type LucideIcon,
} from 'lucide-react';
import { Brand } from '@/components/ui/Brand';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { TruncatedText } from '@/components/ui/Tooltip';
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

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout, isLoggingOut } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const groups: Destination[][] = [
    [['/', 'Tổng quan', LayoutDashboard], ...(user.role === 'STUDENT' ? student : teaching)],
  ];
  if (user.role === 'ADMIN') groups.push(administration);
  if (user.role !== 'STUDENT') groups.push([['/account/password', 'Đổi mật khẩu', KeyRound]]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    onNavigate?.();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-5 py-6">
        <Link to="/" onClick={onNavigate} className="flex items-center text-text-primary">
          <Brand />
        </Link>
        {onNavigate ? (
          <Dialog.Close aria-label="Đóng menu điều hướng" className="rounded-md p-2 text-text-secondary hover:bg-surface-muted hover:text-text-primary">
            <X aria-hidden="true" className="size-5" />
          </Dialog.Close>
        ) : null}
      </div>
      <nav aria-label="Điều hướng chính" className="flex-1 divide-y divide-surface-border overflow-y-auto px-3 pb-4">
        {groups.map((links) => (
          <div key={links[0][0]} className="space-y-1 py-4 first:pt-0">
            {links.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                className={({ isActive }) => cn(
                  'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-600 font-semibold text-white shadow-sm'
                    : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                )}
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="space-y-3 border-t border-surface-border p-4">
        <div className="flex items-center gap-3 px-1">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-semantic-info-bg text-sm font-semibold text-brand-700 dark:bg-surface-muted dark:text-text-primary">
            {user.full_name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()}
          </span>
          <div className="min-w-0">
            <TruncatedText
              as="p"
              text={user.full_name}
              className="text-sm font-semibold text-text-primary"
            />
            <p className="text-xs text-text-secondary">{ROLE_LABELS[user.role]}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex-1 justify-start text-text-secondary hover:bg-surface-muted hover:text-text-primary"
          >
            <LogOut aria-hidden="true" />
            {isLoggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Button>
          <ThemeToggle className="size-9 shrink-0" />
        </div>
      </div>
    </>
  );
}

const sidebarClass = 'flex flex-col border-r border-surface-border bg-surface-sidebar text-text-secondary';

export function AppShell() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia?.('(min-width: 1024px)');
    const close = () => setOpen(false);
    desktop?.addEventListener('change', close);
    return () => desktop?.removeEventListener('change', close);
  }, [open]);

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Chuyển đến nội dung chính
      </a>
      <header className="flex items-center justify-between gap-3 border-b border-surface-border bg-surface-card px-4 py-3 lg:hidden">
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Mở menu điều hướng"><Menu aria-hidden="true" /></Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-surface-overlay" />
            <Dialog.Content aria-describedby={undefined} className={cn(sidebarClass, 'fixed inset-y-0 left-0 z-50 w-80 max-w-[90vw]')}>
              <Dialog.Title className="sr-only">Thanh điều hướng ứng dụng</Dialog.Title>
              <Sidebar onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Link to="/" className="flex items-center"><Brand /></Link>
        <ThemeToggle className="size-10 border-transparent shadow-none" />
      </header>
      <aside className={cn(sidebarClass, 'sticky top-0 hidden h-dvh w-60 shrink-0 lg:flex xl:w-64')}>
        <Sidebar />
      </aside>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full min-w-0 max-w-[1720px] flex-1 px-4 py-5 focus:outline-none sm:p-6 xl:p-8"
      >
        <Outlet />
      </main>
    </div>
  );
}
