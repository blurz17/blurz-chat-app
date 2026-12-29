/*
 * Copyright (c) 2026 Blurz
 */

import { Link, useParams } from 'react-router';
import { AlertCircle } from 'lucide-react';
import { extractErrorMessage } from '../lib/axios';
import { PasswordField } from '../features/auth/components/PasswordField';
import { useResetPasswordForm } from '../features/auth/hooks/useResetPasswordForm';
import { Button } from '../components/ui/Button';

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const { form, setFieldValue, handleSubmit, resetMutation, isValid, isMatch } =
    useResetPasswordForm(token);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-app)] p-6">
      <div className="w-full max-w-[420px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-7 sm:p-8 shadow-xl animate-fade-in">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Set new password</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Choose a strong password to secure your account.
          </p>
        </div>

        {resetMutation.isError && (
          <div className="flex items-center gap-2.5 p-3.5 mb-5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-sm">
            <AlertCircle size={18} className="shrink-0" />
            <span>{extractErrorMessage(resetMutation.error)}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-[var(--text-secondary)]">
              New password
            </label>
            <PasswordField
              value={form.newPassword}
              onChange={setFieldValue('newPassword')}
              placeholder="Min 8 characters"
              required
              maxLength={72}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-[var(--text-secondary)]">
              Confirm password
            </label>
            <PasswordField
              value={form.confirmPassword}
              onChange={setFieldValue('confirmPassword')}
              placeholder="Repeat new password"
              required
              maxLength={72}
              hasError={form.confirmPassword.length > 0 && !isMatch}
            />
            {form.confirmPassword.length > 0 && !isMatch && (
              <p className="text-xs text-[var(--danger)]">Passwords do not match</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full mt-2"
            loading={resetMutation.isPending}
            disabled={!isValid}
          >
            Update Password
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          Remembered your password?{' '}
          <Link to="/login" className="font-semibold text-[var(--accent-light)] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
