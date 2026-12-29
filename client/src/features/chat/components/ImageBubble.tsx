/*
 * Copyright (c) 2026 Blurz
 */

interface ImageBubbleProps {
  src: string;
  alt?: string;
  caption?: string | null;
  isMine: boolean;
  onOpenLightbox?: () => void;
}

export default function ImageBubble({ src, alt, caption, isMine, onOpenLightbox }: ImageBubbleProps) {
  const showCaption = caption && caption !== alt && !caption.startsWith('📎 ');
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={onOpenLightbox}
        className="block rounded-xl overflow-hidden max-w-[280px] sm:max-w-[320px] focus:outline-none group"
      >
        <img
          src={src}
          alt={alt || 'Photo'}
          loading="lazy"
          className="w-full max-h-[320px] object-cover group-hover:scale-[1.01] transition-transform duration-200"
        />
      </button>
      {showCaption && (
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
