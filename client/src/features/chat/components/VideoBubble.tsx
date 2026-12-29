/*
 * Copyright (c) 2026 Blurz
 */

import { Play } from 'lucide-react';

interface VideoBubbleProps {
  src: string;
  thumbnailUrl?: string | null;
  caption?: string | null;
  isMine: boolean;
  onOpenLightbox?: () => void;
}

export default function VideoBubble({ src, thumbnailUrl, caption, isMine, onOpenLightbox }: VideoBubbleProps) {
  return (
    <div className="space-y-1.5">
      <div className="relative rounded-xl overflow-hidden max-w-[280px] sm:max-w-[320px] bg-black">
        <video
          src={src}
          poster={thumbnailUrl || undefined}
          controls
          preload="metadata"
          className="w-full max-h-[300px] object-contain"
        />
        {onOpenLightbox && (
          <button
            type="button"
            onClick={onOpenLightbox}
            title="Open fullscreen"
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center"
          >
            <Play size={12} />
          </button>
        )}
      </div>
      {caption && !caption.startsWith('📎 ') && (
        <p
          className={`text-[14px] leading-snug break-words whitespace-pre-wrap ${
            isMine ? 'text-[var(--bubble-mine-text)]' : 'text-[var(--bubble-other-text)]'
          }`}
        >
          {caption}
        </p>
      )}
    </div>
  );
}
