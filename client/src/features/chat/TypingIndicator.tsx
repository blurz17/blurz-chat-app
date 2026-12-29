/*
 * Copyright (c) 2026 Blurz
 */

export function TypingIndicator({ name }: { name?: string }) {
  return (
    <div className="flex items-center gap-2 px-5 py-1.5 bg-transparent shrink-0 animate-fade-in">
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xs">
        <div className="typing-dots">
          <span />
          <span />
          <span />
        </div>
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {name ? `${name} is typing` : 'Typing'}
        </span>
      </div>
    </div>
  );
}
