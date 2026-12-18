/**
 * Auth context — NEXORA session management.
 *
 * Hydrates from localStorage on mount, then validates the stored JWT against
 * GET /api/auth/me. If the token is expired or invalid the session is cleared
 * so stale sessions never render protected UI.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getStoredUser,
  getToken,
  setStoredUser,
  setToken,
  TOKEN_STORAGE_KEY,
} from '../services/api';
import { fetchCurrentUser, logoutRequest } from '../services/authApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [hydrated, setHydrated] = useState(false);
  const sessionVersionRef = useRef(0);

  // Validate the stored token on load; clear it if the backend rejects it.
  useEffect(() => {
    let cancelled = false;
    const token = getToken();
    const sessionVersion = sessionVersionRef.current;
    if (!token) {
      setHydrated(true);
      return;
    }
    fetchCurrentUser()
      .then((me) => {
        if (
          !cancelled &&
          sessionVersion === sessionVersionRef.current &&
          token === getToken()
        ) {
          setStoredUser(me);
          setUser(me);
        }
      })
      .catch(() => {
        if (
          !cancelled &&
          sessionVersion === sessionVersionRef.current &&
          token === getToken()
        ) {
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

  useEffect(() => {
    const syncSession = (event) => {
      if (event.key !== TOKEN_STORAGE_KEY && event.key !== null) return;

      const token = getToken();
      const sessionVersion = ++sessionVersionRef.current;
      if (!token) {
        setStoredUser(null);
        setUser(null);
        setHydrated(true);
        return;
      }

      setUser(null);
      setHydrated(false);
      fetchCurrentUser()
        .then((me) => {
          if (sessionVersion === sessionVersionRef.current && token === getToken()) {
            setStoredUser(me);
            setUser(me);
          }
        })
        .catch(() => {
          if (sessionVersion === sessionVersionRef.current && token === getToken()) {
            setToken(null);
            setStoredUser(null);
            setUser(null);
          }
        })
        .finally(() => {
          if (sessionVersion === sessionVersionRef.current) setHydrated(true);
        });
    };

    window.addEventListener('storage', syncSession);
    return () => window.removeEventListener('storage', syncSession);
  }, []);

  const setSession = useCallback((token, nextUser) => {
    sessionVersionRef.current += 1;
    setToken(token);
    setStoredUser(nextUser);
    setUser(nextUser);
  }, []);

  const updateUser = useCallback((nextUser) => {
    const storedUser = getStoredUser();
    const currentId = storedUser?.id || storedUser?._id;
    const nextId = nextUser?.id || nextUser?._id;
    if (!currentId || String(currentId) !== String(nextId)) return;

    setStoredUser(nextUser);
    setUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    const sessionVersion = sessionVersionRef.current;
    const token = getToken();
    try {
      const me = await fetchCurrentUser();
      if (sessionVersion === sessionVersionRef.current && token === getToken()) {
        setStoredUser(me);
        setUser(me);
      }
    } catch (err) {
      if (sessionVersion === sessionVersionRef.current && token === getToken()) {
        console.error('Failed to refresh user:', err);
      }
    }
  }, []);

  const logout = useCallback(() => {
    sessionVersionRef.current += 1;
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
      refreshUser,
      logout,
    }),
    [user, hydrated, setSession, updateUser, refreshUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
