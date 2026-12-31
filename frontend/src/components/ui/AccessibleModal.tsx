import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface AccessibleModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  closeLabel?: string;
  description?: string;
  isBusy?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

// Radix Select renders a hidden form control next to its visible trigger.
const FIELD_SELECTOR = [
  'input:not([disabled]):not([type="hidden"]):not(.hidden)',
  'button[role="combobox"]:not([disabled])',
  'select:not([disabled]):not([aria-hidden="true"])',
  'textarea:not([disabled])',
].join(', ');
const FOCUSABLE_SELECTOR =
  `button:not([disabled]), [href], ${FIELD_SELECTOR}, [tabindex]:not([tabindex="-1"])`;

export function AccessibleModal({
  isOpen,
  onClose,
  title,
  closeLabel = 'Đóng cửa sổ',
  description,
  isBusy = false,
  maxWidthClass = 'max-w-3xl',
  children,
}: AccessibleModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const isBusyRef = useRef(isBusy);

  useEffect(() => {
    onCloseRef.current = onClose;
    isBusyRef.current = isBusy;
  }, [onClose, isBusy]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstInput = container.querySelector<HTMLElement>(FIELD_SELECTOR);
      if (firstInput) {
        firstInput.focus();
        return;
      }
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented || document.querySelector('[role="listbox"]')) {
          return;
        }
        if (!isBusyRef.current) {
          e.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusable = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function'
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const modalContent = (
    <div
      className="fixed inset-0 z-50 m-0 flex items-center justify-center bg-surface-overlay p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`relative max-h-[85dvh] w-full ${maxWidthClass} flex flex-col overflow-hidden rounded-2xl bg-surface-card shadow-lg focus:outline-none`}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-surface-border px-5 py-4">
          <div className="min-w-0 break-words">
            <h2
              id={titleId}
              className="font-display text-xl font-semibold text-text-primary sm:text-2xl"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1 text-xs text-text-secondary sm:text-sm"
              >
                {description}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={isBusy}
            aria-label={closeLabel}
            className="size-8 shrink-0 text-text-secondary hover:text-text-primary"
          >
            <X aria-hidden="true" className="size-6" />
          </Button>
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}
