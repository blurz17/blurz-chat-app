/*
 * Copyright (c) 2026 Blurz
 */

import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router';
import { useAuthStore } from './store/auth.store';
import { useUIStore } from './store/ui.store';
import { refreshAccessTokenOnce } from './lib/axios';
import AppShell from './components/layout/AppShell';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ContactsPage = lazy(() => import('./pages/ContactsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const TermsOfServicePage = lazy(() => import('./pages/TermsOfServicePage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const LicensePage = lazy(() => import('./pages/LicensePage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));

function SplashLoader() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[var(--bg-app)]">
      <img src="/blurz-logo.png" alt="Blurz" className="w-16 h-16 object-contain animate-pulse" />
      <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authStatus = useAuthStore((s) => s.authStatus);
  if (authStatus === 'booting') return <SplashLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PublicRoute({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authStatus = useAuthStore((s) => s.authStatus);
  if (authStatus === 'booting') return <SplashLoader />;
  if (isAuthenticated) return <Navigate to="/chat" replace />;
  return <>{children}</>;
}

export default function App() {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const setBootFinished = useAuthStore((s) => s.setBootFinished);
  const theme = useUIStore((s) => s.theme);
  const accent = useUIStore((s) => s.accent);

  // Sync theme + accent palette to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent);
  }, [accent]);

  // Silent HttpOnly cookie session bootstrap on startup ("Stay Signed In")
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await refreshAccessTokenOnce();
      if (!cancelled) {
        setBootFinished(Boolean(token));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setBootFinished]);

  // Global forced logout event (when refresh fails or remote device revoked session)
  useEffect(() => {
    const handleAuthError = () => {
      logout();
      navigate('/login', { replace: true });
    };
    window.addEventListener('auth-error', handleAuthError);
    return () => window.removeEventListener('auth-error', handleAuthError);
  }, [logout, navigate]);

  return (
    <Suspense fallback={<SplashLoader />}>
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/signup" element={<PublicRoute><SignupPage /></PublicRoute>} />
        <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
        <Route path="/reset-password/:token" element={<PublicRoute><ResetPasswordPage /></PublicRoute>} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/license" element={<LicensePage />} />

        {/* Protected App Shell */}
        <Route path="/" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
          <Route index element={<Navigate to="/chat" replace />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="chat/:id" element={<ChatPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
