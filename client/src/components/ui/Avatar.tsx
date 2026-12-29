/*
 * Copyright (c) 2026 Blurz
 */

import { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { MEDIA_URL } from '../../lib/constants';

interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  showOnline?: boolean;
  isGroup?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, { box: string; text: string; dot: string }> = {
  xs: { box: 'w-7 h-7', text: 'text-[11px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-9 h-9', text: 'text-xs', dot: 'w-2.5 h-2.5 border-2' },
  md: { box: 'w-11 h-11', text: 'text-sm', dot: 'w-3 h-3 border-2' },
  lg: { box: 'w-13 h-13', text: 'text-base', dot: 'w-3.5 h-3.5 border-2' },
  xl: { box: 'w-20 h-20', text: 'text-2xl', dot: 'w-4 h-4 border-2' },
  '2xl': { box: 'w-24 h-24', text: 'text-3xl', dot: 'w-4.5 h-4.5 border-2' },
};

const GRADIENTS = [
  'from-violet-600 to-indigo-500',
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-rose-500 to-pink-600',
  'from-amber-500 to-orange-600',
  'from-fuchsia-600 to-purple-600',
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function getInitials(name?: string): string {
  if (!name?.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function resolveAvatarSrc(src?: string | null): string | null {
  if (!src) return null;
  if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:') || src.startsWith('blob:')) {
    return src;
  }
  return `${MEDIA_URL.replace(/\/$/, '')}/${src.replace(/^\//, '')}`;
}

export function Avatar({
  src,
  name,
  size = 'md',
  showOnline = false,
  isGroup = false,
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const resolved = resolveAvatarSrc(src);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const dims = SIZE_CLASSES[size];
  const gradient = GRADIENTS[hashName(name || 'blurz') % GRADIENTS.length];

  return (
    <div className={`relative inline-flex shrink-0 select-none ${className}`}>
      {resolved && !imgError ? (
        <img
          src={resolved}
          alt={name || 'Avatar'}
          onError={() => setImgError(true)}
          className={`${dims.box} rounded-full object-cover ring-1 ring-[var(--border-subtle)]`}
        />
      ) : (
        <div
          className={`${dims.box} ${dims.text} rounded-full bg-gradient-to-br ${gradient} flex items-center justify-center font-semibold text-white shadow-sm`}
        >
          {isGroup && !name ? <Users className="w-1/2 h-1/2" /> : getInitials(name)}
        </div>
      )}

      {showOnline && !isGroup && (
        <span
          aria-label="Online"
          className={`absolute bottom-0 right-0 ${dims.dot} rounded-full bg-[var(--success)] border-[var(--bg-sidebar)]`}
        />
      )}
    </div>
  );
}
