/*
 * Copyright (c) 2026 Blurz
 */

import { FileText, Download } from 'lucide-react';
import { formatFileSize } from '../../../utils/date';

interface FileBubbleProps {
  fileName: string;
  fileUrl: string;
  fileSize?: number | null;
  fileMime?: string | null;
  isMine: boolean;
}

export default function FileBubble({ fileName, fileUrl, fileSize, isMine }: FileBubbleProps) {
  return (
    <a
      href={fileUrl}
      target="_blank"
      rel="noopener noreferrer"
      download={fileName}
      className={`flex items-center gap-3 p-2.5 rounded-xl min-w-[210px] max-w-[290px] transition-colors ${
        isMine
          ? 'bg-black/20 hover:bg-black/30 text-white'
          : 'bg-[var(--bg-input)] hover:bg-[var(--bg-active)] text-[var(--text-primary)]'
      }`}
    >
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
          isMine ? 'bg-white/15 text-white' : 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
        }`}
      >
        <FileText size={20} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold truncate">{fileName}</p>
        {fileSize ? (
          <p className={`text-[11px] mt-0.5 ${isMine ? 'text-white/70' : 'text-[var(--text-muted)]'}`}>
            {formatFileSize(fileSize)}
          </p>
        ) : null}
      </div>
      <Download size={16} className="shrink-0 opacity-75" />
    </a>
  );
}
