import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Logo, initials } from '../components/Layout.jsx';

const DEMO = [
  { email: 'instructor@uni.edu', password: 'instructor123', name: 'Dr. Instructor', role: 'Instructor' },
  { email: 'alice@uni.edu', password: 'student123', name: 'Alice Student', role: 'Student' },
  { email: 'bob@uni.edu', password: 'student123', name: 'Bob Student', role: 'Student' },
];

const FEATURES = [
  { icon: 'lock', title: 'Private by design', text: 'Video is analysed in your browser. Nothing is recorded or uploaded.' },
  { icon: 'eye', title: 'Gaze & head tracking', text: 'Face mesh, head pose and iris tracking detect sustained distractions.' },
  { icon: 'shield', title: 'Fair review', text: 'Flags are evidence for an instructor — never an automatic verdict.' },
];

export default function Login() {
  const { login, notice } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const doLogin = async (em, pw) => {
    setBusy(true); setError(null);
    try { await login(em, pw); nav('/'); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <section className="auth-hero">
        <Logo light />
        <div className="hero-copy">
          <h1>Online exams you can trust, <span>without the surveillance.</span></h1>
          <p>Browser-based proctoring with behaviour and gaze tracking. Students take exams as usual; instructors receive a clear integrity report.</p>
          <div className="features">
            {FEATURES.map((f) => (
              <div className="feature" key={f.title}>
                <span className="feature-icon"><Icon name={f.icon} /></span>
                <div><strong>{f.title}</strong><p>{f.text}</p></div>
              </div>
            ))}
          </div>
        </div>
        <div className="hero-foot">DMI St. Eugene University · Department of CSE</div>
      </section>

      <section className="auth-panel">
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); doLogin(email, password); }}>
          <h2>Welcome back</h2>
          <p className="muted">Sign in to continue to your exams.</p>
          {notice && <div className="alert warn"><Icon name="clock" />{notice}</div>}
          {error && <div className="alert error"><Icon name="alert" />{error}</div>}

          <label className="field">
            <span>Email</span>
            <div className="input-wrap"><Icon name="user" size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@uni.edu" required autoFocus autoComplete="username" /></div>
          </label>
          <label className="field">
            <span>Password</span>
            <div className="input-wrap"><Icon name="lock" size={16} />
              <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" />
              <button type="button" className="link-btn" onClick={() => setShowPw((s) => !s)}>{showPw ? 'Hide' : 'Show'}</button>
            </div>
          </label>
          <button className="btn primary lg block" disabled={busy}>{busy ? <><span className="spinner sm" /> Signing in…</> : 'Sign in'}</button>

          <div className="divider"><span>or use a demo account</span></div>
          <div className="demo-list">
            {DEMO.map((d) => (
              <button type="button" key={d.email} className="demo-account" disabled={busy}
                onClick={() => { setEmail(d.email); setPassword(d.password); doLogin(d.email, d.password); }}>
                <span className={`avatar sm ${d.role === 'Instructor' ? 'violet' : ''}`}>{initials(d.name)}</span>
                <span className="demo-meta"><strong>{d.name}</strong><small>{d.email}</small></span>
                <span className="tag">{d.role}</span>
              </button>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}
