import { API_URL } from './config.js';

const TOKEN_KEY = 'proctor.token';
const USER_KEY = 'proctor.user';

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  get user() { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; } },
  set(token, user) { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); },
  expired() {
    const t = this.token;
    if (!t) return true;
    try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now(); }
    catch { return true; }
  },
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** JSON fetch wrapper. On 401 the session is cleared and listeners are notified. */
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API_URL + '/api' + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(session.token ? { Authorization: 'Bearer ' + session.token } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(API_URL
      ? 'Cannot reach the server. If it was idle it may be waking up — wait about 30 seconds and try again.'
      : 'Cannot reach the server. Is it running?', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') {
      session.clear();
      window.dispatchEvent(new CustomEvent('auth:expired', { detail: data.error }));
    }
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}
