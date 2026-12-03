-- Online Exam Proctoring System — schema + seed data
-- Runs automatically on first start of the Postgres container
-- (mounted into /docker-entrypoint-initdb.d).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('student', 'instructor'))
);

CREATE TABLE IF NOT EXISTS exams (
  id            SERIAL PRIMARY KEY,
  title         TEXT NOT NULL,
  instructor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_min  INTEGER NOT NULL CHECK (duration_min > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id           SERIAL PRIMARY KEY,
  exam_id      INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  text         TEXT NOT NULL,
  options      JSONB NOT NULL,
  answer_index INTEGER NOT NULL,
  marks        INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS attempts (
  id           SERIAL PRIMARY KEY,
  exam_id      INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  answers      JSONB,
  score        INTEGER
);

CREATE TABLE IF NOT EXISTS events (
  id          SERIAL PRIMARY KEY,
  attempt_id  INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('NO_FACE','MULTI_FACE','HEAD_TURN','GAZE_AWAY','LOOK_DOWN')),
  severity    TEXT NOT NULL CHECK (severity IN ('Low','Medium','High')),
  start_ts    TIMESTAMPTZ NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  metrics     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_exam ON questions(exam_id);
CREATE INDEX IF NOT EXISTS idx_attempts_exam ON attempts(exam_id);
CREATE INDEX IF NOT EXISTS idx_events_attempt ON events(attempt_id);

-- ---------------------------------------------------------------
-- Seed data (passwords are bcrypt hashes, cost 10)
--   instructor@uni.edu / instructor123
--   alice@uni.edu      / student123
--   bob@uni.edu        / student123
-- ---------------------------------------------------------------
INSERT INTO users (name, email, password_hash, role) VALUES
  ('Dr. Instructor', 'instructor@uni.edu', '$2a$10$LcHlIbHMO6ukecwVI12KWusUUye3F/uYbnhPOOUOA8/JaEbITfZ6O', 'instructor'),
  ('Alice Student',  'alice@uni.edu',      '$2a$10$adOjl/qZemVN4vbyTw7B3uENlpn4EuHdESz73XbVeuY6/1/bjCBWq', 'student'),
  ('Bob Student',    'bob@uni.edu',        '$2a$10$adOjl/qZemVN4vbyTw7B3uENlpn4EuHdESz73XbVeuY6/1/bjCBWq', 'student');

INSERT INTO exams (title, instructor_id, duration_min)
VALUES ('Computer Networks — Quiz 1', 1, 10);

INSERT INTO questions (exam_id, text, options, answer_index, marks) VALUES
  (1, 'Which layer of the OSI model is responsible for routing packets between networks?',
      '["Data Link", "Network", "Transport", "Session"]', 1, 1),
  (1, 'Which protocol is connection-oriented and guarantees ordered delivery?',
      '["UDP", "IP", "TCP", "ICMP"]', 2, 1),
  (1, 'What is the default port number for HTTPS?',
      '["80", "21", "443", "8080"]', 2, 1),
  (1, 'How many usable host addresses does a /24 IPv4 subnet provide?',
      '["254", "256", "255", "128"]', 0, 1),
  (1, 'Which device operates mainly at the Data Link layer and forwards frames using MAC addresses?',
      '["Router", "Hub", "Switch", "Repeater"]', 2, 1);
