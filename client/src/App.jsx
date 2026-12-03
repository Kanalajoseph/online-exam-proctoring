import { Navigate, Route, Routes, Link } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout, { EmptyState } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import StudentExams from './pages/StudentExams.jsx';
import Guide from './pages/Guide.jsx';
import ExamSession from './pages/ExamSession.jsx';
import InstructorDashboard from './pages/InstructorDashboard.jsx';
import Attempts from './pages/Attempts.jsx';
import Report from './pages/Report.jsx';

function RequireRole({ role, shell = true, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return shell ? <Layout>{children}</Layout> : children;
}

function Home() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'instructor' ? '/instructor' : '/student'} replace />;
}

function NotFound() {
  return (
    <div className="page">
      <EmptyState icon="alert" title="Page not found">
        The page you are looking for does not exist. <Link to="/">Go to your home page</Link>.
      </EmptyState>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/student" element={<RequireRole role="student"><StudentExams /></RequireRole>} />
      <Route path="/student/guide" element={<RequireRole role="student"><Guide /></RequireRole>} />
      {/* The exam runs in a focused, full-screen layout without the sidebar. */}
      <Route path="/exam/:id" element={<RequireRole role="student" shell={false}><ExamSession /></RequireRole>} />
      <Route path="/instructor" element={<RequireRole role="instructor"><InstructorDashboard /></RequireRole>} />
      <Route path="/instructor/attempts" element={<RequireRole role="instructor"><Attempts /></RequireRole>} />
      <Route path="/report/:attemptId" element={<RequireRole role="instructor"><Report /></RequireRole>} />
      <Route path="*" element={user ? <Layout><NotFound /></Layout> : <Navigate to="/login" replace />} />
    </Routes>
  );
}
