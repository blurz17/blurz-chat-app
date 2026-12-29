/*
 * Copyright (c) 2026 Blurz
 *
 * Global WebRTC Voice & Video Call Provider:
 * - Uses WebSocket signaling (`call:initiate`, `call:ring`, `call:accept`, `call:reject`,
 *   `call:offer`, `call:answer`, `call:ice`, `call:hangup`, `call:media_state`)
 * - Fetches STUN + TURN servers from GET /api/v1/calls/ice-servers
 * - Renders Incoming Call banner/modal + Active Call overlay (fullscreen or floating PiP)
 * - Supports Mute Mic, Toggle Video, Screen Share, and live call timer
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useWebSocketContext } from './WebSocketProvider';
import { callsService } from '../services/calls.service';
import { startRingtone } from '../lib/sound';
import { Avatar } from '../components/ui/Avatar';
import { formatDuration } from '../utils/date';

export type CallType = 'audio' | 'video';
export type CallPhase = 'idle' | 'calling' | 'ringing' | 'connecting' | 'connected';

interface ActiveCallState {
  callId: string | null;
  chatId: string;
  peerId: string;
  peerName: string;
  peerAvatar?: string | null;
  callType: CallType;
  phase: CallPhase;
  isCaller: boolean;
}

interface CallContextValue {
  activeCall: ActiveCallState | null;
  startCall: (opts: {
    chatId: string;
    peerId: string;
    peerName: string;
    peerAvatar?: string | null;
    callType: CallType;
  }) => void;
}

const CallContext = createContext<CallContextValue>({
  activeCall: null,
  startCall: () => {},
});

export function useCall() {
  return useContext(CallContext);
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { sendSignal, subscribeCallSignals } = useWebSocketContext();

  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  activeCallRef.current = activeCall;

  const stopRing = useCallback(() => {
    if (stopRingtoneRef.current) {
      stopRingtoneRef.current();
      stopRingtoneRef.current = null;
    }
  }, []);

  const cleanupCall = useCallback(() => {
    stopRing();
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    setActiveCall(null);
    setIsMuted(false);
    setIsVideoOff(false);
    setIsScreenSharing(false);
    setIsMinimized(false);
    setElapsedSec(0);
  }, [stopRing]);

  const attachStreamsToMediaElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, []);

  // Re-attach video elements when toggling PiP/fullscreen or phase
  useEffect(() => {
    attachStreamsToMediaElements();
  }, [activeCall?.phase, isMinimized, isVideoOff, attachStreamsToMediaElements]);

  // Call duration timer
  useEffect(() => {
    if (activeCall?.phase !== 'connected') return;
    setElapsedSec(0);
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [activeCall?.phase]);

  const createPeerConnection = useCallback(
    async (callId: string, targetUserId: string, callType: CallType) => {
      const iceServers = await callsService.getIceServers();
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video',
      });
      localStreamRef.current = stream;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => remoteStream.addTrack(track));
        attachStreamsToMediaElements();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'call:ice',
            call_id: callId,
            target_user_id: targetUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) => (prev ? { ...prev, phase: 'connected' } : prev));
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupCall();
        }
      };

      attachStreamsToMediaElements();
      return pc;
    },
    [attachStreamsToMediaElements, cleanupCall, sendSignal],
  );

  const startCall = useCallback(
    ({
      chatId,
      peerId,
      peerName,
      peerAvatar,
      callType,
    }: {
      chatId: string;
      peerId: string;
      peerName: string;
      peerAvatar?: string | null;
      callType: CallType;
    }) => {
      if (activeCallRef.current) {
        toast.error('You are already on a call');
        return;
      }
      const ok = sendSignal({
        type: 'call:initiate',
        chat_id: chatId,
        call_type: callType,
      });
      if (!ok) {
        toast.error('Cannot start call while disconnected');
        return;
      }
      setActiveCall({
        callId: null,
        chatId,
        peerId,
        peerName,
        peerAvatar,
        callType,
        phase: 'calling',
        isCaller: true,
      });
    },
    [sendSignal],
  );

  const handleAcceptCall = useCallback(async () => {
    const call = activeCallRef.current;
    if (!call || !call.callId) return;
    stopRing();
    setActiveCall((prev) => (prev ? { ...prev, phase: 'connecting' } : prev));
    try {
      await createPeerConnection(call.callId, call.peerId, call.callType);
      sendSignal({ type: 'call:accept', call_id: call.callId });
    } catch {
      toast.error('Could not access microphone/camera');
      sendSignal({ type: 'call:reject', call_id: call.callId });
      cleanupCall();
    }
  }, [cleanupCall, createPeerConnection, sendSignal, stopRing]);

  const handleRejectCall = useCallback(() => {
    const call = activeCallRef.current;
    if (call?.callId) {
      sendSignal({ type: 'call:reject', call_id: call.callId });
    }
    cleanupCall();
  }, [cleanupCall, sendSignal]);

  const handleHangup = useCallback(() => {
    const call = activeCallRef.current;
    if (call?.callId) {
      sendSignal({ type: 'call:hangup', call_id: call.callId });
    }
    cleanupCall();
  }, [cleanupCall, sendSignal]);

  const toggleMute = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const nextMuted = !isMuted;
    tracks.forEach((t) => (t.enabled = !nextMuted));
    setIsMuted(nextMuted);
    if (activeCallRef.current?.callId) {
      sendSignal({
        type: 'call:media_state',
        call_id: activeCallRef.current.callId,
        target_user_id: activeCallRef.current.peerId,
        muted: nextMuted,
      });
    }
  }, [isMuted, sendSignal]);

  const toggleVideo = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    const nextOff = !isVideoOff;
    tracks.forEach((t) => (t.enabled = !nextOff));
    setIsVideoOff(nextOff);
  }, [isVideoOff]);

  const toggleScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc) return;
    if (isScreenSharing) {
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) await sender.replaceTrack(camTrack);
      setIsScreenSharing(false);
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && screenTrack) {
        await sender.replaceTrack(screenTrack);
        setIsScreenSharing(true);
        screenTrack.onended = () => {
          const camTrack = localStreamRef.current?.getVideoTracks()[0];
          if (camTrack) void sender.replaceTrack(camTrack);
          setIsScreenSharing(false);
        };
      }
    } catch {
      // User cancelled screen picker
    }
  }, [isScreenSharing]);

  // Listen to WebSocket call signaling events
  useEffect(() => {
    return subscribeCallSignals(async (data) => {
      const type = String(data.type || '');
      const call = activeCallRef.current;

      if (type === 'call:created') {
        setActiveCall((prev) =>
          prev
            ? {
                ...prev,
                callId: String(data.call_id),
                peerId: String(data.target_user_id || prev.peerId),
              }
            : prev,
        );
        return;
      }

      if (type === 'call:ring') {
        const incomingId = String(data.call_id);
        if (activeCallRef.current) {
          sendSignal({ type: 'call:busy', call_id: incomingId });
          return;
        }
        setActiveCall({
          callId: incomingId,
          chatId: String(data.chat_id),
          peerId: String(data.caller_id),
          peerName: String(data.caller_name || 'Incoming call'),
          peerAvatar: (data.caller_avatar as string) ?? null,
          callType: (data.call_type as CallType) || 'audio',
          phase: 'ringing',
          isCaller: false,
        });
        stopRing();
        stopRingtoneRef.current = startRingtone();
        return;
      }

      if (type === 'call:answered_elsewhere') {
        if (call && call.callId === String(data.call_id)) {
          cleanupCall();
        }
        return;
      }

      if (type === 'call:accepted') {
        if (!call || !call.callId) return;
        setActiveCall((prev) => (prev ? { ...prev, phase: 'connecting' } : prev));
        try {
          const pc = await createPeerConnection(call.callId, call.peerId, call.callType);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: 'call:offer',
            call_id: call.callId,
            target_user_id: call.peerId,
            sdp: offer,
          });
        } catch {
          toast.error('Could not start media stream');
          handleHangup();
        }
        return;
      }

      if (type === 'call:offer') {
        const pc = pcRef.current;
        if (!pc || !call?.callId) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp as RTCSessionDescriptionInit));
          for (const ice of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(ice));
          }
          pendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({
            type: 'call:answer',
            call_id: call.callId,
            target_user_id: String(data.from_user_id || call.peerId),
            sdp: answer,
          });
        } catch (err) {
          console.error('[Call] Offer handling failed:', err);
          handleHangup();
        }
        return;
      }

      if (type === 'call:answer') {
        const pc = pcRef.current;
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp as RTCSessionDescriptionInit));
          for (const ice of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(ice));
          }
          pendingIceRef.current = [];
        } catch (err) {
          console.error('[Call] Answer handling failed:', err);
        }
        return;
      }

      if (type === 'call:ice') {
        const candidate = data.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) return;
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(candidate);
        }
        return;
      }

      if (type === 'call:reject' || type === 'call:busy' || type === 'call:hangup') {
        if (type === 'call:reject') toast('Call declined');
        if (type === 'call:busy') toast('User is busy on another call');
        cleanupCall();
      }
    });
  }, [cleanupCall, createPeerConnection, handleHangup, sendSignal, stopRing, subscribeCallSignals]);

  return (
    <CallContext.Provider value={{ activeCall, startCall }}>
      {children}

      {/* Hidden remote audio element ensures audio plays even when minimized */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* ── Incoming Call Modal ────────────────────────────────────── */}
      {activeCall && activeCall.phase === 'ringing' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-8 text-center shadow-2xl">
            <div className="relative mx-auto w-fit mb-5">
              <div className="absolute inset-0 rounded-full bg-[var(--accent)] opacity-30 animate-ping" />
              <Avatar src={activeCall.peerAvatar} name={activeCall.peerName} size="2xl" />
            </div>
            <h3 className="text-xl font-bold text-[var(--text-primary)]">{activeCall.peerName}</h3>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Incoming {activeCall.callType} call…
            </p>

            <div className="flex items-center justify-center gap-8 mt-8">
              <button
                onClick={handleRejectCall}
                className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                aria-label="Decline call"
              >
                <PhoneOff size={24} />
              </button>
              <button
                onClick={handleAcceptCall}
                className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                aria-label="Accept call"
              >
                {activeCall.callType === 'video' ? <Video size={24} /> : <Phone size={24} />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Active Call Overlay (Fullscreen or Minimized PiP) ──────── */}
      {activeCall && activeCall.phase !== 'ringing' && (
        <div
          className={
            isMinimized
              ? 'fixed bottom-20 right-4 md:bottom-6 md:right-6 z-[95] w-72 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-fade-in'
              : 'fixed inset-0 z-[95] bg-[#07090e] flex flex-col animate-fade-in'
          }
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between px-4 py-3 bg-black/40 backdrop-blur-md z-10">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar src={activeCall.peerAvatar} name={activeCall.peerName} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{activeCall.peerName}</p>
                <p className="text-xs text-slate-300">
                  {activeCall.phase === 'calling'
                    ? 'Ringing…'
                    : activeCall.phase === 'connecting'
                      ? 'Connecting…'
                      : formatDuration(elapsedSec)}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsMinimized((m) => !m)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
              aria-label={isMinimized ? 'Expand call' : 'Minimize call'}
            >
              {isMinimized ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
            </button>
          </div>

          {/* Video / Audio Stage */}
          {!isMinimized && (
            <div className="relative flex-1 flex items-center justify-center overflow-hidden">
              {activeCall.callType === 'video' ? (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-cover"
                  />
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="absolute bottom-4 right-4 w-32 sm:w-44 aspect-video rounded-xl object-cover border border-white/20 shadow-xl bg-black"
                  />
                </>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <Avatar src={activeCall.peerAvatar} name={activeCall.peerName} size="2xl" />
                  <p className="text-xl font-bold text-white">{activeCall.peerName}</p>
                  <p className="text-sm text-slate-400">
                    {activeCall.phase === 'connected' ? formatDuration(elapsedSec) : 'Calling…'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Controls */}
          <div className="flex items-center justify-center gap-3 px-4 py-4 bg-black/50 backdrop-blur-md">
            <button
              onClick={toggleMute}
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                isMuted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <MicOff size={19} /> : <Mic size={19} />}
            </button>

            {activeCall.callType === 'video' && (
              <>
                <button
                  onClick={toggleVideo}
                  className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                    isVideoOff ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title={isVideoOff ? 'Turn on camera' : 'Turn off camera'}
                >
                  {isVideoOff ? <VideoOff size={19} /> : <Video size={19} />}
                </button>
                <button
                  onClick={toggleScreenShare}
                  className={`hidden sm:flex w-11 h-11 rounded-full items-center justify-center transition-colors ${
                    isScreenSharing ? 'bg-[var(--accent)] text-white' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title="Share screen"
                >
                  <MonitorUp size={19} />
                </button>
              </>
            )}

            <button
              onClick={handleHangup}
              className="w-12 h-11 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
              aria-label="End call"
              title="End call"
            >
              <PhoneOff size={20} />
            </button>
          </div>
        </div>
      )}
    </CallContext.Provider>
  );
}
