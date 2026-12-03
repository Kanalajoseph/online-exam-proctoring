import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PageHeader, Spinner, EmptyState, initials } from '../components/Layout.jsx';
import { EVENT_META, EVENT_TYPES, LEVEL_TONE, fmtDur, fmtTime, fmtDateTime } from '../labels.js';

const LEVEL_TEXT = {
  'No concerns': 'No significant behaviour was flagged during this attempt.',
  'Review suggested': 'Some moments were flagged. Review the timeline before drawing conclusions.',
  'Review strongly suggested': 'Several or high-severity moments were flagged. A careful review is recommended.',
};

export default function Report() {
  const { attemptId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);

  const load = useCallback(() => {
    api(`/attempts/${attemptId}/report`).then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  }, [attemptId]);
  useEffect(() => { load(); }, [load]);

  const crumbs = [{ label: 'Dashboard', to: '/instructor' }, { label: 'Attempts', to: '/instructor/attempts' }, { label: `Report #${attemptId}` }];
  if (error) return <div className="page"><PageHeader crumbs={crumbs} title="Integrity report" /><div className="alert error"><Icon name="alert" />{error}</div></div>;
  if (!data) return <div className="page"><PageHeader crumbs={crumbs} title="Integrity report" /><Spinner label="Loading report…" /></div>;

  const { attempt: a, counts, timeline, integrity } = data;
  const start = new Date(a.started_at).getTime();
  const span = Math.max(a.elapsed_ms, 1);
  const countOf = Object.fromEntries(counts.map((c) => [c.type, c]));
  const maxCount = Math.max(1, ...counts.map((c) => c.count));
  const tone = LEVEL_TONE[integrity.level];
  const pct = a.max_score ? Math.round(((a.score ?? 0) / a.max_score) * 100) : 0;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="page report">
      <PageHeader crumbs={crumbs} title={`Integrity report · attempt #${a.id}`}
        subtitle={`${a.exam_title}`}
        actions={<>
          <button className="btn" onClick={load}><Icon name="refresh" size={16} /> Refresh</button>
          <button className="btn" onClick={() => window.print()}><Icon name="printer" size={16} /> Print</button>
        </>} />

      <div className="alert info"><Icon name="shield" /><div><strong>Note:</strong> {data.disclaimer}</div></div>

      <div className="report-top">
        <div className="card student-card">
          <div className="student-head">
            <span className="avatar lg">{initials(a.student_name)}</span>
            <div><h3>{a.student_name}</h3><span className="muted">{a.student_email}</span></div>
          </div>
          <div className="kv-grid">
            <div><span>Started</span><strong>{fmtDateTime(a.started_at)}</strong></div>
            <div><span>Submitted</span><strong>{a.submitted_at ? fmtDateTime(a.submitted_at) : <span className="badge blue">In progress</span>}</strong></div>
            <div><span>Time taken</span><strong>{fmtDur(a.elapsed_ms)} <small className="muted">of {a.duration_min} min</small></strong></div>
            <div><span>Score</span><strong>{a.score ?? '–'} / {a.max_score} {a.score !== null && <small className="muted">({pct}%)</small>}</strong></div>
          </div>
        </div>

        <div className={`card indicator ${tone}`}>
          <div className="indicator-head">
            <span className={`indicator-icon ${tone}`}><Icon name={tone === 'green' ? 'checkCircle' : 'alert'} size={22} /></span>
            <div><div className="muted small">Integrity indicator</div><div className="level">{integrity.level}</div></div>
          </div>
          <p>{LEVEL_TEXT[integrity.level]}</p>
          <div className="mini-stats">
            <div><strong>{timeline.length}</strong><span>events</span></div>
            <div><strong>{integrity.highCount}</strong><span>high severity</span></div>
            <div><strong>{fmtDur(data.longestAbsenceMs)}</strong><span>longest absence</span></div>
            <div><strong>{fmtDur(data.longestGazeDeviationMs)}</strong><span>longest look-away</span></div>
          </div>
          <div className="muted small">Weighted score {integrity.weightedScore} (Low = 1, Medium = 2, High = 3)</div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3><Icon name="chart" size={18} /> Events by type</h3></div>
        <div className="type-bars">
          {EVENT_TYPES.map((t) => {
            const c = countOf[t];
            const meta = EVENT_META[t];
            return (
              <div className={`type-row ${c ? '' : 'zero'}`} key={t}>
                <span className="type-icon" style={{ background: meta.color }}><Icon name={meta.icon} size={14} /></span>
                <div className="type-name"><strong>{meta.label}</strong><code>{t}</code></div>
                <div className="type-bar"><div style={{ width: `${((c?.count || 0) / maxCount) * 100}%`, background: meta.color }} /></div>
                <div className="type-count">{c?.count ?? 0}</div>
                <div className="type-detail">
                  {c ? <>{fmtDur(c.total_ms)} total · {c.high ? <span className="sev-pill High">{c.high} High</span> : null}{c.medium ? <span className="sev-pill Medium">{c.medium} Med</span> : null}{c.low ? <span className="sev-pill Low">{c.low} Low</span> : null}</> : <span className="muted">none</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3><Icon name="clock" size={18} /> Timeline</h3>
          <div className="sev-legend"><span><i className="Low" /> Low</span><span><i className="Medium" /> Medium</span><span><i className="High" /> High</span></div>
        </div>
        <div className="tl">
          {EVENT_TYPES.map((t) => (
            <div className="tl-row" key={t}>
              <div className="tl-label">{EVENT_META[t].label}</div>
              <div className="tl-track">
                {ticks.slice(1, -1).map((x) => <span key={x} className="tl-grid" style={{ left: `${x * 100}%` }} />)}
                {timeline.filter((e) => e.type === t).map((e) => {
                  const left = ((new Date(e.start_ts).getTime() - start) / span) * 100;
                  const width = Math.max((e.duration_ms / span) * 100, 0.8);
                  return <button key={e.id} className={`tl-bar ${e.severity} ${selected === e.id ? 'sel' : ''}`} onClick={() => setSelected(e.id)}
                    style={{ left: `${Math.max(0, Math.min(left, 99.2))}%`, width: `${Math.min(width, 100 - Math.max(0, left))}%` }}
                    title={`${fmtTime(e.start_ts)} · ${fmtDur(e.duration_ms)} · ${e.severity}`} />;
                })}
              </div>
            </div>
          ))}
          <div className="tl-axis">{ticks.map((x) => <span key={x}>{fmtDur(span * x) === '0s' ? 'start' : fmtDur(span * x)}</span>)}</div>
        </div>

        {timeline.length === 0 ? (
          <EmptyState icon="checkCircle" title="No events flagged">The candidate stayed in frame and focused throughout the attempt.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Time</th><th>Offset</th><th>Event</th><th>Severity</th><th>Duration</th><th>Measurements at flag</th></tr></thead>
              <tbody>
                {timeline.map((e) => (
                  <tr key={e.id} className={selected === e.id ? 'row-sel' : ''} onClick={() => setSelected(e.id)}>
                    <td>{fmtTime(e.start_ts)}</td>
                    <td className="muted">+{fmtDur(new Date(e.start_ts).getTime() - start)}</td>
                    <td><span className="evt"><span className="evt-dot" style={{ background: EVENT_META[e.type]?.color }} />{EVENT_META[e.type]?.label}</span></td>
                    <td><span className={`sev-pill ${e.severity}`}>{e.severity}</span></td>
                    <td>{fmtDur(e.duration_ms)}</td>
                    <td className="mono small">{e.metrics ? Object.entries(e.metrics).filter(([, v]) => v !== null).map(([k, v]) => `${k}=${v}`).join('  ') : ''}</td>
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
