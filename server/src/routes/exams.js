import { Router } from 'express';
import { query } from '../db.js';
import { auth, ah } from '../auth.js';
import { levelFor } from '../report.js';

export default function examRoutes(io) {
  const r = Router();

  // List exams. Students also see their latest attempt status.
  r.get('/', auth(), ah(async (req, res) => {
    const { rows } = await query(
      `SELECT e.id, e.title, e.duration_min, e.created_at, u.name AS instructor_name,
              (SELECT COUNT(*)::int FROM questions q WHERE q.exam_id = e.id) AS question_count,
              (SELECT row_to_json(a) FROM (
                 SELECT id, started_at, submitted_at, score FROM attempts
                 WHERE exam_id = e.id AND student_id = $1 ORDER BY id DESC LIMIT 1) a) AS my_attempt
       FROM exams e JOIN users u ON u.id = e.instructor_id
       ORDER BY e.id`, [req.user.id]);
    res.json(rows);
  }));

  // Exam with questions; answer_index only for instructors.
  r.get('/:id', auth(), ah(async (req, res) => {
    const { rows } = await query('SELECT id, title, duration_min, instructor_id FROM exams WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Exam not found' });
    const cols = req.user.role === 'instructor' ? 'id, text, options, marks, answer_index' : 'id, text, options, marks';
    const q = await query(`SELECT ${cols} FROM questions WHERE exam_id = $1 ORDER BY id`, [req.params.id]);
    res.json({ ...rows[0], questions: q.rows });
  }));

  // Start (or resume an unfinished) attempt.
  r.post('/:id/attempts', auth('student'), ah(async (req, res) => {
    const ex = await query('SELECT id, duration_min FROM exams WHERE id = $1', [req.params.id]);
    const exam = ex.rows[0];
    if (!exam) return res.status(404).json({ error: 'Exam not found' });

    const open = await query(
      `SELECT * FROM attempts WHERE exam_id = $1 AND student_id = $2 AND submitted_at IS NULL
         AND started_at + make_interval(mins => $3) > now()
       ORDER BY id DESC LIMIT 1`, [exam.id, req.user.id, exam.duration_min]);
    let attempt = open.rows[0];
    let resumed = true;
    if (!attempt) {
      const ins = await query('INSERT INTO attempts (exam_id, student_id) VALUES ($1, $2) RETURNING *', [exam.id, req.user.id]);
      attempt = ins.rows[0];
      resumed = false;
      io.to(`exam:${exam.id}`).emit('attempt-started', { ...attempt, student_name: req.user.name });
    }
    const endsAt = new Date(new Date(attempt.started_at).getTime() + exam.duration_min * 60000);
    res.status(resumed ? 200 : 201).json({ attempt, endsAt, serverNow: new Date(), resumed });
  }));

  // Instructor: list attempts with event summary.
  r.get('/:id/attempts', auth('instructor'), ah(async (req, res) => {
    const ex = await query('SELECT id, instructor_id FROM exams WHERE id = $1', [req.params.id]);
    if (!ex.rows[0]) return res.status(404).json({ error: 'Exam not found' });
    if (ex.rows[0].instructor_id !== req.user.id) return res.status(403).json({ error: 'Not your exam' });
    const { rows } = await query(
      `SELECT a.id, a.started_at, a.submitted_at, a.score, u.name AS student_name, u.email AS student_email,
              COUNT(ev.id)::int AS event_count,
              COUNT(ev.id) FILTER (WHERE ev.severity = 'High')::int AS high_count,
              COALESCE(SUM(CASE ev.severity WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 END), 0)::int AS weighted_score,
              (SELECT COALESCE(SUM(marks),0)::int FROM questions WHERE exam_id = a.exam_id) AS max_score
       FROM attempts a
       JOIN users u ON u.id = a.student_id
       LEFT JOIN events ev ON ev.attempt_id = a.id
       WHERE a.exam_id = $1
       GROUP BY a.id, u.name, u.email
       ORDER BY a.id DESC`, [req.params.id]);
    res.json(rows.map((r) => ({ ...r, integrity_level: levelFor(r.weighted_score, r.high_count) })));
  }));

  return r;
}
