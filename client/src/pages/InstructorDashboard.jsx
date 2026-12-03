import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PageHeader, EmptyState, Spinner, initials } from '../components/Layout.jsx';
import { useExams, useExamLive } from '../useExamLive.js';
import { EVENT_META, LEVEL_TONE, fmtDur, fmtTime, timeAgo } from '../labels.js';

export function ExamPicker({ exams, examId, setExamId }) {
  if (!exams || exams.length < 2) return null;
  return (
    <select className="select" value={examId ?? ''} onChange={(e) => setExamId(Number(e.target.value))}>
      {exams.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
    </select>
  );
}

export function ConnBadge({ conn }) {
  const tone = conn === 'live' ? 'green' : conn === 'connecting' || conn === 'reconnecting' ? 'amber' : 'red';
  return <span className={`live-badge ${tone}`}><span className="pulse" />{conn === 'live' ? 'live' : conn}</span>;
}

function Stat({ icon, label, value, tone, hint }) {
  return (
    <div className="card stat">
      <span className={`stat-icon ${tone || ''}`}><Icon name={icon} size={20} /></span>
      <div>
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}

export function FeedItem({ ev }) {
  if (ev.kind === 'info') {
    return (
      <div className="feed-item info">
        <span className="feed-icon neutral"><Icon name={ev.icon} size={14} /></span>
        <div className="feed-body"><div>{ev.text}</div><time>{fmtTime(ev.at)}</time></div>
      </div>
    );
  }
  const meta = EVENT_META[ev.type] || {};
  return (
    <Link to={`/report/${ev.attempt_id}`} className={`feed-item sev ${ev.severity}`}>
      <span className="feed-icon" style={{ background: meta.color }}><Icon name={meta.icon} size={14} /></span>
      <div className="feed-body">
        <div><strong>{ev.student_name}</strong> — {meta.label || ev.type}</div>
        <time>{fmtTime(ev.start_ts)}{ev.duration_ms ? ` · ${fmtDur(ev.duration_ms)}` : ''} · attempt #{ev.attempt_id}</time>
      </div>
      <span className={`sev-pill ${ev.severity}`}>{ev.severity}</span>
    </Link>
  );
}

export default function InstructorDashboard() {
  const { exams, examId, setExamId, error: examsError } = useExams();
  const { attempts, feed, conn, error, reload } = useExamLive(examId);
  const exam = exams?.find((e) => e.id === examId);

  const inProgress = attempts?.filter((a) => !a.submitted_at) || [];
  const submitted = attempts?.filter((a) => a.submitted_at) || [];
  const needReview = attempts?.filter((a) => a.integrity_level !== 'No concerns') || [];
  const avg = submitted.length ? submitted.reduce((s, a) => s + a.score / (a.max_score || 1), 0) / submitted.length : null;

  return (
    <div className="page">
      <PageHeader title="Dashboard"
        subtitle={exam ? <>Monitoring <strong>{exam.title}</strong> · {exam.question_count} questions · {exam.duration_min} min</> : 'Loading…'}
        actions={<><ExamPicker exams={exams} examId={examId} setExamId={setExamId} /><button className="btn" onClick={reload}><Icon name="refresh" size={16} /> Refresh</button></>} />

      {(examsError || error) && <div className="alert error"><Icon name="alert" />{examsError || error}</div>}
      {!attempts && !error && <Spinner label="Loading attempts…" />}

      {attempts && (
        <>
          <div className="stats">
            <Stat icon="users" label="Total attempts" value={attempts.length} />
            <Stat icon="activity" label="In progress now" value={inProgress.length} tone="blue" hint={inProgress.length ? inProgress.map((a) => a.student_name).join(', ') : 'No one is writing'} />
            <Stat icon="alert" label="Need review" value={needReview.length} tone={needReview.length ? 'amber' : 'green'} hint={`${attempts.reduce((s, a) => s + a.event_count, 0)} events flagged in total`} />
            <Stat icon="chart" label="Average score" value={avg === null ? '–' : `${Math.round(avg * 100)}%`} tone="violet" hint={`${submitted.length} submitted`} />
          </div>

          <div className="dash-grid">
            <div className="card">
              <div className="card-head">
                <h3><Icon name="list" size={18} /> Recent attempts</h3>
                <Link to="/instructor/attempts" className="link-arrow">View all <Icon name="chevronRight" size={14} /></Link>
              </div>
              {attempts.length === 0 ? (
                <EmptyState icon="users" title="No attempts yet">Ask a student to log in and start the exam — it will appear here instantly.</EmptyState>
              ) : (
                <div className="attempt-list">
                  {attempts.slice(0, 6).map((a) => (
                    <Link to={`/report/${a.id}`} className="attempt-row" key={a.id}>
                      <span className="avatar sm">{initials(a.student_name)}</span>
                      <div className="attempt-main">
                        <strong>{a.student_name}</strong>
                        <small>#{a.id} · started {timeAgo(a.started_at)}</small>
                      </div>
                      <div className="attempt-status">
                        {a.submitted_at ? <span className="badge green">Submitted</span> : <span className="badge blue"><span className="pulse" /> Writing</span>}
                      </div>
                      <div className="attempt-score">{a.score !== null ? `${a.score}/${a.max_score}` : '–'}</div>
                      <span className={`level-chip ${LEVEL_TONE[a.integrity_level]}`}>{a.event_count} event{a.event_count === 1 ? '' : 's'}</span>
                      <Icon name="chevronRight" size={16} className="row-chevron" />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="card feed">
              <div className="card-head">
                <h3><Icon name="activity" size={18} /> Live event feed</h3>
                <ConnBadge conn={conn} />
              </div>
              {feed.length === 0 ? (
                <EmptyState icon="eye" title="All quiet">Flags appear here in real time while students write the exam.</EmptyState>
              ) : (
                <div className="feed-list">{feed.map((ev) => <FeedItem key={(ev.kind || '') + ev.id} ev={ev} />)}</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
