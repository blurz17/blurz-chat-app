/*
 * Copyright (c) 2026 Blurz
 */

import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { MessageCircle, Users, Settings, Moon, Sun, Star } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { useUIStore } from '../../store/ui.store';
import { useChats } from '../../hooks/useChats';
import { Avatar } from '../ui/Avatar';

export default function NavRail() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const toggleRightDrawer = useUIStore((s) => s.toggleRightDrawer);
  const { data: chats = [] } = useChats();

  const totalUnread = useMemo(
    () => chats.reduce((sum, c) => sum + (c.is_archived ? 0 : c.unread_count || 0), 0),
    [chats],
  );

  const fullName = `${user?.first_name ?? ''} ${user?.last_name ?? ''}`.trim() || user?.username || 'Profile';

  const navItems = [
    { path: '/chat', icon: MessageCircle, label: 'Chats', badge: totalUnread },
    { path: '/contacts', icon: Users, label: 'Contacts', badge: 0 },
  ];

  return (
    <nav
      id="desktop-nav-rail"
      className="hidden md:flex flex-col items-center w-[68px] shrink-0 py-3 bg-[var(--bg-rail)] border-r border-[var(--border-subtle)] select-none"
    >
      {/* Clean transparent Blurz logo */}
      <button
        onClick={() => navigate('/chat')}
        className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 transition-transform duration-150 hover:scale-105 active:scale-95"
        title="Blurz Chat"
        aria-label="Blurz Chat"
      >
        <img src="/blurz-logo.png" alt="Blurz" className="w-12 h-12 object-contain" />
      </button>

      <div className="w-8 h-px bg-[var(--border-subtle)] mb-3" />

      {/* Primary Nav */}
      <div className="flex flex-col items-center gap-1.5 w-full px-2.5">
        {navItems.map((item) => {
          const isActive = location.pathname.startsWith(item.path);
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              title={item.label}
              className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <span className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[var(--accent)]" />
              )}
              <item.icon size={21} strokeWidth={isActive ? 2.2 : 1.9} />
              {item.badge > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}

        <button
          onClick={() => {
            if (!location.pathname.startsWith('/chat')) navigate('/chat');
            toggleRightDrawer('starred');
          }}
          aria-label="Starred Messages"
          title="Starred Messages"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Star size={20} strokeWidth={1.9} />
        </button>
      </div>

      <div className="flex-1" />

      {/* Bottom utility actions */}
      <div className="flex flex-col items-center gap-1.5 w-full px-2.5">
        <button
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        <button
          onClick={() => navigate('/settings')}
          aria-label="Settings"
          title="Settings"
          className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
            location.pathname.startsWith('/settings')
              ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings size={20} />
        </button>

        <button
          onClick={() => navigate('/profile')}
          aria-label={fullName}
          title={fullName}
          className={`mt-1 p-0.5 rounded-full transition-all ${
            location.pathname.startsWith('/profile')
              ? 'ring-2 ring-[var(--accent)]'
              : 'hover:ring-2 hover:ring-[var(--border-strong)]'
          }`}
        >
          <Avatar src={user?.profile_url} name={fullName} size="sm" />
        </button>
      </div>
    </nav>
  );
}
