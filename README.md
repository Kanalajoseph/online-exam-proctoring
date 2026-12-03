# Online Exam Proctoring System with Behavior and Gaze Tracking

A browser-based exam platform that watches the candidate through their webcam and logs behaviour anomalies for the instructor to review. **All video is processed in the browser with TensorFlow.js. No video is ever sent to the server**, only small JSON event records.

- **Frontend:** React 18 + Vite, plain CSS, `@tensorflow/tfjs` + `@tensorflow-models/face-landmarks-detection` (MediaPipe Face Mesh, tfjs runtime, iris refinement, up to 3 faces)
- **Backend:** Node.js 20+ / Express, Socket.IO (live instructor feed), JWT auth, bcrypt password hashing
- **Database:** PostgreSQL 16 (Docker), plain `pg`, no ORM

```
/client                 React app
  src/engine/           tracking engine (config, geometry, rules, engine, detector)
  src/pages/            Login, StudentExams, ExamSession, InstructorDashboard, Report
/server                 Express API + Socket.IO
  db/schema.sql         tables + seed data (auto-run on first DB start)
  src/routes/           auth, exams, attempts (events, submit, report)
docker-compose.yml      PostgreSQL 16
```

## Run it

Prerequisites: Docker Desktop (running), Node.js 20+, a webcam, and Chrome or Edge. You need an internet connection the first time, because the face model weights are downloaded by the browser on first use and cached after that.

```bash
# 1. Database (creates tables + seed data on first start)
docker compose up -d

# 2. Server  →  http://localhost:4000
cd server
cp .env.example .env        # Windows PowerShell: copy .env.example .env
npm install
npm run dev

# 3. Client  →  http://localhost:5173   (new terminal)
cd client
npm install
npm run dev
```

Open **http://localhost:5173**. Webcam access works on `localhost` without HTTPS. Any other host needs HTTPS.

> The database is exposed on host port **5434** (not 5432), so it won't clash with a locally installed PostgreSQL. `DATABASE_URL` in `.env.example` already points there.

### Demo accounts (seeded)

| Role       | Email                | Password        |
|------------|----------------------|-----------------|
| Instructor | instructor@uni.edu   | instructor123   |
| Student    | alice@uni.edu        | student123      |
| Student    | bob@uni.edu          | student123      |

Seed exam: **Computer Networks, Quiz 1**: 10 minutes, 5 multiple-choice questions.

## Deploy to the cloud: Vercel (frontend) + Render (backend)

```
Browser ──HTTPS──▶ Vercel: React app (static)
   │
   └──HTTPS + WebSocket──▶ Render: Express API + Socket.IO ──▶ Render PostgreSQL
```

Vercel hosts static sites and short-lived functions. It can't run the always-on Socket.IO server or PostgreSQL, so the backend goes on Render. Both platforms provide HTTPS, which browsers require for webcam access.

### 1. Backend on Render

