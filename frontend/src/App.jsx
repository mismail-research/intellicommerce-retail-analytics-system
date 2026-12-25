import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Upload from './pages/Upload';
import Analyze from './pages/Analyze';
import Rules from './pages/Rules';
import Recommendations from './pages/Recommendations';
import History from './pages/History';
import Evaluation from './pages/Evaluation';
import Hybrid from './pages/Hybrid';
import Admin from './pages/Admin';
import SecurityLog from './components/SecurityLog';
import Profile from './pages/Profile';
import appMode from './config/appMode.json';
import IntroSplash from './components/IntroSplash';

function PrivateRoute({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/login" />;
}

function AdminRoute({ children }) {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  if (!localStorage.getItem('token')) return <Navigate to="/login" />;
  if (user.role !== 'admin') return <Navigate to="/dashboard" />;
  return children;
}

function SupervisorGuard({ children }) {
  if (appMode.supervisorMode) {
    return <Navigate to="/analyze" replace />;
  }
  return children;
}

export default function App() {
  return (
    <>
    <IntroSplash />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="upload" element={<Upload />} />
        <Route path="analyze" element={<Analyze />} />
        <Route path="rules" element={<Rules />} />
        <Route path="recommendations" element={<Recommendations />} />
        <Route path="history" element={<History />} />
        <Route path="evaluation" element={<AdminRoute><Evaluation /></AdminRoute>} />
        <Route path="security" element={<AdminRoute><SecurityLog /></AdminRoute>} />
        <Route path="hybrid" element={<SupervisorGuard><Hybrid /></SupervisorGuard>} />
        <Route path="admin" element={<AdminRoute><Admin /></AdminRoute>} />
        <Route path="profile" element={<Profile />} />
      </Route>
    </Routes>
    </>
  );
}
