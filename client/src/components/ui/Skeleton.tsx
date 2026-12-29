/*
 * Copyright (c) 2026 Blurz
 */

interface SkeletonProps {
  className?: string;
  variant?: 'rect' | 'circle';
}

export function Skeleton({ className = '', variant = 'rect' }: SkeletonProps) {
  return (
    <div
      className={`skeleton-shimmer ${variant === 'circle' ? 'rounded-full' : 'rounded-lg'} ${className}`}
    />
  );
}

export function ChatListSkeleton() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <Skeleton variant="circle" className="w-11 h-11 shrink-0" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3 w-10" />
        </div>
        <Skeleton className="h-3 w-44" />
      </div>
    </div>
  );
}
