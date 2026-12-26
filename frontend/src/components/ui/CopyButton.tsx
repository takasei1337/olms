import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CopyButtonProps {
  value: string;
  ariaLabel: string;
  visibleLabel?: string;
  copiedLabel?: string;
  className?: string;
}

export function CopyButton({
  value,
  ariaLabel,
  visibleLabel,
  copiedLabel = 'Đã sao chép',
  className = '',
}: CopyButtonProps) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  const copied = result === 'copied';

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => {
      setResult(null);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [result]);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', 'true');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        try {
          if (!document.execCommand('copy')) throw new Error();
        } finally {
          textarea.remove();
        }
      }
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };

  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? `${copiedLabel}: ${value}` : ariaLabel}
        title={copied ? copiedLabel : ariaLabel}
        className={cn(
          'inline-flex shrink-0 items-center gap-1 whitespace-nowrap min-h-7 rounded-md px-2 py-1 text-[12px] font-medium text-text-secondary transition-colors duration-fast hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
          className
        )}
      >
        {copied ? (
          <>
            <Check aria-hidden="true" className="size-3.5 shrink-0 text-semantic-success" />
            <span className={visibleLabel ? "text-semantic-success" : "sr-only"}>{copiedLabel}</span>
          </>
        ) : (
          <>
            <Copy aria-hidden="true" className="size-3.5 shrink-0" />
            {visibleLabel ? <span>{visibleLabel}</span> : <span className="sr-only">{ariaLabel}</span>}
          </>
        )}
      </button>
      <span role="status" className={result === 'failed' ? 'ml-1 text-xs text-semantic-error' : 'sr-only'}>
        {result === 'failed' ? 'Không thể sao chép' : ''}
        {copied ? `${copiedLabel} ${value}` : ''}
      </span>
    </span>
  );
}
