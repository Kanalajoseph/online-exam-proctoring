import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { PageHeader, EmptyState, Spinner } from '../components/Layout.jsx';
import { fmtDateTime } from '../labels.js';

const STEPS = [
  { icon: 'camera', title: 'Allow camera', text: 'Your browser asks for webcam access.' },
  { icon: 'eye', title: 'Calibrate', text: 'Look at the screen for 3 seconds.' },
  { icon: 'file', title: 'Answer', text: 'Timer starts; answers auto-save.' },
  { icon: 'checkCircle', title: 'Submit', text: 'See your score immediately.' },
];

export default function StudentExams() {
  const { user } = useAuth();
  const [exams, setExams] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { api('/exams').then(setExams).catch((e) => setError(e.message)); }, []);

  const firstName = user.name.split(' ')[0];
  return (
    <div className="page">
      <PageHeader title={`Hello, ${firstName} 👋`} subtitle="Here are the exams available to you." />

      <div className="card steps-card">
        <div className="steps-title"><Icon name="info" size={16} /> How a proctored exam works</div>
        <div className="steps">
          {STEPS.map((s, i) => (
            <div className="step" key={s.title}>
              <span className="step-num">{i + 1}</span>
              <span className="step-icon"><Icon name={s.icon} /></span>
              <div><strong>{s.title}</strong><p>{s.text}</p></div>
            </div>
          ))}
        </div>
        <Link to="/student/guide" className="link-arrow">Read the full exam guidelines <Icon name="chevronRight" size={14} /></Link>
      </div>

      <h2 className="section-title">Available exams</h2>
      {error && <div className="alert error"><Icon name="alert" />{error}</div>}
      {!exams && !error && <Spinner label="Loading exams…" />}
      {exams?.length === 0 && <EmptyState icon="book" title="No exams yet">Your instructor hasn't published any exams.</EmptyState>}

      <div className="exam-grid">
        {exams?.map((ex) => {
          const a = ex.my_attempt;
          const inProgress = a && !a.submitted_at;
          const done = a?.submitted_at;
          return (
            <div className="card exam-card" key={ex.id}>
              <div className="exam-card-top">
                <span className="exam-icon"><Icon name="book" size={22} /></span>
                {inProgress ? <span className="badge amber">In progress</span>
                  : done ? <span className="badge green">Completed</span>
                    : <span className="badge blue">Available</span>}
              </div>
              <h3>{ex.title}</h3>
              <div className="meta-row">
                <span><Icon name="file" size={15} /> {ex.question_count} questions</span>
                <span><Icon name="clock" size={15} /> {ex.duration_min} min</span>
                <span><Icon name="user" size={15} /> {ex.instructor_name}</span>
              </div>
              {done && <div className="result-line"><Icon name="checkCircle" size={16} /> Last score <strong>{a.score}/{ex.question_count}</strong> · {fmtDateTime(a.submitted_at)}</div>}
              {inProgress && <div className="result-line warn"><Icon name="clock" size={16} /> Started {fmtDateTime(a.started_at)} — resume before time runs out.</div>}
              <div className="exam-card-foot">
                <span className="proctor-chip"><Icon name="camera" size={14} /> Webcam proctored</span>
                <Link className="btn primary" to={`/exam/${ex.id}`}>
                  {inProgress ? 'Resume exam' : done ? 'Retake exam' : 'Start exam'} <Icon name="chevronRight" size={16} />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
