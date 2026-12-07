import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ChangePasswordModal from './ChangePasswordModal';

/**
 * ProtectedRoute
 *
 * - If not authenticated → redirect to /login
 * - If authenticated but wrong role → redirect to user's own dashboard
 * - If authenticated + correct role → render children
 *
 * Usage:
 *   <ProtectedRoute>                        — any authenticated user
 *   <ProtectedRoute roles={['admin']}>      — admin only
 *   <ProtectedRoute roles={['teacher']}>    — teacher only
 */
export default function ProtectedRoute({ children, roles }) {
  const { isAuthenticated, user, authLoading, logout } = useAuth();

  if (authLoading) return <div className="spinner-wrap" role="status" aria-label="Checking session"><div className="spinner"/></div>;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roles && user && !roles.includes(user.role)) {
    // Redirect to the correct role dashboard
    const roleHome = {
      admin:   '/admin',
      teacher: '/teacher',
      student: '/student',
      judge:   '/judge',
      intern:  '/intern',
    };
    return <Navigate to={roleHome[user.role] || '/login'} replace />;
  }

  return <>
    {children}
    {roles?.includes('student') && user.mustChangePassword && <ChangePasswordModal required onSignOut={logout} />}
  </>;
}
