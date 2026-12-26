import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/features/theme/ThemeContext';

export function ThemeToggle({
  showLabel = false,
  className = '',
}: {
  showLabel?: boolean;
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <Button
      type="button"
      variant="outline"
      size={showLabel ? 'sm' : 'icon'}
      onClick={toggleTheme}
      aria-label={isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
      title={isDark ? 'Chế độ sáng' : 'Chế độ tối'}
      className={`${showLabel ? 'gap-2 text-xs' : 'h-11 w-11'} ${className}`.trim()}
    >
      {isDark ? (
        <Sun className="h-5 w-5 text-semantic-warning" aria-hidden="true" />
      ) : (
        <Moon className="h-5 w-5 text-text-secondary" aria-hidden="true" />
      )}
      {showLabel && <span>{isDark ? 'Chế độ sáng' : 'Chế độ tối'}</span>}
    </Button>
  );
}
