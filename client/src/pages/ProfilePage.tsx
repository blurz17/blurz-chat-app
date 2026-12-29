/*
 * Copyright (c) 2026 Blurz
 */

import { Camera, Mail, Phone, User, Loader2, CheckCircle2, LogOut } from 'lucide-react';
import { useLogout } from '../hooks/useAuth';
import { Avatar } from '../components/ui/Avatar';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { useProfileForm } from '../features/profile/hooks/useProfileForm';

export default function ProfilePage() {
  const {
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
    isSaving,
  } = useProfileForm();

  const logoutMutation = useLogout();

  return (
    <div className="flex flex-col h-full bg-[var(--bg-app)] overflow-hidden">
      <header className="flex items-center justify-between px-6 h-16 shrink-0 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)]">
        <h1 className="text-lg font-bold text-[var(--text-primary)]">Profile</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-5 sm:p-8">
        <div className="w-full max-w-xl mx-auto space-y-6 animate-fade-in">
          {isLoading ? (
            <div className="flex flex-col items-center gap-4 py-12">
              <Skeleton variant="circle" className="w-24 h-24" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3.5 w-52" />
            </div>
          ) : (
            <>
              {/* Hero Avatar Card */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-7 flex flex-col sm:flex-row items-center gap-5">
                <div className="relative shrink-0">
                  <Avatar src={user?.profile_url} name={fullName} size="2xl" />
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    title="Change profile photo"
                    aria-label="Change profile photo"
                    className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center border-2 border-[var(--bg-surface)] shadow-md transition-transform active:scale-95"
                  >
                    {isUploading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Camera size={15} />
                    )}
                  </button>
                </div>

                <div className="text-center sm:text-left min-w-0 flex-1">
                  <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                    <h2 className="text-xl font-bold text-[var(--text-primary)] truncate">
                      {fullName || 'Blurz User'}
                    </h2>
                    {user?.is_verified && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400">
                        <CheckCircle2 size={12} /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] mt-0.5">@{user?.username}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1 truncate">{user?.email}</p>
                </div>
              </div>

              {/* Account Details Form */}
              <form
                onSubmit={handleSave}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-7 space-y-5"
              >
                <div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    Personal Information
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    This is how your contacts see you on Blurz.
                  </p>
                </div>

                <Input
                  label="Username"
                  value={form.username}
                  onChange={setFieldValue('username')}
                  icon={<User size={16} />}
                  maxLength={20}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="First name"
                    value={form.first_name}
                    onChange={setFieldValue('first_name')}
                    maxLength={50}
                  />
                  <Input
                    label="Last name"
                    value={form.last_name}
                    onChange={setFieldValue('last_name')}
                    maxLength={50}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="profile-bio"
                      className="text-[13px] font-medium text-[var(--text-secondary)]"
                    >
                      About / Bio
                    </label>
                    <span className="text-xs text-[var(--text-muted)]">
                      {form.bio.length}/150
                    </span>
                  </div>
                  <textarea
                    id="profile-bio"
                    value={form.bio}
                    onChange={setFieldValue('bio')}
                    placeholder="Hey there! I am using Blurz."
                    maxLength={150}
                    rows={3}
                    className="w-full rounded-xl p-3.5 text-sm bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-ring)] resize-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <Input
                    label="Email"
                    value={user?.email ?? ''}
                    icon={<Mail size={16} />}
                    disabled
                    hint="Email cannot be changed"
                  />
                  <Input
                    label="Phone"
                    value={user?.phone ?? ''}
                    icon={<Phone size={16} />}
                    disabled
                    hint="Phone cannot be changed"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    type="submit"
                    loading={isSaving}
                    disabled={!isDirty}
                    className="w-full sm:w-auto min-w-[140px]"
                  >
                    Save Changes
                  </Button>
                </div>
              </form>

              {/* Sign Out Card */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Sign out of this device
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Clears your cookie session on this browser only.
                  </p>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => logoutMutation.mutate()}
                  loading={logoutMutation.isPending}
                >
                  <LogOut size={15} /> Sign Out
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
