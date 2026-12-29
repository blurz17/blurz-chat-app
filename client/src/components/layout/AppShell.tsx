/*
 * Copyright (c) 2026 Blurz
 */

import { Outlet, useLocation } from 'react-router';
import { WifiOff, Loader2 } from 'lucide-react';
import NavRail from './NavRail';
import MobileTabBar from './MobileTabBar';
import { useUIStore } from '../../store/ui.store';
import { useCurrentUser } from '../../hooks/useUser';
import { WebSocketProvider } from '../../providers/WebSocketProvider';
import { CallProvider } from '../../providers/CallProvider';

function ConnectionStatusBanner() {
  const connectionState = useUIStore((s) => s.connectionState);
  if (connectionState === 'connected' || connectionState === 'connecting') return null;

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <div className="flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium bg-amber-500/15 text-amber-300 border-b border-amber-500/20 shrink-0">
      {isOffline ? (
        <>
          <WifiOff size={13} />
          <span>You&apos;re offline — messages will be queued and sent automatically.</span>
        </>
      ) : (
        <>
          <Loader2 size={13} className="animate-spin" />
          <span>Reconnecting to Blurz…</span>
        </>
      )}
    </div>
  );
}

function AppShellInner() {
  useCurrentUser();

  const activeChatId = useUIStore((s) => s.activeChatId);
  const location = useLocation();
  const isInChat = location.pathname.startsWith('/chat') && !!activeChatId;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-app)]">
      <NavRail />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <ConnectionStatusBanner />
        <main
          className={`flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden ${
            isInChat ? '' : 'pb-15 md:pb-0'
          }`}
        >
          <Outlet />
        </main>
      </div>

      {!isInChat && <MobileTabBar />}
    </div>
  );
}

export default function AppShell() {
  return (
    <WebSocketProvider>
      <CallProvider>
        <AppShellInner />
      </CallProvider>
    </WebSocketProvider>
  );
}
