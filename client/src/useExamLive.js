import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, session } from './api.js';
import { API_URL } from './config.js';

/** Instructor data for one exam: attempts list + live Socket.IO feed. */
export function useExamLive(examId) {
  const [attempts, setAttempts] = useState(null);
  const [feed, setFeed] = useState([]);
  const [conn, setConn] = useState('connecting');
  const [error, setError] = useState(null);

  const reload = useCallback(() => {
    if (!examId) return;
    api(`/exams/${examId}/attempts`).then((r) => { setAttempts(r); setError(null); }).catch((e) => setError(e.message));
  }, [examId]);

  useEffect(() => { setAttempts(null); setFeed([]); reload(); }, [reload]);

  useEffect(() => {
    if (!examId) return;
    const opts = { auth: { token: session.token } };
    const socket = API_URL ? io(API_URL, opts) : io(opts);
    const join = () => socket.emit('join-exam', examId, (ack) => setConn(ack?.ok ? 'live' : 'error'));
    socket.on('connect', join);
    socket.on('disconnect', () => setConn('reconnecting'));
    socket.on('connect_error', (e) => setConn(e.message === 'unauthorized' ? 'unauthorized' : 'offline'));
    socket.on('event', (ev) => { setFeed((f) => [{ kind: 'event', ...ev }, ...f].slice(0, 100)); reload(); });
    socket.on('event-update', (ev) => setFeed((f) => f.map((x) => (x.kind === 'event' && x.id === ev.id ? { kind: 'event', ...ev } : x))));
    socket.on('attempt-started', (a) => { setFeed((f) => [{ kind: 'info', id: 's' + a.id, icon: 'play', text: `${a.student_name} started the exam`, attempt_id: a.id, at: new Date().toISOString() }, ...f]); reload(); });
    socket.on('attempt-submitted', (a) => { setFeed((f) => [{ kind: 'info', id: 'd' + a.id, icon: 'checkCircle', text: `${a.student_name} submitted (score ${a.score})`, attempt_id: a.id, at: new Date().toISOString() }, ...f]); reload(); });
    return () => socket.disconnect();
  }, [examId, reload]);

  return { attempts, feed, conn, error, reload };
}

/** Exams list + selected exam (persisted). */
export function useExams() {
  const [exams, setExams] = useState(null);
  const [error, setError] = useState(null);
  const [examId, setExamIdState] = useState(() => Number(localStorage.getItem('proctor.examId')) || null);
  useEffect(() => {
    api('/exams').then((list) => {
      setExams(list);
      setExamIdState((cur) => (list.some((e) => e.id === cur) ? cur : list[0]?.id ?? null));
    }).catch((e) => setError(e.message));
  }, []);
  const setExamId = (id) => { localStorage.setItem('proctor.examId', id); setExamIdState(id); };
  return { exams, examId, setExamId, error };
}
