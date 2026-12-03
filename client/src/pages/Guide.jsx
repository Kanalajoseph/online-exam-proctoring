import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PageHeader } from '../components/Layout.jsx';
import { EVENT_META } from '../labels.js';

const TIPS = [
  { icon: 'sun', title: 'Good lighting', text: 'Face a window or lamp. Avoid strong light behind you — backlit faces are hard to detect.' },
  { icon: 'camera', title: 'Camera at eye level', text: 'Sit centred, about an arm’s length from the screen, with your whole face visible.' },
  { icon: 'users', title: 'Be alone', text: 'Make sure nobody else appears in the camera frame during the exam.' },
  { icon: 'cpu', title: 'Close heavy apps', text: 'Face tracking runs on your computer. Closing other apps keeps it smooth.' },
];

const WHAT = {
  NO_FACE: 'No face visible for more than 3 seconds.',
  MULTI_FACE: 'Two or more faces visible for more than 1 second.',
  HEAD_TURN: 'Head turned more than 30° to the side for over 3 seconds.',
  GAZE_AWAY: 'Eyes looking well away from the screen for over 3 seconds.',
  LOOK_DOWN: 'Head and eyes pointed down for over 4 seconds.',
};

export default function Guide() {
  return (
    <div className="page narrow">
      <PageHeader crumbs={[{ label: 'My exams', to: '/student' }, { label: 'Guidelines' }]} title="Exam guidelines"
        subtitle="What to expect from a proctored exam, and how to set up for a smooth session." />

      <div className="card highlight">
        <span className="highlight-icon"><Icon name="lock" size={22} /></span>
        <div>
          <h3>Your privacy</h3>
          <p>Your webcam video is analysed <strong>inside your browser</strong> and is never recorded or uploaded. Only short event records (type, time, duration) are sent to your instructor. The camera turns off as soon as you submit.</p>
        </div>
      </div>

      <h2 className="section-title">Before you start</h2>
      <div className="tip-grid">
        {TIPS.map((t) => (
          <div className="card tip" key={t.title}>
            <span className="tip-icon"><Icon name={t.icon} /></span>
            <strong>{t.title}</strong>
            <p>{t.text}</p>
          </div>
        ))}
      </div>

      <h2 className="section-title">What gets flagged</h2>
      <div className="card">
        <div className="flag-list">
          {Object.entries(WHAT).map(([k, text]) => (
            <div className="flag-row" key={k}>
              <span className="flag-dot" style={{ background: EVENT_META[k].color }}><Icon name={EVENT_META[k].icon} size={15} /></span>
              <div><strong>{EVENT_META[k].label}</strong><p>{text}</p></div>
            </div>
          ))}
        </div>
        <div className="alert info" style={{ marginTop: 16 }}><Icon name="shield" />
          A flag is not an accusation. Brief glances, blinking and thinking are normal and ignored. Your instructor reviews every report personally.
        </div>
      </div>

      <h2 className="section-title">During the exam</h2>
      <div className="card">
        <ul className="check-list">
          <li><Icon name="check" size={16} /> Answers are saved on your device after every click — a page reload won't lose them.</li>
          <li><Icon name="check" size={16} /> Use <kbd>1</kbd>–<kbd>4</kbd> to pick an option and <kbd>←</kbd> <kbd>→</kbd> to move between questions.</li>
          <li><Icon name="check" size={16} /> Mark questions for review and jump back via the question navigator.</li>
          <li><Icon name="check" size={16} /> The exam submits automatically when the timer reaches zero.</li>
        </ul>
      </div>
      <Link to="/student" className="btn primary"><Icon name="chevronLeft" size={16} /> Back to my exams</Link>
    </div>
  );
}
