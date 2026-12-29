/*
 * Copyright (c) 2026 Blurz
 */

import { useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useUpdateProfile, ME_KEY } from '../../../hooks/useUser';
import { mediaService } from '../../../services/media.service';

export function useProfileForm() {
  const { data: user, isLoading } = useCurrentUser();
  const updateMutation = useUpdateProfile();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    username: '',
    first_name: '',
    last_name: '',
    bio: '',
  });
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) {
      setForm({
        username: user.username || '',
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        bio: user.bio || '',
      });
    }
  }, [user]);

  const setFieldValue =
    (key: 'username' | 'first_name' | 'last_name' | 'bio') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const isDirty = Boolean(
    user &&
      (form.username !== (user.username || '') ||
        form.first_name !== (user.first_name || '') ||
        form.last_name !== (user.last_name || '') ||
        form.bio !== (user.bio || '')),
  );

  const handleSave = (e?: React.FormEvent) => {
    e?.preventDefault();
    updateMutation.mutate(form, {
      onSuccess: () => toast.success('Profile updated!'),
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be less than 5MB');
      return;
    }

    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast.error('Only JPG, PNG and WEBP images are allowed');
      return;
    }

    setIsUploading(true);
    toast
      .promise(
        mediaService.uploadProfilePicture(file).then(() => {
          queryClient.invalidateQueries({ queryKey: ME_KEY });
        }),
        {
          loading: 'Uploading profile picture…',
          success: 'Profile picture updated!',
          error: 'Failed to upload image',
        },
      )
      .finally(() => {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      });
  };

  const fullName = `${user?.first_name ?? ''} ${user?.last_name ?? ''}`.trim();

  return {
    user,
    isLoading,
    form,
    isDirty,
    setFieldValue,
    handleSave,
    handleFileChange,
    isUploading,
    fileInputRef,
    fullName,
    isSaving: updateMutation.isPending,
  };
}
