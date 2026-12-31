import * as React from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, wrapperClassName, ...props }, ref) => (
    <div className={cn('relative flex min-w-0 items-center', wrapperClassName)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-4 text-text-muted"
      />
      <Input
        ref={ref}
        type="search"
        className={cn(
          'min-h-11 bg-card pl-9 text-sm text-text-primary dark:bg-surface-input',
          className
        )}
        {...props}
      />
    </div>
  )
);
SearchInput.displayName = 'SearchInput';
