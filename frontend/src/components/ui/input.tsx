import * as React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

const baseInputClass =
  'flex min-h-10 h-auto w-full rounded-lg border border-input bg-surface-input px-3 py-2 text-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 dark:bg-surface-input';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, readOnly, disabled, ...props }, ref) => {
    const innerRef = React.useRef<HTMLInputElement | null>(null);

    const setRef = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    const handleStep = (direction: 1 | -1) => {
      const el = innerRef.current;
      if (!el || disabled || readOnly) return;
      const prev = el.value;
      if (direction > 0) {
        el.stepUp();
      } else {
        el.stepDown();
      }
      const next = el.value;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )?.set;
      if (setter && prev !== next) {
        setter.call(el, prev);
        setter.call(el, next);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    if (type === 'number' && !readOnly) {
      return (
        <div className="relative inline-flex w-full items-center">
          <input
            type="number"
            readOnly={readOnly}
            disabled={disabled}
            className={cn(baseInputClass, 'pr-9', className)}
            ref={setRef}
            {...props}
          />
          <div className="absolute inset-y-1 right-1 flex flex-col divide-y divide-surface-border overflow-hidden rounded border border-surface-border bg-surface-muted/60">
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label="Tăng giá trị"
              onClick={() => handleStep(1)}
              className="flex flex-1 items-center justify-center px-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronUp aria-hidden="true" className="size-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label="Giảm giá trị"
              onClick={() => handleStep(-1)}
              className="flex flex-1 items-center justify-center px-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronDown aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <input
        type={type}
        readOnly={readOnly}
        disabled={disabled}
        className={cn(baseInputClass, className)}
        ref={setRef}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export { Input };
