// Backend base URL. Empty in local development (Vite proxies /api and /socket.io to :4000).
// On Vercel, set VITE_API_URL to the backend URL, e.g. https://proctoreye-api.onrender.com
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
