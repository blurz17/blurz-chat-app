/*
 * Copyright (c) 2026 Blurz
 */

import { useRef, useState, useEffect } from 'react';
import { Play, Pause } from 'lucide-react';
import { formatDuration } from '../../../utils/date';

interface AudioBubbleProps {
  src: string;
  isMine: boolean;
  durationMs?: number | null;
  waveform?: number[] | null;
}

const DEFAULT_BARS = [
  0.3, 0.55, 0.8, 0.45, 0.7, 0.95, 0.6, 0.4, 0.85, 0.5,
  0.65, 0.9, 0.45, 0.35, 0.75, 0.6, 0.5, 0.8, 0.4, 0.6,
  0.7, 0.5, 0.35, 0.65,
];

const SPEEDS = [1, 1.5, 2] as const;

export default function AudioBubble({ src, isMine, durationMs, waveform }: AudioBubbleProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationMs ? durationMs / 1000 : 0);
  const [speedIdx, setSpeedIdx] = useState(0);

  const bars = waveform && waveform.length >= 8 ? waveform : DEFAULT_BARS;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrentTime(audio.currentTime);
    const onMeta = () => {
      if (isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = SPEEDS[speedIdx];
      void audio.play();
      setPlaying(true);
    }
  };

  const cycleSpeed = () => {
    const next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    if (audioRef.current) audioRef.current.playbackRate = SPEEDS[next];
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="flex items-center gap-3 min-w-[220px] sm:min-w-[250px] py-1">
      <audio ref={audioRef} src={src} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause audio' : 'Play audio'}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
        }`}
      >
        {playing ? <Pause size={16} /> : <Play size={16} className="translate-x-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1.5">
        {/* Interactive waveform scrubber */}
        <div
          className="flex items-center gap-[2.5px] h-7 cursor-pointer"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            if (audioRef.current && duration > 0) {
              audioRef.current.currentTime = ratio * duration;
              setCurrentTime(ratio * duration);
            }
          }}
        >
          {bars.map((amp, idx) => {
            const filled = idx / bars.length <= progress;
            return (
              <span
                key={idx}
                className="flex-1 rounded-full transition-colors"
                style={{
                  height: `${Math.max(18, Math.round(amp * 100))}%`,
                  backgroundColor: filled
                    ? isMine
                      ? '#ffffff'
                      : 'var(--accent)'
                    : isMine
                      ? 'rgba(255,255,255,0.32)'
                      : 'var(--border-strong)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className={isMine ? 'text-white/75' : 'text-[var(--text-secondary)]'}>
            {formatDuration(playing ? currentTime : duration)}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors ${
              isMine
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-[var(--bg-input)] hover:bg-[var(--bg-active)] text-[var(--text-secondary)]'
            }`}
          >
            {SPEEDS[speedIdx]}x
          </button>
        </div>
      </div>
    </div>
  );
}