1. Sign in at [render.com](https://render.com) with GitHub.
2. Go to **New → Blueprint**, select this repository, then click **Apply**. [render.yaml](render.yaml) creates the `proctoreye-api` web service and the `proctoreye-db` PostgreSQL database.
3. When the build finishes, copy the service URL, for example `https://proctoreye-api.onrender.com`. Open `<url>/api/health` and check that it shows `{"ok":true,"db":"up"}`.

On the first start, the server creates the tables and the seed data in the empty database. Render generates `JWT_SECRET` and wires `DATABASE_URL` from the database. `CLIENT_ORIGIN` already allows any `https://*.vercel.app` site.

### 2. Frontend on Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub, then go to **Add New → Project** and import this repository.
2. Set **Root Directory** to `client`. The framework, build command and output are read from [client/vercel.json](client/vercel.json).
3. Under **Environment Variables**, add `VITE_API_URL` = your Render URL from step 1, with no trailing slash.
4. Click **Deploy**, then open `https://<project>.vercel.app`.

If you later use a custom domain, add it to `CLIENT_ORIGIN` on Render, for example `https://exam.example.com,https://*.vercel.app`.

### Free-tier notes
- The Render service sleeps after 15 minutes without traffic. The first request then takes about 30–60 seconds while it wakes, and the login page says so if it times out. Open the site a minute before a demo.
- Render's free PostgreSQL expires after 30 days. Upgrade it, or recreate it before the demo.
- `VITE_API_URL` is applied at build time. If the backend URL changes, redeploy on Vercel.

## Demo walkthrough

1. Open an **instructor** session (e.g. in an incognito window) → *Instructor dashboard*. The live feed badge should show **live**.
2. In a normal window, log in as **alice** → *Start exam* → *Enable camera*. Wait for the model to load (~10–40 s the first time).
3. Look at the screen and click **Calibrate & start exam** (3 s). This records your neutral head pose and gaze.
4. While answering, try:
   - cover the camera or leave → **NO_FACE** (after 3 s)
   - have a second person lean in → **MULTI_FACE** (after 1 s)
   - turn your head well to one side and hold → **HEAD_TURN**
   - keep your head still and look far to the side → **GAZE_AWAY**
   - look down at your desk/lap → **LOOK_DOWN**

   Flags show up instantly in the instructor's live feed. Use **Show debug panel** to see face count, yaw, pitch, gaze ratios and EAR live.
5. Submit (or let the timer run out, which auto-submits). The instructor opens **Report** to see counts per type, a timeline, the longest absence and the integrity indicator.

## API

All endpoints are JSON and take `Authorization: Bearer <token>`. Roles are checked on every route.

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/auth/login` | — | `{email, password}` → `{token, user}` (8 h expiry) |
| GET | `/api/exams` | any | list (students also get their latest attempt) |
| GET | `/api/exams/:id` | any | questions; `answer_index` only for instructors |
| POST | `/api/exams/:id/attempts` | student | start, or resume an unfinished, unexpired attempt |
| POST | `/api/attempts/:id/events` | student (owner) | stores the event and emits to Socket.IO room `exam:<examId>` |
| PATCH | `/api/attempts/:id/events/:eventId` | student (owner) | final duration/severity when the behaviour ends |
| POST | `/api/attempts/:id/submit` | student (owner) | score computed server-side |
| GET | `/api/attempts/:id/report` | instructor (exam owner) | counts (GROUP BY), timeline, longest absence, integrity indicator |
| GET | `/api/exams/:id/attempts` | instructor (exam owner) | attempts with event totals |

Socket.IO: connect with `auth: { token }`, then `emit('join-exam', examId)` (instructors only). Server emits `event`, `event-update`, `attempt-started` and `attempt-submitted`.

## Tracking engine (`client/src/engine`)

Pipeline at about 5 fps (`setInterval` 200 ms) on a 640×480 stream:

1. **Frame quality:** mean brightness on a 32×24 thumbnail. Frames that are too dark are ignored by every rule, so poor lighting does not produce false NO_FACE events.
2. **Face Mesh:** 478 landmarks (468 + 10 iris points). The face count drives NO_FACE and MULTI_FACE.
3. **Head pose (approximate, no PnP):** yaw from the depth difference across the outer eye corners; pitch from the depth difference between forehead and chin (negative = looking down).
4. **Gaze:** iris centre between the eye corners (horizontal ratio) and between the eyelids (vertical ratio), averaged over both eyes. Frames where the **Eye Aspect Ratio** shows a blink are skipped.
5. **Calibration:** neutral yaw, pitch, gaze and EAR are recorded and subtracted afterwards.
6. **Smoothing:** a 3 s moving average of yaw, pitch and gaze.
7. **Rules:** `Rule` class with minimum duration and cooldown. An event is POSTed when it starts (live alert) and PATCHed with its final duration and severity when it ends.

| Event | Condition | Min | Cooldown | Severity |
|---|---|---|---|---|
| NO_FACE | 0 faces | 3 s | 10 s | Medium; High if > 15 s |
| MULTI_FACE | ≥ 2 faces | 1 s | 10 s | High |
| HEAD_TURN | \|yaw\| > 30° | 3 s | 8 s | Low; Medium if > 10 s |
| GAZE_AWAY | gaze outside calibrated range | 3 s | 8 s | Low; Medium if repeated (3rd+ in 5 min) |
| LOOK_DOWN | pitch < −20° and gaze down | 4 s | 10 s | Low; Medium if > 5 per 10 min |

All thresholds live in [client/src/engine/config.js](client/src/engine/config.js). Because of the 3 s smoothing, a sustained deviation is flagged roughly 4–5 s after it begins.

**Integrity indicator** ([server/src/report.js](server/src/report.js)): weights Low = 1, Medium = 2, High = 3.
- *Review strongly suggested* if there are 2 or more High events, or the score is 12 or more
- *Review suggested* if there is 1 High event, or the score is 4 or more
- *No concerns* otherwise

The report states that it is an aid to review, not a finding of misconduct.

## Error handling

- **Camera denied, missing, or in use by another app:** a clear message, and the exam cannot start without the camera.
- **Model fails to download or load:** a message with a retry.
- **Calibration without exactly one face, or in a room that is too dark:** a message with a retry.
- **Expired or invalid token:** the session is cleared and you are returned to login with a notice.
- **Answers:** saved to `localStorage` on every change and restored if the page reloads mid-exam. The attempt resumes with the original deadline.
- **Server unreachable, or events that fail to send:** a warning banner. Submission retries keep your answers.

## Troubleshooting

- **Reset the database to the seed state:** `docker compose down -v && docker compose up -d`
- **Port already in use:** change `PORT` in `server/.env` (and the proxy target in `client/vite.config.js`), or the host port in `docker-compose.yml` together with `DATABASE_URL`.
- **Low FPS:** check the debug panel shows backend `webgl`. A machine without GPU acceleration falls back to `cpu`, which is slow.
- **Head-pose signs look wrong on your camera:** watch the debug panel while you turn or nod, and adjust the thresholds in `config.js`.
