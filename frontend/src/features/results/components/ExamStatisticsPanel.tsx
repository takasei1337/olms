import { SummaryStrip } from '@/components/ui/SummaryStrip';
import { Skeleton } from '../../../components/ui/skeleton';
import { formatExamDateTime } from '../../exams/utils';
import { cn } from '../../../lib/utils';
import type { ExamRecord } from '../../exams/types';
import type { ExamStatisticsData } from '../types';
import { formatScoreValue } from '../utils';
import { VisibilityModeBadge } from './VisibilityAndGradingBadges';

interface ExamStatisticsPanelProps {
  exam: ExamRecord;
  statistics: ExamStatisticsData | null;
  loading: boolean;
}

export function ExamStatisticsPanel({
  exam,
  statistics,
  loading,
}: ExamStatisticsPanelProps) {
  if (loading && !statistics) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    );
  }

  const participantCount = statistics?.participant_count ?? 0;
  const gradedCount = statistics?.graded_count ?? 0;
  const gradedPct =
    participantCount > 0 ? Math.round((gradedCount / participantCount) * 100) : 0;
  const avgScore = statistics?.average_score ?? null;
  const buckets = statistics?.distribution ?? [];
  const maxBucketCount = buckets.reduce((acc, b) => Math.max(acc, b.count), 0);

  return (
    <div className="space-y-4">
      <SummaryStrip items={[
        { label: 'Thí sinh', value: participantCount },
        { label: 'Đã chấm (' + gradedPct + '%)', value: gradedCount, className: 'text-semantic-success' },
        { label: 'Điểm trung bình', value: avgScore === null ? '—' : formatScoreValue(avgScore) },
      ]} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
        <span>{exam.result_published_at
          ? 'Công bố lúc ' + formatExamDateTime(exam.result_published_at)
          : 'Chưa công bố kết quả'}</span>
        <VisibilityModeBadge
          mode={exam.status === 'RESULT_PUBLISHED' || exam.status === 'ARCHIVED'
            ? exam.result_visibility_mode : 'HIDDEN'}
        />
      </div>

      <section
        aria-label="Phân bố phổ điểm"
        className="rounded-xl border border-surface-border bg-surface-card p-4 shadow-xs sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Phổ điểm</h2>
            <p className="text-xs text-text-secondary">
              Tổng hợp theo {gradedCount} bài thi đã chấm điểm trên thang {formatScoreValue(exam.total_score)}
            </p>
          </div>
          <span className="text-xs font-medium text-text-secondary">Đơn vị: số bài thi (%)</span>
        </div>

        {buckets.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-surface-border bg-surface-canvas px-4 py-8 text-center text-xs text-text-secondary">
            Chưa có dữ liệu phân bố điểm cho kỳ thi này.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-5 items-end gap-2 sm:gap-4">
            {buckets.map((bucket) => {
              const heightPct =
                maxBucketCount > 0 && bucket.count > 0
                  ? (bucket.count / maxBucketCount) * 100
                  : 0;
              const sharePct =
                gradedCount > 0 ? Math.round((bucket.count / gradedCount) * 100) : 0;

              return (
                <div
                  key={bucket.range}
                  className="flex flex-col items-center gap-2"
                  title={`Khoảng ${bucket.range}: ${bucket.count} bài (${sharePct}%)`}
                >
                  <div className="text-center font-mono text-[12px] tabular-nums text-text-secondary sm:text-xs">
                    <span className="font-semibold text-text-primary">{bucket.count}</span>
                    <span className="hidden sm:inline"> ({sharePct}%)</span>
                  </div>

                  <div className="flex h-36 w-full max-w-[84px] items-end rounded-lg border border-surface-border bg-surface-canvas p-1">
                    <div
                      className={cn(
                        'w-full rounded-md',
                        bucket.count > 0
                          ? 'bg-brand-600 dark:bg-brand-500'
                          : 'bg-surface-muted'
                      )}
                      style={{ height: bucket.count > 0 ? `${heightPct}%` : '0' }}
                    />
                  </div>

                  <span className="max-w-full break-words text-center text-[12px] font-medium tabular-nums text-text-primary sm:text-xs">
                    {bucket.range}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
