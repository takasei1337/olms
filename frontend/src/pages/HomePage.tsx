import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BookOpen, ChevronRight, ClipboardList, FilePlus2, History, Users, type LucideIcon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/CopyButton';
import { Skeleton } from '@/components/ui/skeleton';
import { TruncatedText } from '@/components/ui/Tooltip';
import { useAuth } from '@/features/auth/AuthContext';
import type { UserRole } from '@/features/auth/types';
import { ExamStatusBadge } from '@/features/exams/components/ExamStatusBadge';
import { getExamsApi } from '@/features/exams/exams.api';
import { formatExamDateTime } from '@/features/exams/utils';
import { listMyExams } from '@/features/student-exams/student-exams.api';
import type { StudentExamListItem } from '@/features/student-exams/types';
import { RoleBadge, StatusBadge } from '@/features/users/components/UserBadges';

type Shortcut = [string, string, LucideIcon];

const teaching: Shortcut[] = [
  ['/questions/new', 'Tạo câu hỏi', FilePlus2],
  ['/catalog', 'Quản lý môn học', BookOpen],
];

const shortcuts: Record<UserRole, Shortcut[]> = {
  ADMIN: [...teaching, ['/admin/users', 'Quản lý tài khoản', Users], ['/admin/audit-logs', 'Xem nhật ký', History]],
  TEACHER: teaching,
  STUDENT: [['/my-results', 'Xem kết quả thi', Award]],
};

function ExamOverview({ student }: { student: boolean }) {
  const [exams, setExams] = useState<StudentExamListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const destination = student ? '/my-exams' : '/exams';

  useEffect(() => {
    const controller = new AbortController();
    const request = student
      ? listMyExams(controller.signal).then(items => items
          .filter(item => item.status === 'IN_PROGRESS' || item.status === 'PUBLISHED')
          .sort((a, b) =>
            Number(b.status === 'IN_PROGRESS') - Number(a.status === 'IN_PROGRESS') ||
            Date.parse(a.opens_at) - Date.parse(b.opens_at)
          )
          .slice(0, 5))
      : getExamsApi({ page_size: 5 }, controller.signal).then(response => response.data);

    request.then(items => {
      if (!controller.signal.aborted) setExams(items);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [student, attempt]);

  return (
    <section aria-labelledby="exam-overview" className="min-w-0">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-5 py-4">
          <h2 id="exam-overview" className="text-base font-semibold">
            {student ? 'Lịch thi của tôi' : 'Kỳ thi mới tạo'}
          </h2>
          <Link className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-200" to={destination}>
            Xem tất cả
          </Link>
        </div>
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
            Không tải được danh sách kỳ thi.
            <Button variant="outline" size="sm" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>
              Thử lại
            </Button>
          </div>
        ) : !exams ? (
          <div role="status" className="space-y-6 p-5">
            <span className="sr-only">Đang tải kỳ thi…</span>
            {[1, 2, 3].map(key => <Skeleton key={key} className="h-14" />)}
          </div>
        ) : exams.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-text-secondary">
            {student ? 'Chưa có kỳ thi đang diễn ra hoặc sắp mở.' : 'Chưa có kỳ thi nào.'}
          </p>
        ) : (
          <ul className="divide-y divide-surface-border">
            {exams.map(exam => (
              <li key={exam.id}>
                <Link
                  to={student ? '/my-exams?q=' + encodeURIComponent(exam.code) : '/exams/' + exam.id}
                  className="group flex flex-col items-start gap-2 rounded-lg px-5 py-4 hover:bg-surface-muted sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <TruncatedText
                      as="p"
                      text={exam.name}
                      className="text-sm font-semibold group-hover:underline"
                    />
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-text-secondary">
                      <span>{exam.status === 'IN_PROGRESS'
                        ? 'Đóng lúc ' + formatExamDateTime(exam.closes_at)
                        : 'Mở lúc ' + formatExamDateTime(exam.opens_at)}</span>
                      <span>{exam.duration_minutes} phút</span>
                    </p>
                  </div>
                  <ExamStatusBadge status={exam.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

export function HomePage() {
  const { user } = useAuth();
  if (!user) return null;
  const student = user.role === 'STUDENT';

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold sm:text-2xl">Xin chào, {user.full_name}</h1>
        <Link className={buttonVariants()} to={student ? '/my-exams' : '/exams'}>
          <ClipboardList aria-hidden="true" />
          {student ? 'Kỳ thi của tôi' : 'Quản lý kỳ thi'}
        </Link>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_20rem]">
        <ExamOverview key={user.id} student={student} />
        <div className="min-w-0 space-y-5">
          <Card className="p-2">
            <h2 className="px-3 pb-2 pt-3 text-base font-semibold">Truy cập nhanh</h2>
            {shortcuts[user.role].map(([to, label, Icon]) => (
              <Link key={to} to={to} className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium hover:bg-surface-muted">
                <Icon aria-hidden="true" className="size-5 text-brand-600 dark:text-brand-300" />
                {label}
                <ChevronRight aria-hidden="true" className="ml-auto size-4 text-text-secondary" />
              </Link>
            ))}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Tài khoản</h2>
            <dl className="space-y-3 text-xs text-text-secondary">
              <div>
                <dt>Tên đăng nhập</dt>
                <dd className="mt-1 flex min-w-0 items-center justify-between gap-2">
                  <TruncatedText
                    text={user.username}
                    className="min-w-0 font-mono text-text-primary"
                  />
                  <CopyButton value={user.username} ariaLabel="Sao chép tên đăng nhập" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt>Vai trò</dt>
                <dd><RoleBadge role={user.role} /></dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt>Trạng thái</dt>
                <dd><StatusBadge status={user.status} /></dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
