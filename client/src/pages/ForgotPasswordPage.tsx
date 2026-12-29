/*
 * Copyright (c) 2026 Blurz
 */

import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, Mail, CheckCircle2 } from 'lucide-react';
import { authService } from '../services/auth.service';
import { extractErrorMessage } from '../lib/axios';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);

  const resetMutation = useMutation({
    mutationFn: (targetEmail: string) => authService.requestPasswordReset(targetEmail),
    onSuccess: () => {
      setIsSubmitted(true);
      toast.success('Reset link sent if the email exists.');
    },
    onError: (error) => toast.error(extractErrorMessage(error)),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    resetMutation.mutate(email.trim());
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-app)] p-6">
      <div className="w-full max-w-[420px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-7 sm:p-8 shadow-xl animate-fade-in">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-6 transition-colors"
        >
          <ArrowLeft size={16} /> Back to sign in
        </Link>

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Forgot password</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Enter your email and we&apos;ll send a link to reset your password.
          </p>
        </div>

        {isSubmitted ? (
          <div className="text-center space-y-4 py-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 size={24} />
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              If an account exists for <strong className="text-[var(--text-primary)]">{email}</strong>, check your inbox for the reset link.
            </p>
            <Button variant="secondary" className="w-full" onClick={() => setIsSubmitted(false)}>
              Try another email
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              type="email"
              label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              icon={<Mail size={16} />}
              required
            />
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={resetMutation.isPending}
              disabled={!email.trim()}
            >
              Send Reset Link
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
