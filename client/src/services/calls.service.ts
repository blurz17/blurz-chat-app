/*
 * Copyright (c) 2026 Blurz
 *
 * WebRTC ICE server config and call history service.
 */

import api from '../lib/axios';

export interface CallLogItem {
  id: string;
  chat_id: string;
  caller_id: string;
  call_type: 'audio' | 'video';
  status: 'ringing' | 'answered' | 'missed' | 'rejected' | 'ended';
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_sec: number;
}

export const callsService = {
  getIceServers: async (): Promise<RTCIceServer[]> => {
    try {
      const res = await api.get<{ ice_servers: RTCIceServer[] }>('/calls/ice-servers');
      return res.data.ice_servers;
    } catch {
      return [{ urls: ['stun:stun.l.google.com:19302'] }];
    }
  },

  getCallHistory: async (): Promise<CallLogItem[]> => {
    const res = await api.get<CallLogItem[]>('/calls/history');
    return res.data;
  },
};
