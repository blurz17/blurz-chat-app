/*
 * Copyright (c) 2026 Blurz
 */

import { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useUIStore } from '../../../store/ui.store';
import { formatChatListTime } from '../../../utils/date';

export function MediaLightbox() {
  const lightbox = useUIStore((s) => s.lightbox);
  const closeLightbox = useUIStore((s) => s.closeLightbox);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (lightbox) setIndex(lightbox.index);
  }, [lightbox]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(lightbox.items.length - 1, i + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, closeLightbox]);

  if (!lightbox || lightbox.items.length === 0) return null;
  const current = lightbox.items[index] || lightbox.items[0];
  if (!current?.file_url) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/92 backdrop-blur-md flex flex-col animate-fade-in"
      onClick={closeLightbox}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between px-5 py-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{current.sender_name || 'Media'}</p>
          <p className="text-xs text-slate-400">
            {formatChatListTime(current.sent_at)}
            {lightbox.items.length > 1 ? ` · ${index + 1} / ${lightbox.items.length}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={current.file_url}
            download={current.file_name || 'blurz-media'}
            target="_blank"
            rel="noopener noreferrer"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            aria-label="Download"
          >
            <Download size={18} />
          </a>
          <button
            onClick={closeLightbox}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div
        className="relative flex-1 flex items-center justify-center px-12 pb-8 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {index > 0 && (
          <button
            onClick={() => setIndex((i) => i - 1)}
            aria-label="Previous"
            className="absolute left-4 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <ChevronLeft size={24} />
          </button>
        )}

        {current.msg_type === 'video' ? (
          <video
            src={current.file_url}
            controls
            autoPlay
            className="max-h-full max-w-full rounded-xl shadow-2xl"
          />
        ) : (
          <img
            src={current.file_url}
            alt={current.file_name || 'Media'}
            className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
          />
        )}

        {index < lightbox.items.length - 1 && (
          <button
            onClick={() => setIndex((i) => i + 1)}
            aria-label="Next"
            className="absolute right-4 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {current.content && current.content !== current.file_name && !current.content.startsWith('📎 ') && (
        <div
          className="px-6 pb-6 text-center text-sm text-slate-200 max-w-2xl mx-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {current.content}
        </div>
      )}
    </div>
  );
}
