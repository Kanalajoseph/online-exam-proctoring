// Allowed browser origins for CORS + Socket.IO.
// CLIENT_ORIGIN is a comma-separated list; '*' matches one DNS label,
// e.g. "https://*.vercel.app,http://localhost:5173".
const escapeRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

export function originMatcher(list = 'http://localhost:5173') {
  const patterns = list
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((o) => new RegExp('^' + o.split('*').map(escapeRe).join('[a-z0-9-]+') + '$', 'i'));
  // Requests without an Origin header (curl, health checks, same-origin) are allowed.
  return (origin, cb) => cb(null, !origin || patterns.some((re) => re.test(origin)));
}
