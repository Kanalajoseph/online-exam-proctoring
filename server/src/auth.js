import jwt from 'jsonwebtoken';

const SECRET = () => process.env.JWT_SECRET;

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, SECRET(), { expiresIn: '8h' });
}

export function verifyToken(token) {
  return jwt.verify(token, SECRET());
}

/** Express middleware: requires a valid Bearer token, optionally one of the given roles. */
export function auth(...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    try {
      req.user = verifyToken(token);
    } catch (e) {
      const msg = e.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid token';
      return res.status(401).json({ error: msg });
    }
    if (roles.length && !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden for role ' + req.user.role });
    }
    next();
  };
}

/** Wrap async route handlers so rejected promises reach the error handler. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
