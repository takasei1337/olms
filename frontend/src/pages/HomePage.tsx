import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Award, BookOpen, CalendarDays, ChevronRight, Clock3,
  FilePlus2, History, Users, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CampusPhoto } from '@/components/ui/CampusPhoto';
import { CopyButton } from '@/components/ui/CopyButton';
import { Skeleton } from '@/components/ui/skeleton';
import { TruncatedText } from '@/components/ui/Tooltip';
import { useAuth } from '@/features/auth/AuthContext';
import type { UserRole } from '@/features/auth/types';
import { ExamStatusBadge, ExamStatusIcon } from '@/features/exams/components/ExamStatusBadge';
import { getExamsApi } from '@/features/exams/exams.api';
import { formatExamDateTime } from '@/features/exams/utils';
import { listMyExams } from '@/features/student-exams/student-exams.api';
import type { StudentExamListItem } from '@/features/student-exams/types';
import { RoleBadge, StatusBadge } from '@/features/users/components/UserBadges';

type Shortcut = [string, string, LucideIcon, string];

const teaching: Shortcut[] = [
  ['/questions/new', 'Tạo câu hỏi', FilePlus2, 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200'],
  ['/catalog', 'Quản lý môn học', BookOpen, 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200'],
];

const shortcuts: Record<UserRole, Shortcut[]> = {
  ADMIN: [
    ...teaching,
    ['/admin/users', 'Quản lý tài khoản', Users, 'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200'],
    ['/admin/audit-logs', 'Xem nhật ký', History, 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200'],
  ],
  TEACHER: teaching,
  STUDENT: [['/my-results', 'Xem kết quả thi', Award, 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-200']],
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
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-2 pt-5 xl:px-6 xl:pt-6">
          <h2 id="exam-overview" className="text-lg font-bold tracking-tight sm:text-xl">
            {student ? 'Lịch thi của tôi' : 'Kỳ thi mới tạo'}
          </h2>
          <Link className="inline-flex min-h-7 items-center gap-1.5 text-xs font-bold text-brand-600 hover:underline dark:text-brand-200" to={destination}>
            Xem tất cả
            <ArrowRight aria-hidden="true" className="size-4" />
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
          <ul className="mx-4 divide-y divide-surface-border pb-1 sm:mx-5 xl:mx-6">
            {exams.map(exam => (
              <li key={exam.id}>
                <Link
                  to={student ? '/my-exams?q=' + encodeURIComponent(exam.code) : '/exams/' + exam.id}
                  className="group -mx-2 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-2 rounded-xl sm:gap-x-3 px-2 py-4 hover:bg-surface-canvas sm:py-4 xl:items-center xl:py-[1.375rem] xl:grid-cols-[auto_minmax(0,1fr)_auto_auto] xl:gap-x-4"
                >
                  <ExamStatusIcon status={exam.status} className="row-span-2 size-8 sm:size-10 xl:row-span-1" />
                  <div className="min-w-0 space-y-1.5">
                    <TruncatedText
                      as="p"
                      text={exam.name}
                      className="text-sm font-bold group-hover:text-semantic-info sm:text-[15px]"
                    />
                    <p className="flex flex-wrap gap-x-2 gap-y-1 text-[12px] font-medium tabular-nums text-text-secondary sm:gap-x-4 sm:text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays aria-hidden="true" className="size-3.5" />
                        {exam.status === 'IN_PROGRESS'
                          ? 'Đóng lúc ' + formatExamDateTime(exam.closes_at)
                          : 'Mở lúc ' + formatExamDateTime(exam.opens_at)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 aria-hidden="true" className="size-3.5" />
                        {exam.duration_minutes} phút
                      </span>
                    </p>
                  </div>
                  <ExamStatusBadge status={exam.status} className="justify-self-start" />
                  <ChevronRight aria-hidden="true" className="hidden size-4 text-text-muted group-hover:text-semantic-info xl:block" />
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
    <div className="mx-auto grid max-w-[80rem] grid-cols-1 gap-6 lg:grid-cols-[31%_minmax(0,1fr)] lg:gap-x-8 lg:gap-y-5">
      <section className="relative isolate min-h-64 overflow-hidden rounded-3xl bg-brand-950 text-white lg:row-span-2 lg:min-h-[25rem]">
        <div className="bg-gradient-to-b from-slate-950/80 via-slate-950/65 to-transparent px-6 pb-28 pt-7 lg:px-7 lg:pb-40 xl:px-9 xl:pt-9">
          <h1 className="font-medium text-white sm:text-lg">
            Xin chào, <span className="mt-2 block font-display text-3xl font-semibold leading-tight tracking-tight text-white xl:text-4xl xl:leading-tight">{user.full_name}</span>
          </h1>
          <Button asChild className="mt-6 min-h-11 gap-3 rounded-full bg-white px-5 text-brand-900 hover:bg-brand-50 dark:bg-white dark:text-brand-900 dark:hover:bg-brand-100">
            <Link to={student ? '/my-exams' : '/exams'}>
              {student ? 'Kỳ thi của tôi' : 'Quản lý kỳ thi'}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <CampusPhoto scene="road" />
      </section>
      <section className="min-w-0">
        <h2 className="mb-4 text-lg font-bold tracking-tight sm:text-xl">Truy cập nhanh</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] [&>*:only-child]:col-span-full xl:gap-4">
          {shortcuts[user.role].map(([to, label, Icon, tone]) => (
            <Link key={to} to={to} className={`group relative flex flex-col items-start justify-between gap-4 rounded-2xl p-4 text-sm font-bold hover:underline xl:p-5 ${tone}`}>
              <Icon aria-hidden="true" className="size-6 stroke-[1.75]" />
              {label}
              <ArrowUpRight aria-hidden="true" className="absolute right-4 top-4 size-4 opacity-70 group-hover:opacity-100" />
            </Link>
          ))}
        </div>
      </section>
      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-2">
        <ExamOverview key={user.id} student={student} />
      </div>
      <Card className="min-w-0 self-start p-5 lg:col-start-1 lg:row-start-3 xl:px-6">
        <h2 className="mb-4 text-lg font-bold tracking-tight">Tài khoản</h2>
        <dl className="space-y-3 text-xs font-medium text-text-secondary">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <dt>Tên đăng nhập</dt>
            <dd className="flex min-w-0 max-w-full items-center gap-0.5">
              <TruncatedText
                text={user.username}
                className="min-w-0 font-semibold text-text-primary"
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
  );
}
