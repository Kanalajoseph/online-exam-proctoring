import { Router } from 'express';
import { query } from '../db.js';
import { auth, ah } from '../auth.js';
import { integrityIndicator } from '../report.js';

const TYPES = ['NO_FACE', 'MULTI_FACE', 'HEAD_TURN', 'GAZE_AWAY', 'LOOK_DOWN'];
const SEVERITIES = ['Low', 'Medium', 'High'];

async function loadOwnAttempt(req, res) {
  const { rows } = await query('SELECT * FROM attempts WHERE id = $1', [req.params.id]);
  const attempt = rows[0];
  if (!attempt) { res.status(404).json({ error: 'Attempt not found' }); return null; }
  if (attempt.student_id !== req.user.id) { res.status(403).json({ error: 'Forbidden' }); return null; }
  return attempt;
}

function validEvent(body) {
  const { type, severity, startTs, durationMs } = body || {};
  if (!TYPES.includes(type)) return 'Invalid event type';
  if (!SEVERITIES.includes(severity)) return 'Invalid severity';
  if (!Number.isFinite(Number(startTs))) return 'Invalid startTs';
  if (durationMs != null && !(Number(durationMs) >= 0)) return 'Invalid durationMs';
  return null;
}

export default function attemptRoutes(io) {
  const r = Router();

  // Record a behaviour event (student owns attempt, attempt still open).
  r.post('/:id/events', auth('student'), async (req, res, next) => {
    try {
      const attempt = await loadOwnAttempt(req, res);
      if (!attempt) return;
      if (attempt.submitted_at) return res.status(409).json({ error: 'Attempt already submitted' });
      const err = validEvent(req.body);
      if (err) return res.status(400).json({ error: err });
      const { type, severity, startTs, durationMs = 0, metrics = {} } = req.body;
      const { rows } = await query(
        `INSERT INTO events (attempt_id, type, severity, start_ts, duration_ms, metrics)
         VALUES ($1, $2, $3, to_timestamp($4 / 1000.0), $5, $6) RETURNING *`,
        [attempt.id, type, severity, Number(startTs), Math.round(durationMs), metrics]);
      const event = { ...rows[0], exam_id: attempt.exam_id, student_name: req.user.name };
      io.to(`exam:${attempt.exam_id}`).emit('event', event);
      res.status(201).json(rows[0]);
    } catch (e) { next(e); }
  });

  // Update final duration / severity of an event once the behaviour ends.
  r.patch('/:id/events/:eventId', auth('student'), async (req, res, next) => {
    try {
      const attempt = await loadOwnAttempt(req, res);
      if (!attempt) return;
      const { durationMs, severity } = req.body || {};
      if (severity && !SEVERITIES.includes(severity)) return res.status(400).json({ error: 'Invalid severity' });
      const { rows } = await query(
        `UPDATE events SET duration_ms = COALESCE($1, duration_ms), severity = COALESCE($2, severity)
         WHERE id = $3 AND attempt_id = $4 RETURNING *`,
        [durationMs != null ? Math.round(durationMs) : null, severity || null, req.params.eventId, attempt.id]);
      if (!rows[0]) return res.status(404).json({ error: 'Event not found' });
      io.to(`exam:${attempt.exam_id}`).emit('event-update', { ...rows[0], exam_id: attempt.exam_id, student_name: req.user.name });
      res.json(rows[0]);
    } catch (e) { next(e); }
  });

  // Submit answers; score computed server-side.
  r.post('/:id/submit', auth('student'), async (req, res, next) => {
    try {
      const attempt = await loadOwnAttempt(req, res);
      if (!attempt) return;
      if (attempt.submitted_at) return res.status(409).json({ error: 'Attempt already submitted' });
      const answers = (req.body && typeof req.body.answers === 'object' && req.body.answers) || {};
      const { rows: qs } = await query('SELECT id, answer_index, marks FROM questions WHERE exam_id = $1', [attempt.exam_id]);
      let score = 0, maxScore = 0;
      const clean = {};
      for (const q of qs) {
        maxScore += q.marks;
        const a = answers[q.id];
        if (a === undefined || a === null) continue;
        clean[q.id] = Number(a);
        if (Number(a) === q.answer_index) score += q.marks;
      }
      const { rows } = await query(
        `UPDATE attempts SET answers = $1, score = $2, submitted_at = now() WHERE id = $3 RETURNING *`,
        [clean, score, attempt.id]);
      io.to(`exam:${attempt.exam_id}`).emit('attempt-submitted', { ...rows[0], student_name: req.user.name });
      res.json({ attempt: rows[0], score, maxScore, autoSubmitted: !!req.body?.auto });
    } catch (e) { next(e); }
  });

  // Integrity report (instructor who owns the exam).
  r.get('/:id/report', auth('instructor'), async (req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT a.*, u.name AS student_name, u.email AS student_email,
                e.title AS exam_title, e.duration_min, e.instructor_id,
                (SELECT COALESCE(SUM(marks),0)::int FROM questions WHERE exam_id = a.exam_id) AS max_score
         FROM attempts a JOIN users u ON u.id = a.student_id JOIN exams e ON e.id = a.exam_id
         WHERE a.id = $1`, [req.params.id]);
      const attempt = rows[0];
      if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
      if (attempt.instructor_id !== req.user.id) return res.status(403).json({ error: 'Not your exam' });

      const counts = await query(
        `SELECT type, COUNT(*)::int AS count, COALESCE(SUM(duration_ms),0)::bigint AS total_ms,
                COUNT(*) FILTER (WHERE severity = 'High')::int AS high,
                COUNT(*) FILTER (WHERE severity = 'Medium')::int AS medium,
                COUNT(*) FILTER (WHERE severity = 'Low')::int AS low
         FROM events WHERE attempt_id = $1 GROUP BY type ORDER BY type`, [attempt.id]);
      const timeline = await query(
        `SELECT id, type, severity, start_ts, duration_ms, metrics FROM events
         WHERE attempt_id = $1 ORDER BY start_ts`, [attempt.id]);
      const longest = await query(
        `SELECT type, MAX(duration_ms)::int AS max_ms FROM events
         WHERE attempt_id = $1 AND type IN ('NO_FACE','GAZE_AWAY','HEAD_TURN') GROUP BY type`, [attempt.id]);
      const longestBy = Object.fromEntries(longest.rows.map((r) => [r.type, r.max_ms]));

      const endTs = attempt.submitted_at || new Date();
      res.json({
        attempt: {
          id: attempt.id, exam_id: attempt.exam_id, exam_title: attempt.exam_title,
          student_name: attempt.student_name, student_email: attempt.student_email,
          started_at: attempt.started_at, submitted_at: attempt.submitted_at,
          score: attempt.score, max_score: attempt.max_score, duration_min: attempt.duration_min,
          elapsed_ms: new Date(endTs) - new Date(attempt.started_at),
        },
        counts: counts.rows.map((c) => ({ ...c, total_ms: Number(c.total_ms) })),
        timeline: timeline.rows,
        longestAbsenceMs: longestBy.NO_FACE || 0,
        longestGazeDeviationMs: Math.max(longestBy.GAZE_AWAY || 0, longestBy.HEAD_TURN || 0),
        integrity: integrityIndicator(timeline.rows),
        disclaimer: 'This report is an aid to review, not a finding of misconduct. Automated flags can be caused by lighting, ' +
          'camera position, or normal behaviour such as thinking or reading. The instructor remains responsible for any judgement.',
      });
    } catch (e) { next(e); }
  });

  return r;
}
