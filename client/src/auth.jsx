import { createContext, useContext, useEffect, useState } from 'react';
import { api, session } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (session.expired() ? null : session.user));
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (session.expired()) session.clear();
    const onExpired = (e) => { setUser(null); setNotice(e.detail || 'Your session has expired. Please log in again.'); };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = async (email, password) => {
    const { token, user } = await api('/auth/login', { method: 'POST', body: { email, password } });
    session.set(token, user);
    setNotice(null);
    setUser(user);
    return user;
  };
  const logout = () => { session.clear(); setUser(null); };

  return <AuthCtx.Provider value={{ user, login, logout, notice }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
