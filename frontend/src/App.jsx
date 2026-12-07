import { Component } from 'react';
import {useAuth} from './context/AuthContext';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/Login';
import RoleRedirect from './pages/RoleRedirect';
import DashboardLayout from './components/DashboardLayout';
import {HomePage} from './pages/PublicPages';

function InternPortalEntry() {
  const {user} = useAuth();
  return user?.role === 'student'
    ? <Navigate to="/student/internship" replace/>
    : <DashboardLayout role="intern"/>;
}

class AppErrorBoundary extends Component {
  state = { failed:false };

  static getDerivedStateFromError() {
    return {failed:true};
  }

  render() {
    if (this.state.failed) {
      return <main className="card card-body" role="alert">
        <h1>This page could not load</h1>
        <button className="btn btn-primary" type="button" onClick={()=>window.location.reload()}>Reload page</button>
      </main>;
    }
    return this.props.children;
  }
}

/**
 * App — root router + auth context wrapper.
 *
 * Routes:
 *   /           → public academy home page
 *   /login      → LoginPage (public)
 *   /signup     → SignupPage (public)
 *   /dashboard  → RoleRedirect (protected, redirects based on role)
 *   /admin/*    → Admin dashboards (protected, role=admin)
 *   /teacher/*  → Teacher dashboards (protected, role=teacher)
 *   /student/*  → Student dashboards (protected, role=student)
 */
export default function App() {
  return (
    <AppErrorBoundary>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<Navigate to="/#about" replace />} />
          <Route path="/contact" element={<Navigate to="/#contact" replace />} />

          {/* Public Authentication Pages */}
          <Route path="/login" element={<LoginPage key="portal" />} />
          <Route path="/student/forgot-password" element={<LoginPage key="student-recovery" recovery />} />
          <Route path="/staff/login" element={<Navigate to="/login" replace />} />
          <Route path="/staff/forgot-password" element={<LoginPage key="staff-recovery" staff recovery />} />
          <Route path="/admin/login" element={<Navigate to="/login" replace />} />
          <Route path="/signup" element={<Navigate to="/login" replace />} />

          {/* Protected base redirect based on role */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <RoleRedirect />
              </ProtectedRoute>
            }
          />

          {/* Admin area */}
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute roles={['admin']}>
                <DashboardLayout role="admin" />
              </ProtectedRoute>
            }
          />

          {/* Teacher area */}
          <Route
            path="/teacher/*"
            element={
              <ProtectedRoute roles={['teacher']}>
                <DashboardLayout role="teacher" />
              </ProtectedRoute>
            }
          />

          {/* Student area */}
          <Route
            path="/student/*"
            element={
              <ProtectedRoute roles={['student']}>
                <DashboardLayout role="student" />
              </ProtectedRoute>
            }
          />

          {/* Judge area */}
          <Route path="/intern/*" element={
            <ProtectedRoute roles={['intern','student']}><InternPortalEntry/></ProtectedRoute>
          }/>
          <Route
            path="/judge/*"
            element={
              <ProtectedRoute roles={['judge']}>
                <DashboardLayout role="judge" />
              </ProtectedRoute>
            }
          />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
    </AppErrorBoundary>
  );
}
