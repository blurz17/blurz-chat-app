/*
 * Copyright (c) 2026 Blurz
 */

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authService } from '../services/auth.service';
import { extractErrorMessage } from '../lib/axios';
import { useLogin } from '../hooks/useAuth';
import { AuthBrandPanel } from '../features/auth/AuthBrandPanel';
import { PasswordField } from '../features/auth/components/PasswordField';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const justVerified = searchParams.get('verified') === '1';

  const [form, setForm] = useState({ identifier: '', password: '' });
  const loginMutation = useLogin();

  const resendMutation = useMutation({
    mutationFn: (email: string) => authService.resendVerification(email),
    onSuccess: () => toast.success('Verification link sent! Check your inbox.'),
    onError: (err) => toast.error(extractErrorMessage(err)),
  });

  const set = (key: 'identifier' | 'password') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate({ identifier: form.identifier.trim(), email: form.identifier.trim(), password: form.password });
  };

  const isValid = form.identifier.trim().length > 0 && form.password.length >= 6;
  const errorMessage = loginMutation.error ? extractErrorMessage(loginMutation.error) : null;
  const isUnverified = errorMessage?.toLowerCase().includes('not verified');

  return (
    <div className="min-h-dvh flex bg-[var(--bg-app)] overflow-y-auto">
      <AuthBrandPanel />

      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[420px] animate-fade-in">
          {/* Mobile Brand */}
          <div className="flex lg:hidden items-center justify-center gap-2.5 mb-8">
            <img src="/blurz-logo.png" alt="Blurz" className="w-12 h-12 object-contain" />
            <span className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Blurz
            </span>
          </div>

          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-7 sm:p-8 shadow-xl">
            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Welcome back
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Sign in once — you&apos;ll stay logged in automatically.
              </p>
            </div>

            {justVerified && (
              <div className="flex items-center gap-2.5 p-3.5 mb-5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-sm">
                <CheckCircle2 size={18} className="shrink-0" />
                <span>Email verified! You can sign in now.</span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2.5 p-3.5 mb-5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-sm">
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{errorMessage}</p>
                  {isUnverified && (
                    <button
                      type="button"
                      onClick={() => resendMutation.mutate(form.identifier)}
                      disabled={resendMutation.isPending}
                      className="mt-1.5 text-xs font-semibold text-[var(--accent-light)] underline hover:opacity-80"
                    >
                      {resendMutation.isPending ? 'Sending...' : 'Resend verification email'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                id="login-email"
                type="text"
                label="Email, username, or phone"
                value={form.identifier}
                onChange={set('identifier')}
                placeholder="you@example.com or @username"
                icon={<Mail size={16} />}
                autoComplete="username"
                required
              />

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="text-[13px] font-medium text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-[var(--accent-light)] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <PasswordField
                  id="login-password"
                  value={form.password}
                  onChange={set('password')}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
              </div>

              <Button
                id="login-submit"
                type="submit"
                size="lg"
                className="w-full mt-2"
                loading={loginMutation.isPending}
                disabled={!isValid}
              >
                Sign In
              </Button>
            </form>

            <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
              Don&apos;t have an account?{' '}
              <Link
                to="/signup"
                className="font-semibold text-[var(--accent-light)] hover:underline"
              >
                Create account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
