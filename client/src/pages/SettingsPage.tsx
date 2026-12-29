/*
 * Copyright (c) 2026 Blurz
 */

import { useState } from 'react';
import {
  Palette,
  Bell,
  Shield,
  User,
  LogOut,
  ChevronRight,
  Sun,
  Moon,
  Lock,
  Monitor,
  Smartphone,
  Volume2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useSettings } from '../features/settings/hooks/useSettings';
import { useSessions, useRevokeSession, useRevokeOtherSessions } from '../hooks/useAuth';
import { useUpdateProfile } from '../hooks/useUser';
import { useUIStore, type AccentPalette } from '../store/ui.store';
import { pushService } from '../services/push.service';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { PasswordField } from '../features/auth/components/PasswordField';
import { formatChatListTime } from '../utils/date';

const SECTIONS = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'privacy', label: 'Privacy & Devices', icon: Shield },
  { id: 'account', label: 'Account', icon: User },
];

const ACCENTS: { id: AccentPalette; label: string; swatch: string }[] = [
  { id: 'violet', label: 'Blurz Violet', swatch: '#7c3aed' },
  { id: 'sky', label: 'Telegram Sky', swatch: '#0284c7' },
  { id: 'emerald', label: 'Emerald', swatch: '#059669' },
  { id: 'rose', label: 'Rose', swatch: '#e11d48' },
  { id: 'amber', label: 'Amber', swatch: '#d97706' },
];

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${
        checked ? 'bg-[var(--accent)]' : 'bg-[var(--bg-input)] border border-[var(--border-strong)]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const {
    activeSection,
    setActiveSection,
    user,
    theme,
    setTheme,
    logout,
    showDeleteConfirm,
    setShowDeleteConfirm,
    deleteAccountMutation,
    passwordForm,
    setPasswordField,
    handleChangePassword,
    isChangingPassword,
  } = useSettings();

  const accent = useUIStore((s) => s.accent);
  const setAccent = useUIStore((s) => s.setAccent);
  const showWallpaper = useUIStore((s) => s.showWallpaper);
  const setShowWallpaper = useUIStore((s) => s.setShowWallpaper);
  const soundEnabled = useUIStore((s) => s.soundEnabled);
  const setSoundEnabled = useUIStore((s) => s.setSoundEnabled);

  const updateProfile = useUpdateProfile();
  const { data: sessions = [], isLoading: sessionsLoading } = useSessions();
  const revokeSession = useRevokeSession();
  const revokeOtherSessions = useRevokeOtherSessions();

  const [notifPermission, setNotifPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  );
  const [enablingPush, setEnablingPush] = useState(false);

  const handleTogglePush = async () => {
    setEnablingPush(true);
    try {
      if (notifPermission === 'granted') {
        await pushService.unsubscribeBrowser();
        toast.success('Background push unsubscribed');
      } else {
        const ok = await pushService.subscribeBrowser();
        setNotifPermission(typeof Notification !== 'undefined' ? Notification.permission : 'default');
        if (ok) toast.success('Notifications enabled!');
        else toast.error('Notification permission was not granted');
      }
    } catch {
      toast.error('Failed to update push notifications');
    } finally {
      setEnablingPush(false);
    }
  };

  const fullName = `${user?.first_name ?? ''} ${user?.last_name ?? ''}`.trim();

  return (
    <div className="flex flex-col md:flex-row h-full bg-[var(--bg-app)] overflow-hidden">
      {/* Left Navigation */}
      <aside className="w-full md:w-72 shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-b md:border-b-0 md:border-r border-[var(--border-subtle)] overflow-y-auto">
        <header className="flex items-center px-6 h-16 shrink-0 border-b border-[var(--border-subtle)]">
          <h1 className="text-lg font-bold text-[var(--text-primary)]">Settings</h1>
        </header>

        <div className="p-3 space-y-1">
          <div className="hidden md:flex items-center gap-3 p-3 mb-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]">
            <Avatar src={user?.profile_url} name={fullName} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{fullName}</p>
              <p className="text-xs text-[var(--text-secondary)] truncate">@{user?.username}</p>
            </div>
          </div>

          <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
            {SECTIONS.map((s) => {
              const active = activeSection === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setActiveSection(s.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors shrink-0 md:w-full text-left ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <s.icon size={17} />
                  <span className="flex-1">{s.label}</span>
                  <ChevronRight size={15} className="hidden md:block opacity-50" />
                </button>
              );
            })}
          </div>

          <div className="hidden md:block h-px bg-[var(--border-subtle)] my-2" />

          <button
            onClick={() => logout.mutate()}
            className="hidden md:flex items-center gap-2.5 w-full px-3.5 py-2.5 rounded-xl text-sm font-medium text-[var(--danger)] hover:bg-red-500/10 transition-colors"
          >
            <LogOut size={17} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-8">
        <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
          {/* ── APPEARANCE ──────────────────────────────────────── */}
          {activeSection === 'appearance' && (
            <>
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">Appearance</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                  Customize Blurz to look just the way you like every day.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-6">
                {/* Theme cards */}
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Theme</h3>
                  <div className="grid grid-cols-2 gap-3.5">
                    {(
                      [
                        { id: 'dark', label: 'Dark Mode', icon: Moon, bg: '#0b0e15', fg: '#f1f5f9' },
                        { id: 'light', label: 'Light Mode', icon: Sun, bg: '#f3f5f9', fg: '#0f172a' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setTheme(opt.id)}
                        className={`flex flex-col items-center gap-2.5 p-5 rounded-xl border-2 transition-all ${
                          theme === opt.id
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)]'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                        style={{ backgroundColor: opt.bg, color: opt.fg }}
                      >
                        <opt.icon size={22} />
                        <span className="text-sm font-semibold">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accent Swatches */}
                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
                    Accent Color
                  </h3>
                  <div className="flex flex-wrap gap-2.5">
                    {ACCENTS.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => setAccent(a.id)}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                          accent === a.id
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: a.swatch }}
                        />
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chat Wallpaper toggle */}
                <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center">
                      <Sparkles size={17} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Chat Wallpaper Pattern
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Subtle dot-pattern texture behind conversations
                      </p>
                    </div>
                  </div>
                  <Toggle
                    checked={showWallpaper}
                    onChange={() => setShowWallpaper(!showWallpaper)}
                    label="Toggle chat wallpaper"
                  />
                </div>
              </div>
            </>
          )}

          {/* ── NOTIFICATIONS ───────────────────────────────────── */}
          {activeSection === 'notifications' && (
            <>
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">Notifications</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                  Control push alerts and message sounds.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center">
                      <Bell size={17} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Push & Desktop Notifications
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {notifPermission === 'granted'
                          ? 'Enabled — you receive alerts for incoming messages & calls'
                          : notifPermission === 'denied'
                            ? 'Blocked by browser — allow notifications in site settings'
                            : 'Enable alerts even when Blurz is minimized or closed'}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={notifPermission === 'granted' ? 'secondary' : 'primary'}
                    onClick={handleTogglePush}
                    loading={enablingPush}
                    disabled={notifPermission === 'denied'}
                  >
                    {notifPermission === 'granted' ? 'Enabled' : 'Enable'}
                  </Button>
                </div>

                <div className="h-px bg-[var(--border-subtle)]" />

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center">
                      <Volume2 size={17} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Message Sounds
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Play a soft chime when new messages arrive
                      </p>
                    </div>
                  </div>
                  <Toggle
                    checked={soundEnabled}
                    onChange={() => setSoundEnabled(!soundEnabled)}
                    label="Toggle message sounds"
                  />
                </div>
              </div>
            </>
          )}

          {/* ── PRIVACY & ACTIVE DEVICES ────────────────────────── */}
          {activeSection === 'privacy' && (
            <>
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  Privacy & Active Devices
                </h2>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                  Control your visibility and manage signed-in sessions.
                </p>
              </div>

              {/* Presence & Read Receipts */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Online Status & Last Seen
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Show contacts when you&apos;re online or when you were last active
                    </p>
                  </div>
                  <Toggle
                    checked={user?.show_last_seen !== false}
                    onChange={() =>
                      updateProfile.mutate(
                        { show_last_seen: !(user?.show_last_seen !== false) },
                        { onSuccess: () => toast.success('Privacy preference updated') },
                      )
                    }
                    label="Toggle online and last seen"
                  />
                </div>

                <div className="h-px bg-[var(--border-subtle)]" />

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Read Receipts
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Send blue ticks when you read messages
                    </p>
                  </div>
                  <Toggle
                    checked={user?.show_read_receipts !== false}
                    onChange={() =>
                      updateProfile.mutate(
                        { show_read_receipts: !(user?.show_read_receipts !== false) },
                        { onSuccess: () => toast.success('Privacy preference updated') },
                      )
                    }
                    label="Toggle read receipts"
                  />
                </div>
              </div>

              {/* Active Sessions / Linked Devices */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      Active Devices
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Persistent HttpOnly cookie sessions staying signed in automatically.
                    </p>
                  </div>
                  {sessions.length > 1 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => revokeOtherSessions.mutate()}
                      loading={revokeOtherSessions.isPending}
                    >
                      Sign out others
                    </Button>
                  )}
                </div>

                {sessionsLoading ? (
                  <p className="text-xs text-[var(--text-muted)]">Loading sessions…</p>
                ) : sessions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No active sessions found.</p>
                ) : (
                  <div className="space-y-2">
                    {sessions.map((s) => {
                      const isMobile = /iphone|ipad|android/i.test(s.device_name);
                      return (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center shrink-0">
                              {isMobile ? <Smartphone size={18} /> : <Monitor size={18} />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                  {s.device_name}
                                </p>
                                {s.is_current && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">
                                    This device
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[var(--text-muted)]">
                                {s.ip_address ? `${s.ip_address} · ` : ''}
                                Last active {formatChatListTime(s.last_used_at)}
                              </p>
                            </div>
                          </div>

                          {!s.is_current && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => revokeSession.mutate(s.id)}
                              className="text-[var(--danger)] hover:bg-red-500/10"
                            >
                              Sign out
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ── ACCOUNT & PASSWORD ──────────────────────────────── */}
          {activeSection === 'account' && (
            <>
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">Account</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                  Update your password or permanently delete your account.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Lock size={16} className="text-[var(--accent-light)]" /> Change Password
                </h3>
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                      Current password
                    </label>
                    <PasswordField
                      value={passwordForm.currentPassword}
                      onChange={setPasswordField('currentPassword')}
                      placeholder="Enter current password"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                      New password
                    </label>
                    <PasswordField
                      value={passwordForm.newPassword}
                      onChange={setPasswordField('newPassword')}
                      placeholder="Min 8 characters"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                      Confirm new password
                    </label>
                    <PasswordField
                      value={passwordForm.confirmPassword}
                      onChange={setPasswordField('confirmPassword')}
                      placeholder="Repeat new password"
                    />
                  </div>
                  <Button
                    onClick={handleChangePassword}
                    loading={isChangingPassword}
                    className="mt-1"
                  >
                    Update Password
                  </Button>
                </div>
              </div>

              <div className="rounded-2xl bg-red-500/5 border border-red-500/20 p-6 space-y-3">
                <h3 className="text-sm font-bold text-[var(--danger)] flex items-center gap-2">
                  <Trash2 size={16} /> Danger Zone
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Deleting your account permanently removes your profile and messages. This cannot be undone.
                </p>

                {!showDeleteConfirm ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    Delete Account
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <span className="text-xs font-semibold text-[var(--danger)]">
                      Are you completely sure?
                    </span>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => deleteAccountMutation.mutate()}
                      loading={deleteAccountMutation.isPending}
                    >
                      Yes, Delete Forever
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowDeleteConfirm(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
