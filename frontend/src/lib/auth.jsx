import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [onboarded, setOnboarded] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = get().token;
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        setOnboarded(!!d.onboarded);
      })
      .catch(() => {
        localStorage.removeItem('sp_token');
        localStorage.removeItem('sp_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (token, u, isNew) => {
    localStorage.setItem('sp_token', token);
    setUser(u);
    setOnboarded(!isNew);
  }, []);

  const setOnboard = useCallback((u) => {
    setUser(u);
    setOnboarded(true);
    localStorage.setItem('sp_user', JSON.stringify(u));
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('sp_token');
    localStorage.removeItem('sp_user');
    setUser(null);
    setOnboarded(false);
  }, []);

  const value = useMemo(() => ({ user, onboarded, loading, login, setOnboard, logout }), [user, onboarded, loading, login, setOnboard, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}

export function get() {
  return {
    token: localStorage.getItem('sp_token'),
    user: JSON.parse(localStorage.getItem('sp_user') || 'null'),
  };
}
