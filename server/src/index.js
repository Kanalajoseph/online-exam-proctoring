import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { query, ensureSchema } from './db.js';
import { verifyToken } from './auth.js';
import { originMatcher } from './origins.js';
import authRoutes from './routes/auth.js';
import examRoutes from './routes/exams.js';
import attemptRoutes from './routes/attempts.js';

for (const k of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[k]) { console.error(`Missing ${k} in environment (copy .env.example to .env)`); process.exit(1); }
}

const PORT = Number(process.env.PORT) || 4000;
// Frontend origins allowed to call the API (e.g. the Vercel site). See origins.js.
const ORIGIN = originMatcher(process.env.CLIENT_ORIGIN || 'http://localhost:5173');
const CLIENT_DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
const SERVE_CLIENT = fs.existsSync(path.join(CLIENT_DIST, 'index.html'));

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGIN } });

app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  try { await query('SELECT 1'); res.json({ ok: true, db: 'up' }); }
  catch (e) { res.status(503).json({ ok: false, db: 'down', error: e.message }); }
});
app.use('/api/auth', authRoutes);
app.use('/api/exams', examRoutes(io));
app.use('/api/attempts', attemptRoutes(io));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Production: serve the built React app from the same origin (no CORS, one URL).
if (SERVE_CLIENT) {
  app.use(express.static(CLIENT_DIST, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
  if (err.code === '22P02') return res.status(400).json({ error: 'Invalid id' });
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Socket.IO: only authenticated instructors may join an exam's live feed room.
io.use((socket, next) => {
  try { socket.user = verifyToken(socket.handshake.auth?.token); next(); }
  catch { next(new Error('unauthorized')); }
});
io.on('connection', (socket) => {
  socket.on('join-exam', async (examId, ack) => {
    try {
      if (socket.user.role !== 'instructor') throw new Error('forbidden');
      const { rows } = await query('SELECT instructor_id FROM exams WHERE id = $1', [examId]);
      if (!rows[0] || rows[0].instructor_id !== socket.user.id) throw new Error('forbidden');
      for (const room of socket.rooms) if (room.startsWith('exam:')) socket.leave(room);
      socket.join(`exam:${examId}`);
      ack?.({ ok: true });
    } catch (e) { ack?.({ ok: false, error: e.message }); }
  });
});

// Connect + create schema on an empty database; retry while the database is still starting.
(async function initDb(attempt = 1) {
  try {
    const created = await ensureSchema();
    console.log(created ? '[db] connected — empty database, schema + seed data created' : '[db] connected');
  } catch (e) {
    console.error(`[db] not reachable (attempt ${attempt}) — is the database running?`, e.message);
    if (attempt < 30) setTimeout(() => initDb(attempt + 1), 2000);
  }
})();

server.listen(PORT, () => console.log(`[server] listening on port ${PORT}${SERVE_CLIENT ? ' (serving client/dist)' : ''}`));
