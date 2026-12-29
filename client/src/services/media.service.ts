/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import axios from 'axios';
import api from '../lib/axios';
import type { Message } from '../types/message.types';

export interface UploadChatMediaOptions {
  caption?: string;
  replyToId?: string | null;
  audioDurationMs?: number;
  waveform?: number[];
  clientTempId?: string;
  onProgress?: (percent: number) => void;
}

export const mediaService = {
  uploadChatMedia: async (
    chatId: string,
    file: File,
    opts?: UploadChatMediaOptions,
  ): Promise<Message> => {
    let category = 'file';
    if (file.type.startsWith('image/')) category = 'image';
    else if (file.type.startsWith('video/')) category = 'video';
    else if (file.type.startsWith('audio/')) category = 'audio';
    else if (file.type === 'application/pdf') category = 'document';

    const signRes = await api.post('/media/sign-upload', { category });
    const { timestamp, signature, cloud_name, api_key, folder, resource_type } = signRes.data;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', api_key);
    formData.append('timestamp', timestamp);
    formData.append('signature', signature);
    formData.append('folder', folder);

    const uploadUrl = `https://api.cloudinary.com/v1_1/${cloud_name}/${resource_type}/upload`;
    const cloudRes = await axios.post(uploadUrl, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (evt.total && opts?.onProgress) {
          opts.onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });

    const confirmRes = await api.post('/media/confirm-upload', {
      chat_id: chatId,
      secure_url: cloudRes.data.secure_url,
      public_id: cloudRes.data.public_id,
      resource_type: cloudRes.data.resource_type,
      original_filename: file.name,
      file_size: file.size,
      file_mime: file.type || 'application/octet-stream',
      caption: opts?.caption || null,
      reply_to_id: opts?.replyToId || null,
      audio_duration_ms: opts?.audioDurationMs ?? null,
      waveform: opts?.waveform ?? null,
      client_temp_id: opts?.clientTempId ?? null,
    });

    return confirmRes.data;
  },

  uploadImageForAvatar: async (file: File): Promise<string> => {
    const signRes = await api.post('/media/sign-upload', { category: 'profile' });
    const { timestamp, signature, cloud_name, api_key, folder, resource_type, transformation } =
      signRes.data;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', api_key);
    formData.append('timestamp', timestamp);
    formData.append('signature', signature);
    formData.append('folder', folder);
    if (transformation) formData.append('transformation', transformation);

    const uploadUrl = `https://api.cloudinary.com/v1_1/${cloud_name}/${resource_type}/upload`;
    const cloudRes = await axios.post(uploadUrl, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return cloudRes.data.secure_url as string;
  },

  uploadProfilePicture: async (file: File): Promise<{ message: string; profile_url: string }> => {
    const signRes = await api.post('/media/sign-upload', { category: 'profile' });
    const { timestamp, signature, cloud_name, api_key, folder, resource_type, transformation } =
      signRes.data;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', api_key);
    formData.append('timestamp', timestamp);
    formData.append('signature', signature);
    formData.append('folder', folder);
    if (transformation) formData.append('transformation', transformation);

    const uploadUrl = `https://api.cloudinary.com/v1_1/${cloud_name}/${resource_type}/upload`;
    const cloudRes = await axios.post(uploadUrl, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    const confirmRes = await api.post('/media/confirm-profile-upload', {
      secure_url: cloudRes.data.secure_url,
      public_id: cloudRes.data.public_id,
    });
    return confirmRes.data;
  },
};
