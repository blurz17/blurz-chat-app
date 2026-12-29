/*
 * Copyright (c) 2026 Blurz
 */

import { Link } from 'react-router';
import { ArrowRight, ArrowLeft, AlertCircle, Mail, Phone, User } from 'lucide-react';
import { useSignup } from '../hooks/useAuth';
import { extractErrorMessage } from '../lib/axios';
import { AuthBrandPanel } from '../features/auth/AuthBrandPanel';
import { PasswordStrength } from '../features/auth/components/PasswordStrength';
import { PasswordField } from '../features/auth/components/PasswordField';
import { useSignupForm } from '../features/auth/hooks/useSignupForm';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';

export default function SignupPage() {
  const {
    step,
    setStep,
    form,
    setFieldValue,
    handleBlur,
    validateStep1,
    validateStep2,
    showError,
    isStep1Filled,
    isStep2Filled,
  } = useSignupForm();

  const signupMutation = useSignup();

  const handleContinue = () => {
    if (validateStep1()) setStep(2);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep2()) return;
    signupMutation.mutate(form);
  };

  return (
    <div className="min-h-dvh flex bg-[var(--bg-app)] overflow-y-auto">
      <AuthBrandPanel />

      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[440px] animate-fade-in">
          <div className="flex lg:hidden items-center justify-center gap-2.5 mb-8">
            <img src="/blurz-logo.png" alt="Blurz" className="w-12 h-12 object-contain" />
            <span className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Blurz
            </span>
          </div>

          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-7 sm:p-8 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Create account
                </h1>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  Step {step} of 2 — {step === 1 ? 'Your details' : 'Account credentials'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2].map((s) => (
                  <span
                    key={s}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      step === s
                        ? 'w-7 bg-[var(--accent)]'
                        : s < step
                          ? 'w-3 bg-[var(--accent-light)]'
                          : 'w-3 bg-[var(--border-strong)]'
                    }`}
                  />
                ))}
              </div>
            </div>

            {signupMutation.isError && (
              <div className="flex items-center gap-2.5 p-3.5 mb-5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-sm">
                <AlertCircle size={18} className="shrink-0" />
                <span>{extractErrorMessage(signupMutation.error)}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {step === 1 ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Input
                      id="signup-first-name"
                      label="First name"
                      value={form.first_name}
                      onChange={setFieldValue('first_name')}
                      onBlur={handleBlur('first_name')}
                      placeholder="Alex"
                      autoComplete="given-name"
                      maxLength={50}
                      error={showError('first_name')}
                    />
                    <Input
                      id="signup-last-name"
                      label="Last name"
                      value={form.last_name}
                      onChange={setFieldValue('last_name')}
                      onBlur={handleBlur('last_name')}
                      placeholder="Morgan"
                      autoComplete="family-name"
                      maxLength={50}
                      error={showError('last_name')}
                    />
                  </div>

                  <Input
                    id="signup-email"
                    type="email"
                    label="Email address"
                    value={form.email}
                    onChange={setFieldValue('email')}
                    onBlur={handleBlur('email')}
                    placeholder="alex@example.com"
                    icon={<Mail size={16} />}
                    autoComplete="email"
                    error={showError('email')}
                  />

                  <Button
                    type="button"
                    size="lg"
                    className="w-full mt-2"
                    onClick={handleContinue}
                    disabled={!isStep1Filled}
                  >
                    Continue <ArrowRight size={16} />
                  </Button>
                </>
              ) : (
                <>
                  <Input
                    id="signup-username"
                    label="Username"
                    value={form.username}
                    onChange={setFieldValue('username')}
                    onBlur={handleBlur('username')}
                    placeholder="alex_morgan"
                    icon={<User size={16} />}
                    maxLength={20}
                    error={showError('username')}
                    hint={!showError('username') ? 'Letters, numbers, and underscores only' : undefined}
                  />

                  <Input
                    id="signup-phone"
                    type="tel"
                    label="Phone number"
                    value={form.phone}
                    onChange={setFieldValue('phone')}
                    onBlur={handleBlur('phone')}
                    placeholder="+1234567890"
                    icon={<Phone size={16} />}
                    error={showError('phone')}
                    hint={!showError('phone') ? 'Include country code (e.g., +1234567890)' : undefined}
                  />

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="signup-password"
                      className="text-[13px] font-medium text-[var(--text-secondary)]"
                    >
                      Password
                    </label>
                    <PasswordField
                      id="signup-password"
                      value={form.password}
                      onChange={setFieldValue('password')}
                      onBlur={handleBlur('password')}
                      placeholder="Min 8 characters"
                      maxLength={72}
                      hasError={Boolean(showError('password'))}
                    />
                    {showError('password') && (
                      <p className="text-xs text-[var(--danger)]">{showError('password')}</p>
                    )}
                    <PasswordStrength password={form.password} />
                  </div>

                  <div className="flex gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      onClick={() => setStep(1)}
                      aria-label="Go back"
                      className="px-3.5"
                    >
                      <ArrowLeft size={16} />
                    </Button>
                    <Button
                      id="signup-submit"
                      type="submit"
                      size="lg"
                      className="flex-1"
                      loading={signupMutation.isPending}
                      disabled={!isStep2Filled}
                    >
                      Create Account
                    </Button>
                  </div>
                </>
              )}
            </form>

            <p className="mt-5 text-center text-xs text-[var(--text-muted)] leading-relaxed">
              By creating an account, you agree to our{' '}
              <Link to="/terms" className="text-[var(--accent-light)] hover:underline">
                Terms
              </Link>
              ,{' '}
              <Link to="/privacy" className="text-[var(--accent-light)] hover:underline">
                Privacy Policy
              </Link>
              , and{' '}
              <Link to="/license" className="text-[var(--accent-light)] hover:underline">
                License
              </Link>
              .
            </p>

            <p className="mt-5 text-center text-sm text-[var(--text-secondary)]">
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-[var(--accent-light)] hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
