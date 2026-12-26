import * as React from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  showTime?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  'aria-invalid'?: boolean;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const pad2 = (n: number) => String(n).padStart(2, '0');

function parseValue(value: string, showTime: boolean) {
  if (!value) return null;
  const [datePart, timePart] = value.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return null;
  let hh = 0;
  let mm = 0;
  if (showTime && timePart) {
    const [hStr, mStr] = timePart.split(':');
    hh = Math.min(23, Math.max(0, Number(hStr) || 0));
    mm = Math.min(59, Math.max(0, Number(mStr) || 0));
  }
  return { year: y, month: m - 1, day: d, hour: hh, minute: mm };
}

function formatIso(year: number, month: number, day: number, showTime: boolean, hour: number, minute: number) {
  const base = `${year}-${pad2(month + 1)}-${pad2(day)}`;
  return showTime ? `${base}T${pad2(hour)}:${pad2(minute)}` : base;
}

function formatDisplay(value: string, showTime: boolean) {
  const parsed = parseValue(value, showTime);
  if (!parsed) return '';
  const dateStr = `${pad2(parsed.day)}/${pad2(parsed.month + 1)}/${parsed.year}`;
  return showTime ? `${dateStr} ${pad2(parsed.hour)}:${pad2(parsed.minute)}` : dateStr;
}

export function DatePicker({
  id,
  value,
  onChange,
  showTime = false,
  disabled = false,
  placeholder,
  className,
  'aria-invalid': ariaInvalid,
}: DatePickerProps) {
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const parsed = parseValue(value, showTime);
  const today = new Date();
  const [viewYear, setViewYear] = React.useState(parsed?.year ?? today.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(parsed?.month ?? today.getMonth());

  React.useEffect(() => {
    if (open) {
      const target = parseValue(value, showTime);
      if (target) {
        setViewYear(target.year);
        setViewMonth(target.month);
      }
    }
  }, [open, value, showTime]);

  const updatePosition = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popoverHeight = showTime ? 380 : 332;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popoverHeight || spaceBelow >= rect.top
      ? rect.bottom + 6
      : Math.max(8, rect.top - popoverHeight - 6);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - 304);
    setCoords({ top, left });
  }, [showTime]);

  React.useEffect(() => {
    if (!open) return;
    updatePosition();
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, updatePosition]);

  const firstDay = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const cells: Array<{ year: number; month: number; day: number; outside: boolean }> = [];
  for (let i = startOffset - 1; i >= 0; i--) {
    const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    cells.push({ year: prevYear, month: prevMonth, day: daysInPrevMonth - i, outside: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ year: viewYear, month: viewMonth, day: d, outside: false });
  }
  while (cells.length < 42) {
    const nextDay = cells.length - (startOffset + daysInMonth) + 1;
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    cells.push({ year: nextYear, month: nextMonth, day: nextDay, outside: true });
  }

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const selectDate = (y: number, m: number, d: number) => {
    const hour = parsed?.hour ?? 0;
    const minute = parsed?.minute ?? 0;
    onChange(formatIso(y, m, d, showTime, hour, minute));
    if (!showTime) setOpen(false);
  };

  const updateTime = (nextHour: number, nextMinute: number) => {
    const base = parsed ?? {
      year: today.getFullYear(),
      month: today.getMonth(),
      day: today.getDate(),
      hour: 0,
      minute: 0,
    };
    onChange(
      formatIso(
        base.year,
        base.month,
        base.day,
        true,
        Math.min(23, Math.max(0, nextHour)),
        Math.min(59, Math.max(0, nextMinute))
      )
    );
  };

  const displayText = formatDisplay(value, showTime);
  const fallbackPlaceholder = placeholder ?? (showTime ? 'dd/mm/yyyy --:--' : 'dd/mm/yyyy');

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          'flex min-h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-surface-card px-3.5 py-2 text-left text-xs tabular-nums shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          displayText ? 'text-text-primary' : 'text-text-secondary',
          className
        )}
      >
        <span className="truncate">{displayText || fallbackPlaceholder}</span>
        <Calendar aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="Chọn ngày"
              style={{ top: coords.top, left: coords.left }}
              className="fixed z-[80] w-[296px] rounded-lg border border-surface-border bg-popover p-3 text-popover-foreground shadow-lg"
            >
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Tháng trước"
                  className="inline-flex size-8 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                </button>
                <span className="text-xs font-semibold text-text-primary">
                  Tháng {viewMonth + 1}, {viewYear}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Tháng sau"
                  className="inline-flex size-8 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
                >
                  <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-text-secondary">
                {WEEKDAYS.map((day) => (
                  <span key={day} className="py-1">
                    {day}
                  </span>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
                {cells.map((cell) => {
                  const isSelected =
                    parsed &&
                    parsed.year === cell.year &&
                    parsed.month === cell.month &&
                    parsed.day === cell.day;
                  const isToday =
                    today.getFullYear() === cell.year &&
                    today.getMonth() === cell.month &&
                    today.getDate() === cell.day;

                  return (
                    <button
                      key={`${cell.year}-${cell.month}-${cell.day}`}
                      type="button"
                      onClick={() => selectDate(cell.year, cell.month, cell.day)}
                      className={cn(
                        'flex h-8 w-full items-center justify-center rounded-md transition-colors',
                        isSelected
                          ? 'bg-brand-600 font-semibold text-white hover:bg-brand-700'
                          : isToday
                            ? 'border border-brand-500/60 font-semibold text-brand-600 hover:bg-surface-muted dark:text-brand-300'
                            : cell.outside
                              ? 'text-text-muted/50 hover:bg-surface-muted/60'
                              : 'text-text-primary hover:bg-surface-muted'
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {showTime ? (
                <div className="mt-2.5 flex items-center justify-between border-t border-surface-border pt-2.5 text-xs">
                  <span className="font-medium text-text-secondary">Giờ:</span>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      aria-label="Giờ"
                      value={pad2(parsed?.hour ?? 0)}
                      onChange={(e) => updateTime(Number(e.target.value), parsed?.minute ?? 0)}
                      className="h-8 w-14 rounded-md border border-surface-border bg-surface-card text-center text-xs text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                    <span className="font-semibold text-text-secondary">:</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      aria-label="Phút"
                      value={pad2(parsed?.minute ?? 0)}
                      onChange={(e) => updateTime(parsed?.hour ?? 0, Number(e.target.value))}
                      className="h-8 w-14 rounded-md border border-surface-border bg-surface-card text-center text-xs text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  </div>
                </div>
              ) : null}

              <div className="mt-2.5 flex items-center justify-between border-t border-surface-border pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="rounded px-2 py-1 font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
                >
                  Xóa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    selectDate(today.getFullYear(), today.getMonth(), today.getDate());
                    setViewYear(today.getFullYear());
                    setViewMonth(today.getMonth());
                  }}
                  className="rounded px-2 py-1 font-semibold text-brand-600 transition-colors hover:bg-semantic-info-bg dark:text-brand-300"
                >
                  Hôm nay
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
