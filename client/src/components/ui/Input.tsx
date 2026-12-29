/*
 * Copyright (c) 2026 Blurz
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, rightIcon, className = '', id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="text-[13px] font-medium text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}

        <div className="relative flex items-center">
          {icon && (
            <span className="absolute left-3.5 text-[var(--text-muted)] pointer-events-none flex items-center">
              {icon}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            className={[
              'w-full h-11 rounded-xl text-sm bg-[var(--bg-input)] text-[var(--text-primary)]',
              'placeholder:text-[var(--text-muted)] transition-all duration-150',
              'border focus:outline-none focus:ring-2',
              error
                ? 'border-red-500/60 focus:border-red-500 focus:ring-red-500/20'
                : 'border-[var(--border-subtle)] focus:border-[var(--accent)] focus:ring-[var(--accent-ring)]',
              icon ? 'pl-10' : 'pl-3.5',
              rightIcon ? 'pr-11' : 'pr-3.5',
              'disabled:opacity-55 disabled:cursor-not-allowed',
              className,
            ].join(' ')}
            {...props}
          />

          {rightIcon && (
            <div className="absolute right-2.5 flex items-center">{rightIcon}</div>
          )}
        </div>

        {error && (
          <p className="text-xs text-[var(--danger)] flex items-center gap-1">{error}</p>
        )}
        {hint && !error && (
          <p className="text-xs text-[var(--text-muted)]">{hint}</p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
