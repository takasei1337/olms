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
    'aria-describedby'?: string;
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
  const tooltipId = React.useId();
  const [pos, setPos] = React.useState<{
    top: number;
    left: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const isVisible = Boolean(pos && content);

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
    const halfWidth = Math.min(160, Math.max((window.innerWidth - 16) / 2, 0));
    setPos({
      top: placement === 'top' ? rect.top - 8 : rect.bottom + 8,
      left: Math.min(
        Math.max(rect.left + rect.width / 2, halfWidth + 8),
        window.innerWidth - halfWidth - 8
      ),
      placement,
    });
  };

  const hide = React.useCallback(() => setPos(null), []);

  React.useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hide();
      }
    };
    window.addEventListener('scroll', hide, { capture: true, passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', hide, { capture: true });
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isVisible, hide]);

  const describedBy = isVisible
    ? [children.props['aria-describedby'], tooltipId].filter(Boolean).join(' ')
    : children.props['aria-describedby'];

  const trigger = React.cloneElement(children, {
    'aria-describedby': describedBy,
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
      {isVisible && pos && typeof document !== 'undefined'
        ? createPortal(
            <div
              id={tooltipId}
              role="tooltip"
              style={{ top: pos.top, left: pos.left }}
              className={cn(
                'pointer-events-none fixed z-[80] max-w-[min(20rem,calc(100vw-1rem))] -translate-x-1/2 rounded-md border border-surface-border bg-popover px-3 py-1.5 text-xs leading-relaxed text-popover-foreground shadow-md break-words',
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

export interface TruncatedTextProps {
  text: string;
  as?: 'span' | 'p' | 'div' | 'h2';
  className?: string;
  tooltipContent?: string | null;
  onlyWhenTruncated?: boolean;
}

export function TruncatedText({
  text,
  as = 'span',
  className,
  tooltipContent,
  onlyWhenTruncated = true,
}: TruncatedTextProps) {
  const Tag = as;
  return (
    <Tooltip
      content={tooltipContent ?? text}
      onlyWhenTruncated={onlyWhenTruncated}
    >
      <Tag className={cn(as === 'span' ? 'block' : '', 'truncate', className)}>
        {text}
      </Tag>
    </Tooltip>
  );
}
