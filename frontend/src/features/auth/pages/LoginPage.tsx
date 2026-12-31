import React, { useEffect, useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, LockKeyhole, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/ui/Brand';
import { CampusPhoto } from '@/components/ui/CampusPhoto';
import { Input } from '@/components/ui/input';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cn } from '@/lib/utils';
import { ApiError, type LockoutData } from '../../../api/client';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import { useAuth } from '../AuthContext';
import { PasswordInput } from '../components/PasswordInput';
import { getSafeRedirectPath } from '../utils/redirect';

export function LoginPage() {
  const { login, sessionNotice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const usernameId = useId();
  const usernameErrorId = `${usernameId}-error`;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    password?: string;
  }>({});
  const [submitError, setSubmitError] = useState<{
    code?: string;
    message: string;
    traceId?: string;
    isNetwork?: boolean;
  } | null>(null);
  const [retryCountdown, setRetryCountdown] = useState<number>(0);
  const [lockedUntilText, setLockedUntilText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (retryCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdown]);

  const validateForm = () => {
    const errors: { username?: string; password?: string } = {};
    const trimmedUsername = username.trim();

    if (!trimmedUsername) {
      errors.username = 'Vui lòng nhập tên đăng nhập.';
    } else if (trimmedUsername.length > 50) {
      errors.username = 'Tên đăng nhập không được vượt quá 50 ký tự.';
    }

    if (!password) {
      errors.password = 'Vui lòng nhập mật khẩu.';
    }

    setFieldErrors(errors);
    return errors.username ? 'username' : errors.password ? 'password' : null;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);
    clearNotice();

    const field = validateForm();
    if (field) {
      e.currentTarget.querySelector<HTMLInputElement>('input[name="' + field + '"]')?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const user = await login({
        username: username.trim(),
        password,
      });

      const locationState = location.state as { from?: unknown } | null;
      const targetPath = getSafeRedirectPath(locationState?.from, user.role);
      navigate(targetPath, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const lockData = (err.data && typeof err.data === 'object' ? err.data : {}) as LockoutData;
        if (err.status === 429 && typeof lockData.retry_after_seconds === 'number') {
          setRetryCountdown(Math.max(1, Math.ceil(lockData.retry_after_seconds)));
        } else {
          setRetryCountdown(0);
        }

        if (lockData.locked_until) {
          try {
            const formatted = new Date(lockData.locked_until).toLocaleTimeString('vi-VN');
            setLockedUntilText(formatted);
          } catch {
            setLockedUntilText(null);
          }
        } else {
          setLockedUntilText(null);
        }

        setSubmitError({
          code: err.code,
          message: err.message,
          traceId: err.traceId,
          isNetwork: err.isNetworkError,
        });
      } else {
        setSubmitError({
          message: 'Không thể đăng nhập lúc này. Vui lòng thử lại.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const noticeStyles = {
    info: 'border-brand-500/30 bg-semantic-info-bg text-text-primary',
    success: 'border-semantic-success/30 bg-semantic-success-bg text-semantic-success',
    warning: 'border-semantic-warning/30 bg-semantic-warning-bg text-semantic-warning',
    error: 'border-semantic-error/30 bg-semantic-error-bg text-semantic-error',
  };

  return (
    <div className="relative isolate flex min-h-dvh bg-brand-950">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-slate-950/20 dark:bg-slate-950/55" />
      <main className="mx-auto flex w-full max-w-[90rem] items-center justify-center max-sm:items-stretch max-sm:pt-[clamp(9rem,31dvh,22rem)] sm:px-4 sm:py-14 lg:justify-start lg:px-[7%]">
        <div className="w-full rounded-t-[2rem] bg-card px-6 py-8 shadow-xl sm:max-w-[28rem] sm:rounded-[2rem] sm:px-10 sm:py-10">
          <div className="mb-6 flex items-center justify-between sm:mb-9">
            <Brand />
            <ThemeToggle className="size-10 rounded-full border-transparent bg-surface-canvas" />
          </div>
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-text-primary sm:text-[2.625rem]">Đăng nhập</h1>
          <p className="mb-8 mt-3 text-pretty text-sm leading-relaxed text-text-secondary">
            Dùng tài khoản được cấp để vào hệ thống khảo thí.
          </p>

          {sessionNotice ? (
            <div
              role={sessionNotice.type === 'error' ? 'alert' : 'status'}
              className={cn(
                'mb-5 rounded-lg border p-3 text-sm leading-relaxed',
                noticeStyles[sessionNotice.type]
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium text-pretty">{sessionNotice.message}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearNotice}
                  aria-label="Đóng thông báo"
                  className="h-auto min-h-0 shrink-0 px-2 py-1 text-xs underline"
                >
                  Đóng
                </Button>
              </div>
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-semantic-error/30 bg-semantic-error-bg p-3 text-sm text-semantic-error"
            >
              <div className="flex items-start gap-3">
                <AlertCircle aria-hidden="true" className="mt-1 size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-pretty">{submitError.message}</p>
                  {retryCountdown > 0 ? (
                    <p className="mt-2 font-mono tabular-nums text-text-primary">
                      Thời gian chờ còn lại: <strong>{retryCountdown} giây</strong>
                      {lockedUntilText ? ` (mở khóa lúc ${lockedUntilText})` : ''}
                    </p>
                  ) : null}
                  <TechnicalDetails code={submitError.code} traceId={submitError.traceId} />
                </div>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-5 sm:space-y-6 [&_label]:font-semibold">
            <div className="space-y-1.5">
              <label htmlFor={usernameId} className="block text-sm font-medium">
                Tên đăng nhập
              </label>
              <div className="relative flex items-center">
                <UserRound aria-hidden="true" className="pointer-events-none absolute left-3.5 size-[18px] text-text-secondary" />
                <Input
                  id={usernameId}
                  name="username"
                  type="text"
                  autoComplete="username"
                  spellCheck={false}
                  maxLength={60}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldErrors.username) {
                      setFieldErrors((prev) => ({ ...prev, username: undefined }));
                    }
                  }}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.username)}
                  aria-describedby={fieldErrors.username ? usernameErrorId : undefined}
                  className="min-h-[3.25rem] rounded-xl bg-surface-canvas pl-11 text-base aria-invalid:border-semantic-error aria-invalid:focus-visible:ring-semantic-error sm:text-sm"
                />
              </div>
              {fieldErrors.username ? (
                <p
                  id={usernameErrorId}
                  role="alert"
                  className="text-xs font-medium text-semantic-error"
                >
                  {fieldErrors.username}
                </p>
              ) : null}
            </div>

            <PasswordInput
              label="Mật khẩu"
              leadingIcon={<LockKeyhole aria-hidden="true" className="size-[18px]" />}
              hideToggleText
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              disabled={isSubmitting}
              error={fieldErrors.password}
              className="min-h-[3.25rem] rounded-xl bg-surface-canvas pl-11 text-base sm:pr-12 sm:text-sm"
            />

            <div className="pt-1">
              <Button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[3.25rem] w-full gap-3 rounded-full text-base font-semibold"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 aria-hidden="true" className="size-5 animate-spin" />
                    <span>Đang đăng nhập…</span>
                  </>
                ) : (
                  <>
                    <span>Đăng nhập</span>
                    <ArrowRight aria-hidden="true" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </main>
      <CampusPhoto scene="courtyard" />
    </div>
  );
}
