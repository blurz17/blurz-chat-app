/*
 * Copyright (c) 2026 Blurz
 */

import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { MessageCircle, Users, Settings, User } from 'lucide-react';
import { useChats } from '../../hooks/useChats';

export default function MobileTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: chats = [] } = useChats();

  const totalUnread = useMemo(
    () => chats.reduce((sum, c) => sum + (c.is_archived ? 0 : c.unread_count || 0), 0),
    [chats],
  );

  const tabs = [
    { path: '/chat', icon: MessageCircle, label: 'Chats', badge: totalUnread },
    { path: '/contacts', icon: Users, label: 'People', badge: 0 },
    { path: '/settings', icon: Settings, label: 'Settings', badge: 0 },
    { path: '/profile', icon: User, label: 'Profile', badge: 0 },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-[var(--bg-rail)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] flex items-center justify-around px-2 pb-[env(safe-area-inset-bottom)]">
      {tabs.map((tab) => {
        const isActive = location.pathname.startsWith(tab.path);
        return (
          <button
            key={tab.path}
            onClick={() => navigate(tab.path)}
            className={`relative flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              isActive ? 'text-[var(--accent-light)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <div className="relative">
              <tab.icon size={21} strokeWidth={isActive ? 2.2 : 1.8} />
              {tab.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
