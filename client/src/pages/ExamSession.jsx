import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { loadDetector, tfBackend } from '../engine/detector.js';
import { BehaviorEngine } from '../engine/engine.js';
import { ENGINE_CONFIG } from '../engine/config.js';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import Toasts from '../components/Toasts.jsx';
import { Logo } from '../components/Layout.jsx';
import { EVENT_META } from '../labels.js';

const LABELS = Object.fromEntries(Object.entries(EVENT_META).map(([k, v]) => [k, v.label]));
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function cameraErrorMessage(e) {
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera permission was denied. Allow camera access in your browser (camera icon in the address bar) and try again. The exam cannot start without the camera.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No suitable webcam was found. Connect a camera and try again.';
    case 'NotReadableError':
      return 'The camera is in use by another application. Close it (e.g. Zoom/Teams) and try again.';
    default:
      return 'Could not start the camera: ' + (e?.message || e);
  }
}

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const SETUP_STEPS = [
  { key: 'camera', label: 'Camera' },
  { key: 'model', label: 'Face tracking' },
  { key: 'calibrate', label: 'Calibration' },
];

export default function ExamSession() {
  const { id: examId } = useParams();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const engineRef = useRef(null);
  const pendingRef = useRef(new Set());
  const submittingRef = useRef(false);

  const [phase, setPhase] = useState('intro'); // intro | camera | loading | calibrate | calibrating | exam | submitting | done
  const [loadingText, setLoadingText] = useState('');
  const [error, setError] = useState(null);
  const [exam, setExam] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [deadline, setDeadline] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [current, setCurrent] = useState(0);
  const [frame, setFrame] = useState(null);
  const [calibProgress, setCalibProgress] = useState(0);
  const [showDebug, setShowDebug] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [sendErrors, setSendErrors] = useState(0);

  useEffect(() => {
    api(`/exams/${examId}`).then(setExam).catch((e) => setError(e.message));
  }, [examId]);

  useEffect(() => () => {
    engineRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  // The <video> element moves between the setup and exam layouts; keep the stream and engine attached.
  const attachStream = useCallback((el) => {
    if (!el) return;
    videoRef.current = el;
    if (engineRef.current) engineRef.current.video = el;
    if (streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => {});
    }
  }, []);

  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((list) => [...list, { id, ...t }].slice(-3));
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.ttl || 5000);
  }, []);

  async function enableCamera() {
    setError(null);
    setPhase('camera');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('Camera API unavailable — open the app via http://localhost or HTTPS.'), { name: 'X' });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => setError('The camera was disconnected. Reconnect it and reload the page to continue — your answers are saved locally.'));
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
    } catch (e) {
      setPhase('intro');
      setError(cameraErrorMessage(e));
      return;
    }
    setPhase('loading');
    try {
      setLoadingText('Downloading face tracking model…');
      const detector = await loadDetector();
      engineRef.current = new BehaviorEngine({
        detector,
        video: videoRef.current,
        onFrame: setFrame,
        onEvent: (evt) => sendEvent(evt),
        onEventEnd: (handle, durationMs, severity) => endEvent(handle, durationMs, severity),
      });
      setLoadingText('Warming up (first run compiles GPU shaders)…');
      await engineRef.current.warmUp();
      setPhase('calibrate');
    } catch (e) {
      console.error(e);
      setPhase('intro');
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setError('Failed to load the face tracking model. Check your internet connection (the model is downloaded on first use) and try again. Details: ' + (e?.message || e));
    }
  }

  // Live preview checks before calibration (face count, lighting).
  useEffect(() => {
    if (phase !== 'calibrate' || !engineRef.current) return;
    let busy = false;
    const t = setInterval(async () => {
      if (busy) return;
      busy = true;
      try { const m = await engineRef.current.measure(); if (m) setFrame({ ...m, preview: true }); } catch { /* ignore */ } finally { busy = false; }
    }, 400);
    return () => clearInterval(t);
  }, [phase]);

  // --- events -------------------------------------------------------------
  const attemptRef = useRef(null);
  attemptRef.current = attempt;

  function track(p) {
    pendingRef.current.add(p);
    p.finally(() => pendingRef.current.delete(p));
    return p;
  }

  function sendEvent(evt) {
    const a = attemptRef.current;
    if (!a || submittingRef.current) return Promise.resolve(null);
    setAlerts((list) => [{ key: Date.now() + evt.type, type: evt.type, severity: evt.severity, at: new Date() }, ...list].slice(0, 5));
    toast({ icon: EVENT_META[evt.type]?.icon || 'alert', tone: evt.severity === 'High' ? 'danger' : 'warn', title: LABELS[evt.type], text: 'This moment was logged for your instructor to review.' });
    return track(
      api(`/attempts/${a.id}/events`, { method: 'POST', body: evt })
        .then((saved) => saved.id)
        .catch((e) => { console.warn('event send failed', e); setSendErrors((n) => n + 1); return null; })
    );
  }

  function endEvent(handle, durationMs, severity) {
    const a = attemptRef.current;
    if (!a) return;
    track(Promise.resolve(handle).then((eventId) => {
      if (!eventId) return;
      return api(`/attempts/${a.id}/events/${eventId}`, { method: 'PATCH', body: { durationMs, severity } })
        .catch((e) => console.warn('event update failed', e));
    }));
  }

  // --- calibration + start ------------------------------------------------
  async function runCalibration() {
    setError(null);
    setPhase('calibrating');
    setCalibProgress(0);
    try {
      await engineRef.current.calibrate((p, m) => { setCalibProgress(p); if (m) setFrame({ ...m, calibrating: true }); });
    } catch (e) {
      setError(e.message);
      setPhase('calibrate');
      return;
    }
    try {
      const res = await api(`/exams/${examId}/attempts`, { method: 'POST' });
      const serverNow = new Date(res.serverNow).getTime();
      const offset = Number.isFinite(serverNow) ? Date.now() - serverNow : 0;
      setDeadline(new Date(res.endsAt).getTime() + offset);
      setAttempt(res.attempt);
      attemptRef.current = res.attempt;
      try { setAnswers(JSON.parse(localStorage.getItem(`answers:${res.attempt.id}`)) || {}); } catch { /* ignore */ }
      try { setMarked(JSON.parse(localStorage.getItem(`marked:${res.attempt.id}`)) || {}); } catch { /* ignore */ }
      engineRef.current.start();
      setPhase('exam');
      if (res.resumed) toast({ icon: 'refresh', title: 'Attempt resumed', text: 'Your saved answers were restored.', ttl: 4000 });
    } catch (e) {
      setError(e.message);
      setPhase('calibrate');
    }
  }

  // --- auto-save ----------------------------------------------------------
  useEffect(() => { if (attempt) localStorage.setItem(`answers:${attempt.id}`, JSON.stringify(answers)); }, [answers, attempt]);
  useEffect(() => { if (attempt) localStorage.setItem(`marked:${attempt.id}`, JSON.stringify(marked)); }, [marked, attempt]);

  // Warn before leaving mid-exam.
  useEffect(() => {
    if (phase !== 'exam') return;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [phase]);

  // --- submit -------------------------------------------------------------
  const submit = useCallback(async (auto = false) => {
    if (submittingRef.current || !attemptRef.current) return;
    submittingRef.current = true;
    setConfirmOpen(false);
    setPhase('submitting');
    const a = attemptRef.current;
    engineRef.current?.stop();
    await Promise.race([Promise.allSettled([...pendingRef.current]), new Promise((r) => setTimeout(r, 3000))]);
    try {
      const res = await api(`/attempts/${a.id}/submit`, { method: 'POST', body: { answers, auto } });
      localStorage.removeItem(`answers:${a.id}`);
      localStorage.removeItem(`marked:${a.id}`);
      setResult({ ...res, auto });
    } catch (e) {
      if (e.status === 409) setResult({ already: true, auto });
      else {
        submittingRef.current = false;
        setError('Submit failed: ' + e.message + ' — your answers are still saved on this device. Please try again.');
        engineRef.current?.start();
        setPhase('exam');
        return;
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setPhase('done');
  }, [answers]);

  // --- timer --------------------------------------------------------------
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (phase !== 'exam' || !deadline) return;
    const tick = () => {
      const left = deadline - Date.now();
      setRemaining(left);
      if (left <= 0) { clearInterval(t); submitRef.current(true); }
    };
    const t = setInterval(tick, 250);
    tick();
    return () => clearInterval(t);
  }, [phase, deadline]);

  // One-minute warning.
  const warnedRef = useRef(false);
  useEffect(() => {
    if (phase === 'exam' && remaining !== null && remaining < 60000 && remaining > 0 && !warnedRef.current) {
      warnedRef.current = true;
      toast({ icon: 'clock', tone: 'warn', title: 'One minute left', text: 'The exam submits automatically at 00:00.', ttl: 6000 });
    }
  }, [remaining, phase, toast]);

  // Keyboard shortcuts: 1-9 / A-F pick option, arrows navigate, M marks.
  useEffect(() => {
    if (phase !== 'exam' || !exam || confirmOpen) return;
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type !== 'radio') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const q = exam.questions[current];
      const k = e.key.toUpperCase();
      let idx = -1;
      if (/^[1-9]$/.test(k)) idx = Number(k) - 1;
      else if (LETTERS.includes(k) && k.length === 1) idx = LETTERS.indexOf(k);
      if (idx >= 0 && idx < q.options.length) { setAnswers((a) => ({ ...a, [q.id]: idx })); e.preventDefault(); }
      else if (e.key === 'ArrowRight') setCurrent((c) => Math.min(c + 1, exam.questions.length - 1));
      else if (e.key === 'ArrowLeft') setCurrent((c) => Math.max(c - 1, 0));
      else if (k === 'M') setMarked((m) => ({ ...m, [q.id]: !m[q.id] }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, exam, current, confirmOpen]);

  // --- status -------------------------------------------------------------
  let status = { color: 'grey', text: 'Starting…' };
  if (frame) {
    const openEvent = frame.active && Object.entries(frame.active).find(([, v]) => v);
    const raised = frame.flags && Object.entries(frame.flags).find(([, v]) => v);
    if (frame.lowQuality) status = { color: 'amber', text: 'Too dark — improve lighting' };
    else if (openEvent) status = { color: 'red', text: LABELS[openEvent[0]] };
    else if (frame.faceCount === 0) status = { color: 'amber', text: 'Face not visible' };
    else if (frame.faceCount > 1) status = { color: 'amber', text: 'More than one face' };
    else if (raised) status = { color: 'amber', text: LABELS[raised[0]] };
    else status = { color: 'green', text: phase === 'exam' ? 'Monitoring — all good' : 'Face detected' };
  }

  const camera = (
    <div className={`cam ${phase === 'exam' || phase === 'submitting' ? '' : 'cam-setup'}`}>
      <video ref={attachStream} muted playsInline autoPlay />
      {(phase === 'calibrate' || phase === 'calibrating') && <div className={`face-guide ${frame?.faceCount === 1 && !frame.lowQuality ? 'ok' : ''}`} />}
      {phase === 'calibrating' && <div className="calib-overlay"><div className="calib-ring" style={{ '--p': calibProgress }} /><span>Hold still…</span></div>}
      <div className={`status ${status.color}`}><span className="dot" />{status.text}</div>
    </div>
  );

  // --- done ---------------------------------------------------------------
  if (phase === 'done') {
    const pct = result?.maxScore ? Math.round((result.score / result.maxScore) * 100) : 0;
    return (
      <div className="focus-page">
        <div className="focus-top"><Logo /></div>
        <div className="done-wrap fade-in">
          <div className="card done-card">
            <div className="done-badge"><Icon name="checkCircle" size={30} /></div>
            <h1>Exam submitted</h1>
            {result?.auto && <p className="muted">Time ran out, so your answers were submitted automatically.</p>}
            {result?.already ? <p>This attempt had already been submitted.</p> : (
              <div className="score-ring" style={{ '--p': pct / 100 }}>
                <div><span className="score-label">Score</span><span className="score-big">{result?.score}/{result?.maxScore}</span><span className="muted">{pct}%</span></div>
              </div>
            )}
            <div className="done-notes">
              <div><Icon name="camera" size={16} /> Your camera has been turned off.</div>
              <div><Icon name="shield" size={16} /> Your instructor receives an integrity report. Flags are reviewed by a person and are not an automatic finding of misconduct.</div>
            </div>
            <Link className="btn primary lg" to="/student"><Icon name="chevronLeft" size={16} /> Back to my exams</Link>
          </div>
        </div>
      </div>
    );
  }

  // --- setup (pre-exam) ---------------------------------------------------
  if (phase !== 'exam' && phase !== 'submitting') {
    const stepIndex = { intro: 0, camera: 0, loading: 1, calibrate: 2, calibrating: 2 }[phase];
    const checks = [
      { ok: !!streamRef.current && phase !== 'intro', label: 'Camera connected' },
      { ok: phase === 'calibrate' || phase === 'calibrating', label: 'Face tracking ready' },
      { ok: frame?.faceCount === 1, label: 'Exactly one face visible', pending: phase !== 'calibrate' && phase !== 'calibrating' },
      { ok: frame ? !frame.lowQuality : false, label: 'Lighting is good', pending: phase !== 'calibrate' && phase !== 'calibrating' },
    ];
    return (
      <div className="focus-page">
        <div className="focus-top">
          <Logo />
          <Link to="/student" className="btn ghost"><Icon name="x" size={16} /> Leave</Link>
        </div>
        <div className="setup-wrap fade-in">
          <div className="setup-head">
            <div className="eyebrow">Exam setup</div>
            <h1>{exam?.title || 'Loading exam…'}</h1>
            {exam && <div className="meta-row"><span><Icon name="file" size={15} /> {exam.questions.length} questions</span><span><Icon name="clock" size={15} /> {exam.duration_min} minutes</span></div>}
          </div>

          <ol className="stepper">
            {SETUP_STEPS.map((s, i) => (
              <li key={s.key} className={i < stepIndex ? 'done' : i === stepIndex ? 'active' : ''}>
                <span className="stepper-dot">{i < stepIndex ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}</span>{s.label}
              </li>
            ))}
            <li><span className="stepper-dot">4</span>Exam</li>
          </ol>

          {error && <div className="alert error"><Icon name="alert" /><div>{error}</div></div>}

          <div className="setup-grid">
            <div className="setup-cam">
              {phase === 'intro' ? (
                <div className="cam-placeholder">
                  <Icon name="camera" size={40} strokeWidth={1.5} />
                  <p>Camera preview appears here</p>
                </div>
              ) : camera}
              {(phase === 'calibrate' || phase === 'calibrating') && (
                <p className="cam-hint"><Icon name="info" size={14} /> Fit your face inside the oval and look at the screen.</p>
              )}
            </div>

            <div className="card setup-panel">
              {phase === 'intro' && (
                <>
                  <h3>Before you begin</h3>
                  <ul className="check-list">
                    <li><Icon name="lock" size={16} /> Video is analysed in your browser — nothing is recorded or uploaded.</li>
                    <li><Icon name="sun" size={16} /> Sit in a well-lit place, centred in front of the camera.</li>
                    <li><Icon name="users" size={16} /> Make sure you are alone in the frame.</li>
                    <li><Icon name="flag" size={16} /> Moments like looking away for several seconds are logged for review.</li>
                  </ul>
                  <button className="btn primary lg block" onClick={enableCamera} disabled={!exam}><Icon name="camera" size={18} /> Enable camera</button>
                  <Link to="/student/guide" className="link-arrow center">Read the exam guidelines <Icon name="chevronRight" size={14} /></Link>
                </>
              )}
              {phase === 'camera' && <div className="loading-block"><span className="spinner" /><div><strong>Waiting for camera permission…</strong><p className="muted">Click “Allow” in your browser’s prompt.</p></div></div>}
              {phase === 'loading' && <div className="loading-block"><span className="spinner" /><div><strong>{loadingText}</strong><p className="muted">This takes 10–40 seconds the first time and is cached afterwards.</p></div></div>}
              {(phase === 'calibrate' || phase === 'calibrating') && (
                <>
                  <h3>Calibration</h3>
                  <p className="muted">Look straight at the screen and keep your head still for 3 seconds. This records your neutral head position and gaze, so small differences in camera placement aren’t flagged.</p>
                  <ul className="live-checks">
                    {checks.map((c) => (
                      <li key={c.label} className={c.ok ? 'ok' : c.pending ? '' : 'bad'}>
                        <span className="check-dot"><Icon name={c.ok ? 'check' : 'x'} size={12} strokeWidth={3} /></span>{c.label}
                      </li>
                    ))}
                  </ul>
                  {phase === 'calibrating' && <div className="progress"><div style={{ width: `${calibProgress * 100}%` }} /></div>}
                  <button className="btn primary lg block" onClick={runCalibration} disabled={phase === 'calibrating'}>
                    {phase === 'calibrating' ? <><span className="spinner sm" /> Calibrating…</> : <>Calibrate & start exam</>}
                  </button>
                  <p className="muted small center">The timer starts as soon as calibration succeeds.</p>
                </>
              )}
            </div>
          </div>
          {phase !== 'intro' && (
            <div className="center">
              <button className="btn ghost sm" onClick={() => setShowDebug((s) => !s)}><Icon name="bug" size={14} /> {showDebug ? 'Hide' : 'Show'} debug panel</button>
              {showDebug && <DebugPanel frame={frame} />}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- exam ---------------------------------------------------------------
  const q = exam.questions[current];
  const total = exam.questions.length;
  const answeredCount = exam.questions.filter((x) => answers[x.id] !== undefined).length;
  const markedCount = exam.questions.filter((x) => marked[x.id]).length;
  const timerTone = remaining === null ? '' : remaining < 60000 ? 'danger' : remaining < 120000 ? 'warn' : '';

  return (
    <div className="focus-page exam-mode">
      <header className="exam-bar">
        <div className="exam-bar-left">
          <span className="logo-mark"><Icon name="eye" size={16} /></span>
          <div>
            <div className="exam-title">{exam.title}</div>
            <div className="exam-progress"><div className="bar"><div style={{ width: `${(answeredCount / total) * 100}%` }} /></div><span>{answeredCount}/{total} answered</span></div>
          </div>
        </div>
        <div className="exam-bar-right">
          <div className={`timer ${timerTone}`}><Icon name="clock" size={18} /> {remaining === null ? '--:--' : fmt(remaining)}</div>
          <button className="btn primary" onClick={() => setConfirmOpen(true)} disabled={phase === 'submitting'}>{phase === 'submitting' ? 'Submitting…' : 'Finish exam'}</button>
        </div>
      </header>

      {error && <div className="exam-alert"><div className="alert error"><Icon name="alert" />{error}</div></div>}
      {sendErrors > 0 && <div className="exam-alert"><div className="alert warn"><Icon name="alert" />Some monitoring events could not be sent ({sendErrors}). Check your connection.</div></div>}

      <div className="exam-layout">
        <main className="card question-card fade-in" key={q.id}>
          <div className="q-head">
            <span className="q-count">Question {current + 1} of {total}</span>
            <span className="q-marks">{q.marks} mark{q.marks > 1 ? 's' : ''}</span>
            <button className={`btn sm ${marked[q.id] ? 'marked' : 'ghost'}`} onClick={() => setMarked((m) => ({ ...m, [q.id]: !m[q.id] }))}>
              <Icon name="flag" size={14} /> {marked[q.id] ? 'Marked for review' : 'Mark for review'}
            </button>
          </div>
          <h2 className="q-text">{q.text}</h2>
          <div className="options">
            {q.options.map((opt, i) => (
              <label key={i} className={`option ${answers[q.id] === i ? 'selected' : ''}`}>
                <input type="radio" name={`q${q.id}`} checked={answers[q.id] === i} onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))} />
                <span className="opt-letter">{LETTERS[i]}</span>
                <span className="opt-text">{opt}</span>
                {answers[q.id] === i && <Icon name="checkCircle" size={20} className="opt-check" />}
              </label>
            ))}
          </div>
          <div className="q-foot">
            <button className="btn" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}><Icon name="chevronLeft" size={16} /> Previous</button>
            {answers[q.id] !== undefined && <button className="link-btn" onClick={() => setAnswers((a) => { const n = { ...a }; delete n[q.id]; return n; })}>Clear answer</button>}
            {current < total - 1
              ? <button className="btn primary" onClick={() => setCurrent((c) => c + 1)}>Next <Icon name="chevronRight" size={16} /></button>
              : <button className="btn primary" onClick={() => setConfirmOpen(true)}>Review & submit <Icon name="checkCircle" size={16} /></button>}
          </div>
          <div className="kbd-hint"><Icon name="keyboard" size={14} /> <kbd>1</kbd>–<kbd>{q.options.length}</kbd> select · <kbd>←</kbd><kbd>→</kbd> navigate · <kbd>M</kbd> mark · answers auto-saved</div>
        </main>

        <aside className="exam-side">
          <div className="card side-card cam-card">{camera}</div>

          <div className="card side-card">
            <div className="side-title">Questions</div>
            <div className="q-grid">
              {exam.questions.map((x, i) => (
                <button key={x.id} title={`Question ${i + 1}`}
                  className={`qdot ${i === current ? 'cur' : ''} ${answers[x.id] !== undefined ? 'done' : ''} ${marked[x.id] ? 'flagged' : ''}`}
                  onClick={() => setCurrent(i)}>{i + 1}</button>
              ))}
            </div>
            <div className="legend">
              <span><i className="lgd done" /> Answered</span>
              <span><i className="lgd flagged" /> Marked</span>
              <span><i className="lgd" /> Not answered</span>
            </div>
          </div>

          {alerts.length > 0 && (
            <div className="card side-card alerts">
              <div className="side-title">Recent flags</div>
              {alerts.map((a) => (
                <div key={a.key} className={`flag-item sev ${a.severity}`}>
                  <Icon name={EVENT_META[a.type]?.icon} size={14} /> <span>{LABELS[a.type]}</span><time>{a.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                </div>
              ))}
              <div className="muted small">Flags are reviewed by your instructor.</div>
            </div>
          )}

          <button className="btn ghost sm" onClick={() => setShowDebug((s) => !s)}><Icon name="bug" size={14} /> {showDebug ? 'Hide' : 'Show'} debug panel</button>
          {showDebug && <DebugPanel frame={frame} />}
        </aside>
      </div>

      <Modal open={confirmOpen} title="Submit your exam?" onClose={() => setConfirmOpen(false)}
        actions={<>
          <button className="btn" onClick={() => setConfirmOpen(false)}>Keep working</button>
          <button className="btn primary" onClick={() => submit(false)}>Submit now</button>
        </>}>
        <div className="submit-summary">
          <div><strong>{answeredCount}</strong><span>Answered</span></div>
          <div className={answeredCount < total ? 'warn' : ''}><strong>{total - answeredCount}</strong><span>Unanswered</span></div>
          <div className={markedCount ? 'warn' : ''}><strong>{markedCount}</strong><span>Marked</span></div>
        </div>
        {answeredCount < total && <p className="muted">You still have unanswered questions. Unanswered questions score zero.</p>}
        <p className="muted">After submitting you can’t change your answers. Time remaining: <strong>{remaining === null ? '--:--' : fmt(remaining)}</strong>.</p>
      </Modal>

      <Toasts items={toasts} onDismiss={(id) => setToasts((l) => l.filter((t) => t.id !== id))} />
    </div>
  );
}

function DebugPanel({ frame }) {
  const C = ENGINE_CONFIG;
  const n = (x, d = 1) => (x === null || x === undefined ? '–' : Number(x).toFixed(d));
  if (!frame) return <div className="card debug">No frames yet.</div>;
  const raw = frame.calibrating || frame.preview;
  return (
    <div className="card debug">
      <table>
        <tbody>
          <tr><td>Backend / FPS</td><td>{tfBackend()} / {n(frame.fps)}</td></tr>
          <tr><td>Brightness</td><td>{n(frame.brightness, 0)} {frame.lowQuality ? '(too dark)' : ''}</td></tr>
          <tr><td>Face count</td><td>{frame.faceCount ?? '–'}</td></tr>
          {raw ? (
            <tr><td>Raw yaw / pitch</td><td>{n(frame.pose?.yaw)}° / {n(frame.pose?.pitch)}°</td></tr>
          ) : (
            <>
              <tr><td>Yaw Δ (±{C.headTurnYawDeg}°)</td><td>{n(frame.yaw)}°</td></tr>
              <tr><td>Pitch Δ (&lt; {C.lookDownPitchDeg}°)</td><td>{n(frame.pitch)}°</td></tr>
              <tr><td>Gaze H Δ (±{C.gazeHorizontalDelta})</td><td>{n(frame.gazeH, 3)}</td></tr>
              <tr><td>Gaze V Δ (+down)</td><td>{n(frame.gazeV, 3)}</td></tr>
              <tr><td>EAR / blink</td><td>{n(frame.gaze?.ear, 3)} {frame.blink ? '(blink)' : ''}</td></tr>
              <tr><td>Conditions</td><td>{frame.flags ? Object.entries(frame.flags).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none' : '–'}</td></tr>
              <tr><td>Open events</td><td>{frame.active ? Object.entries(frame.active).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none' : '–'}</td></tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}
