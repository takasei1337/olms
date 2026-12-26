import { AlertCircle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DIFFICULTY_LABELS, KIND_LABELS, type QuestionType } from '../../questions/types';
import type { Chapter, Lesson } from '../../catalog/types';
import type { MatrixDifficultySelection, MatrixRowDraft } from '../matrixHelpers';

interface ExamMatrixRowProps {
  row: MatrixRowDraft;
  number: number;
  chapters: Chapter[];
  lessons: Lesson[];
  questionTypes: QuestionType[];
  available: number | null;
  onChange: (patch: Partial<MatrixRowDraft>) => void;
  onRemove?: () => void;
}

export function ExamMatrixRow({
  row, number, chapters, lessons, questionTypes, available, onChange, onRemove,
}: ExamMatrixRowProps) {
  const insufficient = available !== null && Number(row.num_questions) > available;
  const filters = [
    {
      label: 'Chương', options: chapters, value: row.chapter_id,
      select: (value: string) => onChange({ chapter_id: value === 'ALL' ? '' : value, lesson_id: '' }),
    },
    {
      label: 'Bài học', options: lessons, value: row.lesson_id, disabled: !row.chapter_id,
      select: (value: string) => onChange({ lesson_id: value === 'ALL' ? '' : value }),
    },
    {
      label: 'Dạng câu hỏi', value: row.question_type_id,
      options: questionTypes.map(({ id, code, name }) => ({ id, name: KIND_LABELS[code] || name })),
      select: (value: string) => onChange({ question_type_id: value }),
    },
    {
      label: 'Độ khó', value: row.difficulty_level,
      options: Object.entries(DIFFICULTY_LABELS).map(([id, name]) => ({ id, name })),
      select: (value: string) => onChange({ difficulty_level: value as MatrixDifficultySelection }),
    },
  ];
  const quantities = [
    { key: 'num_questions', label: 'Số câu' },
    { key: 'score_per_question', label: 'Điểm/câu' },
    { key: 'max_questions_per_topic', label: 'Tối đa/chủ đề' },
  ] as const;

  return (
    <fieldset className="grid min-w-0 grid-cols-2 items-end gap-3 py-3 text-xs first:pt-0 last:pb-0 sm:grid-cols-4 min-[1344px]:grid-cols-[1.1fr_1fr_1.3fr_1fr_5rem_6.25rem_6rem_7rem]">
      <legend className="sr-only">Dòng ma trận {number}</legend>
      {filters.map(({ label, options, value, select, disabled }) => (
        <div key={label} className="min-w-0 space-y-1.5">
          <span className="font-medium text-text-secondary">{label}</span>
          <Select value={value || 'ALL'} onValueChange={select} disabled={disabled}>
            <SelectTrigger
              aria-label={`${label} dòng ${number}`}
              title={options.find((option) => option.id === value)?.name}
              className="min-h-10 gap-1 bg-surface-card px-2 text-left text-xs shadow-none disabled:opacity-70 [&>svg]:size-4"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tất cả</SelectItem>
              {options.map((option) => (
                <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ))}
      {quantities.map(({ key, label }) => (
        <div key={key} className="min-w-0 space-y-1.5">
          <span className="font-medium text-text-secondary" title={key === 'max_questions_per_topic' ? 'Để trống nếu không giới hạn số câu cùng chủ đề' : undefined}>
            {label}
          </span>
          <Input
            type="number"
            min={key === 'score_per_question' ? 0.1 : 1}
            step={key === 'score_per_question' ? 0.0001 : 1}
            aria-label={`${label} dòng ${number}`}
            aria-invalid={key === 'num_questions' && insufficient}
            value={row[key]}
            onChange={(event) => onChange({ [key]: event.target.value })}
            className="min-h-10 min-w-0 bg-surface-card pl-2 text-xs tabular-nums shadow-none aria-[invalid=true]:border-semantic-error aria-[invalid=true]:text-semantic-error dark:aria-[invalid=true]:text-rose-300"
          />
        </div>
      ))}
      <div className="flex items-end justify-between gap-1">
        <div className="space-y-1.5 font-medium text-text-secondary">
          <span>Có sẵn</span>
          <div className={`flex min-h-10 items-center gap-1 tabular-nums ${insufficient ? 'text-semantic-error dark:text-rose-300' : ''}`}>
            {insufficient && <AlertCircle aria-label="Không đủ câu hỏi" className="size-4" />}
            {available ?? '—'}
          </div>
        </div>
        {onRemove && (
          <Button variant="ghost" size="sm" onClick={onRemove} aria-label={`Xóa dòng ma trận ${number}`}
            className="min-h-10 w-10 p-0 text-text-secondary hover:bg-semantic-error-bg hover:text-semantic-error dark:hover:text-rose-300">
            <Trash2 aria-hidden="true" className="size-4" />
          </Button>
        )}
      </div>
    </fieldset>
  );
}
