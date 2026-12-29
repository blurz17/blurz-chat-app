/*
 * Copyright (c) 2026 Blurz
 */

import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

interface PasswordFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  errorStyle?: React.CSSProperties;
}

export function PasswordField({
  hasError,
  errorStyle,
  className = '',
  style,
  ...props
}: PasswordFieldProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative flex items-center w-full">
      <Lock
        size={16}
        className="absolute left-3.5 text-[var(--text-muted)] pointer-events-none"
      />
      <input
        type={showPassword ? 'text' : 'password'}
        className={[
          'w-full h-11 pl-10 pr-11 rounded-xl text-sm bg-[var(--bg-input)] text-[var(--text-primary)]',
          'placeholder:text-[var(--text-muted)] border transition-all duration-150 focus:outline-none focus:ring-2',
          hasError
            ? 'border-red-500/60 focus:border-red-500 focus:ring-red-500/20'
            : 'border-[var(--border-subtle)] focus:border-[var(--accent)] focus:ring-[var(--accent-ring)]',
          className,
        ].join(' ')}
        style={{ ...errorStyle, ...style }}
        {...props}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={showPassword ? 'Hide password' : 'Show password'}
        onClick={() => setShowPassword((p) => !p)}
        className="absolute right-2.5 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}
