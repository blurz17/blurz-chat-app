/*
 * Copyright (c) 2026 Blurz
 */

export default function DateDivider({ label }: { label: string }) {
  return (
    <div className="sticky top-2 z-10 flex items-center justify-center my-3 pointer-events-none select-none">
      <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-[var(--bg-surface)]/90 backdrop-blur-md text-[var(--text-secondary)] border border-[var(--border-subtle)] shadow-xs">
        {label}
      </span>
    </div>
  );
}
