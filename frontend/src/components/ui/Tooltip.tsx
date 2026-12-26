import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface TooltipProps {
  content?: string | null;
  children: React.ReactElement<{
    onMouseEnter?: React.MouseEventHandler;
    onMouseLeave?: React.MouseEventHandler;
    onFocus?: React.FocusEventHandler;
    onBlur?: React.FocusEventHandler;
  }>;
  onlyWhenTruncated?: boolean;
  className?: string;
}

export function Tooltip({
  content,
  children,
  onlyWhenTruncated = true,
  className,
}: TooltipProps) {
  const [pos, setPos] = React.useState<{
    top: number;
    left: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const show = (el: HTMLElement) => {
    if (!content) return;
    if (
      onlyWhenTruncated &&
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1
    ) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const placement = rect.top > 72 ? 'top' : 'bottom';
    setPos({
      top: placement === 'top' ? rect.top - 8 : rect.bottom + 8,
      left: Math.min(Math.max(rect.left + rect.width / 2, 140), window.innerWidth - 140),
      placement,
    });
  };

  const hide = () => setPos(null);

  const trigger = React.cloneElement(children, {
    onMouseEnter: (e) => {
      children.props.onMouseEnter?.(e);
      show(e.currentTarget as HTMLElement);
    },
    onMouseLeave: (e) => {
      children.props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e) => {
      children.props.onFocus?.(e);
      show(e.currentTarget as HTMLElement);
    },
    onBlur: (e) => {
      children.props.onBlur?.(e);
      hide();
    },
  });

  return (
    <>
      {trigger}
      {pos && content && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="tooltip"
              style={{ top: pos.top, left: pos.left }}
              className={cn(
                'pointer-events-none fixed z-[80] max-w-xs -translate-x-1/2 rounded-md border border-surface-border bg-popover px-3 py-1.5 text-xs leading-relaxed text-popover-foreground shadow-md break-words',
                pos.placement === 'top' ? '-translate-y-full' : '',
                className
              )}
            >
              {content}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
