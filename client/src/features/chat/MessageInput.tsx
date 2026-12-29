/*
 * Copyright (c) 2026 Blurz
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import {
  Send,
  Smile,
  Paperclip,
  Mic,
  X,
  Loader2,
  Reply,
  FileText,
} from 'lucide-react';
import EmojiPicker, { Theme } from 'emoji-picker-react';
import toast from 'react-hot-toast';
import { useUIStore } from '../../store/ui.store';
import { formatDuration, formatFileSize } from '../../utils/date';
import type { Message } from '../../types/message.types';
import { Button } from '../../components/ui/Button';

interface MessageInputProps {
  chatId: string;
  replyTo?: Message | null;
  onCancelReply?: () => void;
  onSend: (text: string) => void;
  onTyping?: () => void;
  onFileUpload?: (
    file: File,
    opts?: { caption?: string; audioDurationMs?: number; onProgress?: (p: number) => void },
  ) => Promise<void>;
  droppedFile?: File | null;
  onClearDroppedFile?: () => void;
}

const ACCEPTED_FILE_TYPES = 'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip';

export default function MessageInput({
  chatId,
  replyTo,
  onCancelReply,
  onSend,
  onTyping,
  onFileUpload,
  droppedFile,
  onClearDroppedFile,
}: MessageInputProps) {
  const theme = useUIStore((s) => s.theme);

  const [input, setInput] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Focus input when chat switches or reply target changes
  useEffect(() => {
    textareaRef.current?.focus();
  }, [chatId, replyTo?.id]);

  // Handle drag-and-drop file forwarded from ChatWindow
  useEffect(() => {
    if (droppedFile) {
      stageFile(droppedFile);
      onClearDroppedFile?.();
    }
  }, [droppedFile]);

  // Clean up object URL for pending file preview
  useEffect(() => {
    if (!pendingFile) {
      setPendingPreviewUrl(null);
      return;
    }
    if (pendingFile.type.startsWith('image/') || pendingFile.type.startsWith('video/')) {
      const url = URL.createObjectURL(pendingFile);
      setPendingPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPendingPreviewUrl(null);
  }, [pendingFile]);

  // Close emoji picker on outside click
  useEffect(() => {
    if (!showEmojiPicker) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showEmojiPicker]);

  const stageFile = (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      toast.error('File exceeds 50 MB limit');
      return;
    }
    setPendingFile(file);
    setCaption('');
  };

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setInput('');
    setShowEmojiPicker(false);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }, [input, onSend]);

  const handleSendPendingFile = async () => {
    if (!pendingFile || !onFileUpload) return;
    setUploadProgress(5);
    try {
      await onFileUpload(pendingFile, {
        caption: caption.trim() || undefined,
        onProgress: (p) => setUploadProgress(p),
      });
      setPendingFile(null);
      setCaption('');
    } finally {
      setUploadProgress(null);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          stageFile(file);
          return;
        }
      }
    }
  };

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      } else if (e.key === 'Escape' && replyTo) {
        onCancelReply?.();
      }
    },
    [handleSend, replyTo, onCancelReply],
  );

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    onTyping?.();
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
  };

  // ── Voice note recorder ──────────────────────────────────────────
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordingStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationMs = Date.now() - recordingStartRef.current;
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size === 0 || !onFileUpload) return;
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
        setUploadProgress(10);
        try {
          await onFileUpload(file, {
            audioDurationMs: durationMs,
            onProgress: (p) => setUploadProgress(p),
          });
        } finally {
          setUploadProgress(null);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSec(0);
      recordingTimerRef.current = setInterval(() => setRecordingSec((s) => s + 1), 1000);
    } catch {
      toast.error('Microphone permission denied');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
    }
    audioChunksRef.current = [];
    setIsRecording(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  const hasContent = input.trim().length > 0;
  const isUploading = uploadProgress !== null;

  return (
    <div className="relative shrink-0 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)]">
      {/* ── Upload Progress Bar ────────────────────────────────────── */}
      {isUploading && (
        <div className="h-1 w-full bg-[var(--bg-input)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-150"
            style={{ width: `${uploadProgress}%` }}
          />
        </div>
      )}

      {/* ── Reply Preview Bar ──────────────────────────────────────── */}
      {replyTo && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] animate-fade-in">
          <Reply size={16} className="text-[var(--accent-light)] shrink-0" />
          <div className="flex-1 min-w-0 pl-2.5 border-l-2 border-[var(--accent)]">
            <p className="text-xs font-semibold text-[var(--accent-light)] truncate">
              Replying to {replyTo.sender_name || 'message'}
            </p>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {replyTo.msg_type === 'image'
                ? '📷 Photo'
                : replyTo.msg_type === 'video'
                  ? '🎥 Video'
                  : replyTo.msg_type === 'audio'
                    ? '🎤 Voice note'
                    : replyTo.content || replyTo.file_name || 'Attachment'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── Pending Media Staging Modal ────────────────────────────── */}
      {pendingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                Send {pendingFile.name}
              </p>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setPendingFile(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 flex flex-col items-center justify-center bg-[var(--chat-canvas)] min-h-[180px] max-h-[340px]">
              {pendingPreviewUrl && pendingFile.type.startsWith('image/') ? (
                <img
                  src={pendingPreviewUrl}
                  alt={pendingFile.name}
                  className="max-h-[300px] rounded-xl object-contain"
                />
              ) : pendingPreviewUrl && pendingFile.type.startsWith('video/') ? (
                <video
                  src={pendingPreviewUrl}
                  controls
                  className="max-h-[300px] rounded-xl"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-center py-6">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center">
                    <FileText size={28} />
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)] max-w-xs truncate">
                    {pendingFile.name}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {formatFileSize(pendingFile.size)}
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 flex items-center gap-2.5">
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isUploading) void handleSendPendingFile();
                }}
                placeholder="Add a caption…"
                className="flex-1 h-10 px-3.5 rounded-xl text-sm bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent)]"
                autoFocus
              />
              <Button
                onClick={handleSendPendingFile}
                loading={isUploading}
                size="md"
              >
                <Send size={15} /> {isUploading ? `${uploadProgress}%` : 'Send'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Emoji Picker Popover ───────────────────────────────────── */}
      {showEmojiPicker && (
        <div
          ref={pickerRef}
          className="absolute bottom-full left-3 mb-2 z-40 shadow-2xl rounded-2xl overflow-hidden animate-fade-in"
        >
          <EmojiPicker
            theme={theme === 'dark' ? Theme.DARK : Theme.LIGHT}
            onEmojiClick={(emojiData) => {
              setInput((prev) => prev + emojiData.emoji);
              textareaRef.current?.focus();
            }}
            lazyLoadEmojis
            width={340}
            height={400}
          />
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_FILE_TYPES}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) stageFile(f);
        }}
        className="hidden"
      />

      {/* ── Main Composer Bar ──────────────────────────────────────── */}
      <div className="flex items-end gap-2 px-3 sm:px-4 py-3">
        {isRecording ? (
          <>
            <button
              type="button"
              onClick={cancelRecording}
              aria-label="Cancel voice recording"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--danger)] hover:bg-red-500/10 shrink-0"
            >
              <X size={20} />
            </button>
            <div className="flex-1 flex items-center gap-3 h-11 px-4 rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)]">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
              <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatDuration(recordingSec)}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">Recording voice note…</span>
            </div>
            <button
              type="button"
              onClick={stopRecording}
              aria-label="Send voice note"
              className="w-10 h-10 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center shadow-sm shrink-0"
            >
              <Send size={18} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              aria-label="Emoji"
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                showEmojiPicker
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Smile size={21} />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              aria-label="Attach file"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0 transition-colors"
            >
              {isUploading ? <Loader2 size={20} className="animate-spin" /> : <Paperclip size={20} />}
            </button>

            <div className="flex-1 flex items-center min-h-[44px] px-4 py-2 rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)] transition-all">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder="Type a message… (or paste an image)"
                rows={1}
                className="w-full bg-transparent text-[14.5px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none outline-none max-h-[130px]"
              />
            </div>

            {hasContent ? (
              <button
                type="button"
                onClick={handleSend}
                aria-label="Send message"
                className="w-10 h-10 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center shadow-sm transition-transform active:scale-95 shrink-0"
              >
                <Send size={18} className="translate-x-[1px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={isUploading}
                aria-label="Record voice note"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-light)] transition-colors shrink-0"
              >
                <Mic size={21} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
