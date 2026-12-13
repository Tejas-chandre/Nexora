/**
 * Auth context — NEXORA session management.
 *
 * Hydrates from localStorage on mount, then validates the stored JWT against
 * GET /api/auth/me. If the token is expired or invalid the session is cleared
 * so stale sessions never render protected UI.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getStoredUser,
  getToken,
  setStoredUser,
  setToken,
} from '../services/api';
import { fetchCurrentUser, logoutRequest } from '../services/authApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [hydrated, setHydrated] = useState(false);

  // Validate the stored token on load; clear it if the backend rejects it.
  useEffect(() => {
    let cancelled = false;
    if (!getToken()) {
      setHydrated(true);
      return;
    }
    fetchCurrentUser()
      .then((me) => {
        if (!cancelled) setStoredUser(me);
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) {
          setToken(null);
          setStoredUser(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setSession = useCallback((token, nextUser) => {
    setToken(token);
    setStoredUser(nextUser);
    setUser(nextUser);
  }, []);

  const updateUser = useCallback((nextUser) => {
    setStoredUser(nextUser);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    logoutRequest().catch(() => {});
    setToken(null);
    setStoredUser(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      hydrated,
      token: getToken(),
      isAuthenticated: Boolean(getToken()),
      role: user?.role || null,
      isAdmin: user?.role === 'admin',
      setSession,
      updateUser,
      logout,
    }),
    [user, hydrated, setSession, updateUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
