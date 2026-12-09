import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ShieldAlert, Clock, LogOut, RefreshCw } from 'lucide-react';
import { api, TOKEN_STORAGE_KEY } from '../services/api';
import { ROLES } from '../services/mockBackend';

const AuthContext = createContext(null);

export const PAGE_PERMISSIONS = {
  patients: [ROLES.WORKER, ROLES.ADMIN],
  screening: [ROLES.WORKER],
  results: [ROLES.WORKER, ROLES.OPHTHALMOLOGIST, ROLES.ADMIN],
  queue: [ROLES.OPHTHALMOLOGIST, ROLES.ADMIN],
  history: [ROLES.WORKER, ROLES.OPHTHALMOLOGIST, ROLES.ADMIN],
  admin: [ROLES.ADMIN],
};

export function getDefaultRouteForRole(role) {
  if (role === ROLES.WORKER) return 'patients';
  if (role === ROLES.OPHTHALMOLOGIST) return 'queue';
  if (role === ROLES.ADMIN) return 'admin';
  return 'history';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({
    iqaThreshold: 65,
    claheEnabled: true,
    claheClipLimit: 2.0,
    claheTileSize: '8x8',
    diseaseThresholds: { DR: 50, Glaucoma: 50, AMD: 50, HR: 50 },
    tierCutoffs: { moderate: 35, high: 70 },
    sessionTimeoutMinutes: 15,
    modelFaultSimulated: false,
    maxFileSizeMb: 10,
  });
  const [loading, setLoading] = useState(true);
  const [showTimeoutModal, setShowTimeoutModal] = useState(false);
  const [countdownSec, setCountdownSec] = useState(60);

  const lastActivityRef = useRef(Date.now());

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.getMe();
      setUser(res.data.user);
      if (res.data.settings) setSettings(res.data.settings);
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (credentials) => {
    const res = await api.login(credentials);
    localStorage.setItem(TOKEN_STORAGE_KEY, res.data.access_token);
    setUser(res.data.user);
    lastActivityRef.current = Date.now();
    setShowTimeoutModal(false);
    try {
      const me = await api.getMe();
      if (me.data.settings) setSettings(me.data.settings);
    } catch {
      // ignore
    }
    return res.data.user;
  };

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
    setShowTimeoutModal(false);
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await api.getSettings();
      setSettings(res.data);
    } catch {
      // ignore
    }
  }, []);

  const stayLoggedIn = () => {
    lastActivityRef.current = Date.now();
    setShowTimeoutModal(false);
    setCountdownSec(60);
  };

  // Inactivity timer
  useEffect(() => {
    if (!user) return undefined;

    const resetActivity = () => {
      if (!showTimeoutModal) {
        lastActivityRef.current = Date.now();
      }
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, resetActivity, { passive: true }));

    const interval = setInterval(() => {
      const timeoutMs = Math.max(1, Number(settings.sessionTimeoutMinutes || 15)) * 60 * 1000;
      const warnBeforeMs = Math.min(60000, timeoutMs * 0.25);
      const elapsed = Date.now() - lastActivityRef.current;

      if (!showTimeoutModal && elapsed >= timeoutMs - warnBeforeMs) {
        const remaining = Math.max(10, Math.ceil((timeoutMs - elapsed) / 1000));
        setCountdownSec(remaining);
        setShowTimeoutModal(true);
      } else if (showTimeoutModal) {
        setCountdownSec((prev) => {
          if (prev <= 1) {
            logout();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, resetActivity));
      clearInterval(interval);
    };
  }, [user, settings.sessionTimeoutMinutes, showTimeoutModal, logout]);

  const canAccessPage = useCallback(
    (pageId) => {
      if (!user) return false;
      const allowed = PAGE_PERMISSIONS[pageId];
      if (!allowed) return true;
      return allowed.includes(user.role);
    },
    [user]
  );

  const value = {
    user,
    settings,
    setSettings,
    refreshSettings,
    loading,
    login,
    logout,
    canAccessPage,
    isWorker: user?.role === ROLES.WORKER,
    isOphthalmologist: user?.role === ROLES.OPHTHALMOLOGIST,
    isAdmin: user?.role === ROLES.ADMIN,
    triggerTimeoutPreview: () => {
      setCountdownSec(45);
      setShowTimeoutModal(true);
    },
  };

  return (
    <AuthContext.Provider value={value}>
      {children}

      {/* Inactive Session Timeout Warning Modal */}
      {user && showTimeoutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="timeout-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h2 id="timeout-modal-title" className="text-lg font-bold text-slate-900">
                  Inactive Session Timeout Warning
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  For patient data protection, your RetiSight session will automatically lock and sign out in{' '}
                  <span className="font-bold text-amber-700 tabular-nums">{countdownSec}s</span>.
                </p>
              </div>
            </div>

            <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                Configured policy: {settings.sessionTimeoutMinutes} min inactivity limit ({user.role})
              </span>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-end">
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-semibold transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
              <button
                type="button"
                onClick={stayLoggedIn}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Stay Logged In
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
