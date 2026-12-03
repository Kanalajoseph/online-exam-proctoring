import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PageHeader, EmptyState, Spinner, initials } from '../components/Layout.jsx';
import { useExams, useExamLive } from '../useExamLive.js';
import { ExamPicker, ConnBadge } from './InstructorDashboard.jsx';
import { LEVEL_TONE, fmtDateTime, fmtDur } from '../labels.js';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'progress', label: 'In progress' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'review', label: 'Needs review' },
];

export default function Attempts() {
  const { exams, examId, setExamId, error: examsError } = useExams();
  const { attempts, conn, error, reload } = useExamLive(examId);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');

  const rows = useMemo(() => (attempts || []).filter((a) => {
    if (q && !`${a.student_name} ${a.student_email} ${a.id}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'progress') return !a.submitted_at;
    if (filter === 'submitted') return !!a.submitted_at;
    if (filter === 'review') return a.integrity_level !== 'No concerns';
    return true;
  }), [attempts, q, filter]);

  const count = (k) => (attempts || []).filter((a) => (k === 'progress' ? !a.submitted_at : k === 'submitted' ? a.submitted_at : k === 'review' ? a.integrity_level !== 'No concerns' : true)).length;

  return (
    <div className="page">
      <PageHeader crumbs={[{ label: 'Dashboard', to: '/instructor' }, { label: 'Attempts & reports' }]}
        title="Attempts & reports" subtitle="Open any attempt to see its integrity report."
        actions={<><ConnBadge conn={conn} /><ExamPicker exams={exams} examId={examId} setExamId={setExamId} /><button className="btn" onClick={reload}><Icon name="refresh" size={16} /> Refresh</button></>} />

      {(examsError || error) && <div className="alert error"><Icon name="alert" />{examsError || error}</div>}

      <div className="card">
        <div className="toolbar">
          <div className="search"><Icon name="search" size={16} /><input placeholder="Search student, email or attempt #" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="segmented">
            {FILTERS.map((f) => (
              <button key={f.key} className={filter === f.key ? 'active' : ''} onClick={() => setFilter(f.key)}>
                {f.label} <span className="count">{count(f.key)}</span>
              </button>
            ))}
          </div>
        </div>

        {!attempts ? <Spinner label="Loading…" /> : rows.length === 0 ? (
          <EmptyState icon="search" title={attempts.length ? 'No matching attempts' : 'No attempts yet'}>
            {attempts.length ? 'Try a different search or filter.' : 'Attempts show up here as soon as a student starts the exam.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Student</th><th>Attempt</th><th>Started</th><th>Duration</th><th>Status</th><th>Score</th><th>Events</th><th>Integrity</th><th /></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td><div className="cell-user"><span className="avatar sm">{initials(a.student_name)}</span><div><strong>{a.student_name}</strong><small>{a.student_email}</small></div></div></td>
                    <td>#{a.id}</td>
                    <td>{fmtDateTime(a.started_at)}</td>
                    <td>{a.submitted_at ? fmtDur(new Date(a.submitted_at) - new Date(a.started_at)) : '–'}</td>
                    <td>{a.submitted_at ? <span className="badge green">Submitted</span> : <span className="badge blue"><span className="pulse" /> Writing</span>}</td>
                    <td>{a.score !== null ? <strong>{a.score}/{a.max_score}</strong> : '–'}</td>
                    <td>{a.event_count}{a.high_count > 0 && <span className="sev-pill High">{a.high_count} high</span>}</td>
                    <td><span className={`level-chip ${LEVEL_TONE[a.integrity_level]}`}>{a.integrity_level}</span></td>
                    <td><Link className="btn sm" to={`/report/${a.id}`}>Report <Icon name="chevronRight" size={14} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
