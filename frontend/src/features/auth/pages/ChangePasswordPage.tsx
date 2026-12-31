import { CampusPhoto } from '@/components/ui/CampusPhoto';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Info, KeyRound, Loader2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ApiError } from '../../../api/client';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import { changePasswordApi } from '../auth.api';
import { useAuth } from '../AuthContext';
import { PasswordInput } from '../components/PasswordInput';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { evaluatePasswordComplexity } from '../types';

export function ChangePasswordPage() {
  const { user, handlePasswordChanged } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [submitError, setSubmitError] = useState<{
    code?: string;
    message: string;
    traceId?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateForm = (): boolean => {
    const errors: {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    } = {};

    if (!currentPassword) {
      errors.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
    }

    const complexity = evaluatePasswordComplexity(newPassword);
    if (!newPassword) {
      errors.newPassword = 'Vui lòng nhập mật khẩu mới.';
    } else if (!complexity.isValid) {
      errors.newPassword =
        'Mật khẩu mới phải có ít nhất 8 ký tự, bao gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.';
    } else if (currentPassword && newPassword === currentPassword) {
      errors.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Vui lòng nhập lại mật khẩu mới để xác nhận.';
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp với mật khẩu mới.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      await changePasswordApi({
        current_password: currentPassword,
        new_password: newPassword,
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      handlePasswordChanged();
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'INVALID_CURRENT_PASSWORD') {
          setFieldErrors((prev) => ({
            ...prev,
            currentPassword: 'Mật khẩu hiện tại không chính xác.',
          }));
        } else if (err.code === 'PASSWORD_UNCHANGED') {
          setFieldErrors((prev) => ({
            ...prev,
            newPassword: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
          }));
        }
        setSubmitError({
          code: err.code,
          message: err.message,
          traceId: err.traceId,
        });
      } else {
        setSubmitError({
          message: 'Không thể đổi mật khẩu lúc này. Vui lòng thử lại.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8">
      <div className="relative isolate overflow-hidden rounded-3xl bg-brand-950 text-white">
        <div className="bg-gradient-to-b from-slate-950/90 via-slate-950/75 to-transparent px-6 pb-24 pt-7 lg:px-8 lg:pb-44 lg:pt-10">
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Đổi mật khẩu cá nhân
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white">
            Cập nhật mật khẩu cho tài khoản{' '}
            <strong className="break-all font-mono font-semibold text-white">
              @{user?.username}
            </strong>
          </p>
        </div>
        <CampusPhoto scene="road" />
      </div>

      <section aria-label="Biểu mẫu đổi mật khẩu">
        <Card className="border-surface-border bg-surface-card shadow-sm">
          <CardContent className="p-5 sm:p-8">
            <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-brand-500/30 bg-semantic-info-bg p-3.5 text-xs leading-relaxed text-text-primary">
              <Info
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0 text-brand-600 dark:text-brand-200"
              />
              <div>
                <p className="leading-relaxed text-pretty text-text-secondary">
                  Bạn sẽ bị đăng xuất khỏi mọi thiết bị và cần đăng nhập lại bằng mật khẩu mới.
                </p>
              </div>
            </div>

            {submitError ? (
              <div
                role="alert"
                className="mb-5 rounded-md border border-semantic-error/30 bg-semantic-error-bg p-3.5 text-xs text-semantic-error"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-pretty">{submitError.message}</p>
                    <TechnicalDetails code={submitError.code} traceId={submitError.traceId} />
                  </div>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-start">
                <div className="space-y-4 md:col-span-7">
                  <PasswordInput
                    label="Mật khẩu hiện tại"
                    name="current_password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (fieldErrors.currentPassword) {
                        setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                      }
                    }}
                    disabled={isSubmitting}
                    placeholder="Nhập mật khẩu đang sử dụng"
                    error={fieldErrors.currentPassword}
                  />

                  <PasswordInput
                    label="Mật khẩu mới"
                    name="new_password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (fieldErrors.newPassword) {
                        setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                      }
                    }}
                    disabled={isSubmitting}
                    placeholder="Nhập mật khẩu mới"
                    error={fieldErrors.newPassword}
                  />
                </div>

                <div className="md:col-span-5 md:pt-1">
                  <PasswordRequirements password={newPassword} />
                </div>
              </div>

              <PasswordInput
                label="Xác nhận mật khẩu mới"
                name="confirm_password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                }}
                disabled={isSubmitting}
                placeholder="Nhập lại mật khẩu mới"
                error={fieldErrors.confirmPassword}
              />

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Link
                  to="/"
                  className={buttonVariants({ variant: 'outline', size: 'action' })}
                >
                  Hủy
                </Link>
                <Button type="submit" disabled={isSubmitting} size="action">
                  {isSubmitting ? (
                    <>
                      <Loader2 aria-hidden="true" className="size-6 animate-spin" />
                      <span>Đang đổi mật khẩu...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound aria-hidden="true" className="size-6" />
                      <span>Đổi mật khẩu</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
