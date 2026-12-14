import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import ProtectedRoute from './components/ProtectedRoute';
import { Toaster } from 'react-hot-toast';
import { Loader2 } from 'lucide-react';

// Eager load only critical shell & login
import Login from './components/Login';
import Dashboard from './components/Dashboard';

// Lazy-loaded route chunks for fast mobile initial startup
const Overview = lazy(() => import('./components/Overview'));
const CreateUser = lazy(() => import('./components/CreateUser'));
const MonthlyAnalytics = lazy(() => import('./components/MonthlyAnalytics'));
const Courses = lazy(() => import('./components/Courses'));
const StaffSalary = lazy(() => import('./components/StaffSalary'));
const GlobalExport = lazy(() => import('./components/GlobalExport'));
const CertificateGenerator = lazy(() => import('./components/CertificateGenerator'));
const StudentStatus = lazy(() => import('./components/StudentStatus'));
const Fees = lazy(() => import('./components/Fees'));
const FeeStatus = lazy(() => import('./components/FeeStatus'));
const OverdueFees = lazy(() => import('./components/OverdueFees'));
const Expenses = lazy(() => import('./components/Expenses'));
const Students = lazy(() => import('./components/Students'));
const CourseEnrollment = lazy(() => import('./components/CourseEnrollment'));
const TimeslotAnalytics = lazy(() => import('./components/TimeslotAnalytics'));
const CoachingStudents = lazy(() => import('./components/CoachingStudents'));
const CoachingReenrollment = lazy(() => import('./components/CoachingReenrollment'));
const CoachingFees = lazy(() => import('./components/CoachingFees'));
const CoachingFeeStatus = lazy(() => import('./components/CoachingFeeStatus'));

// Lazy-loaded IIC Imports
const IICLayout = lazy(() => import('./components/iic/IICLayout'));
const ExecutiveDashboard = lazy(() => import('./components/iic/ExecutiveDashboard'));
const AdmissionForecasting = lazy(() => import('./components/iic/AdmissionForecasting'));
const StudentRisk = lazy(() => import('./components/iic/StudentRisk'));
const CourseAnalytics = lazy(() => import('./components/iic/CourseAnalytics'));
const AIAssistant = lazy(() => import('./components/iic/AIAssistant'));
const SocialMarketingAI = lazy(() => import('./components/iic/SocialMarketingAI'));

const PageLoader = () => (
  <div className="min-h-[45vh] flex flex-col items-center justify-center p-6">
    <div className="w-10 h-10 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-center text-blue-600 mb-2.5">
      <Loader2 className="animate-spin" size={20} />
    </div>
    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Loading view...</p>
  </div>
);

const LazyPage = ({ children }) => (
  <Suspense fallback={<PageLoader />}>{children}</Suspense>
);

function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <Toaster position="top-right" />
        <Router>
          <Routes>
            <Route path="/login" element={<Login />} />

            {/* Main Dashboard Layout */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              {/* Default View */}
              <Route index element={<LazyPage><Overview /></LazyPage>} />

              {/* Admin Only Routes */}
              <Route
                path="users"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><CreateUser /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="analytics"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><MonthlyAnalytics /></LazyPage>
                  </ProtectedRoute>
                }
              />
              {/* Backward compatibility for previous typo */}
              <Route path="analtyics" element={<Navigate to="/dashboard/analytics" replace />} />
              <Route
                path="courses"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><Courses /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="record"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><GlobalExport /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="certificate"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><CertificateGenerator /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="salary"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><StaffSalary /></LazyPage>
                  </ProtectedRoute>
                }
              />

              {/* Institution Intelligence Center (IIC) Routes */}
              <Route
                path="iic"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LazyPage><IICLayout /></LazyPage>
                  </ProtectedRoute>
                }
              >
                <Route index element={<LazyPage><ExecutiveDashboard /></LazyPage>} />
                <Route path="forecast" element={<LazyPage><AdmissionForecasting /></LazyPage>} />
                <Route path="risk" element={<LazyPage><StudentRisk /></LazyPage>} />
                <Route path="analytics" element={<LazyPage><CourseAnalytics /></LazyPage>} />
                <Route path="assistant" element={<LazyPage><AIAssistant /></LazyPage>} />
                <Route path="marketing" element={<LazyPage><SocialMarketingAI /></LazyPage>} />
              </Route>

              {/* Status Management */}
              <Route
                path="studentstatus"
                element={
                  <ProtectedRoute>
                    <LazyPage><StudentStatus /></LazyPage>
                  </ProtectedRoute>
                }
              />

              {/* Shared Routes (Admin & Cashier) */}
              <Route
                path="fees"
                element={
                  <ProtectedRoute>
                    <LazyPage><Fees /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="feestatus"
                element={
                  <ProtectedRoute>
                    <LazyPage><FeeStatus /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="overdue"
                element={
                  <ProtectedRoute>
                    <LazyPage><OverdueFees /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="expenses"
                element={
                  <ProtectedRoute>
                    <LazyPage><Expenses /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="students"
                element={
                  <ProtectedRoute>
                    <LazyPage><Students /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="courseenrollment"
                element={
                  <ProtectedRoute>
                    <LazyPage><CourseEnrollment /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="timeslot-analytics"
                element={
                  <ProtectedRoute>
                    <LazyPage><TimeslotAnalytics /></LazyPage>
                  </ProtectedRoute>
                }
              />

              {/* Coaching Center Routes */}
              <Route
                path="coaching-students"
                element={
                  <ProtectedRoute>
                    <LazyPage><CoachingStudents /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="coaching-reenrollment"
                element={
                  <ProtectedRoute>
                    <LazyPage><CoachingReenrollment /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="coaching-fees"
                element={
                  <ProtectedRoute>
                    <LazyPage><CoachingFees /></LazyPage>
                  </ProtectedRoute>
                }
              />
              <Route
                path="coaching-fee-status"
                element={
                  <ProtectedRoute>
                    <LazyPage><CoachingFeeStatus /></LazyPage>
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Top-Level Route Aliases / Backward Compatibility */}
            <Route path="/students" element={<Navigate to="/dashboard/students" replace />} />
            <Route path="/feestatus" element={<Navigate to="/dashboard/feestatus" replace />} />
            <Route path="/fee-status" element={<Navigate to="/dashboard/feestatus" replace />} />
            <Route path="/fees" element={<Navigate to="/dashboard/fees" replace />} />
            <Route path="/overdue" element={<Navigate to="/dashboard/overdue" replace />} />
            <Route path="/analytics" element={<Navigate to="/dashboard/analytics" replace />} />
            <Route path="/courses" element={<Navigate to="/dashboard/courses" replace />} />
            <Route path="/salary" element={<Navigate to="/dashboard/salary" replace />} />
            <Route path="/studentstatus" element={<Navigate to="/dashboard/studentstatus" replace />} />
            <Route path="/courseenrollment" element={<Navigate to="/dashboard/courseenrollment" replace />} />
            <Route path="/timeslot-analytics" element={<Navigate to="/dashboard/timeslot-analytics" replace />} />
            <Route path="/coaching-students" element={<Navigate to="/dashboard/coaching-students" replace />} />
            <Route path="/coaching-reenrollment" element={<Navigate to="/dashboard/coaching-reenrollment" replace />} />
            <Route path="/coaching-fees" element={<Navigate to="/dashboard/coaching-fees" replace />} />
            <Route path="/coaching-fee-status" element={<Navigate to="/dashboard/coaching-fee-status" replace />} />
            <Route path="/iic" element={<Navigate to="/dashboard/iic" replace />} />
            <Route path="/iic/*" element={<Navigate to="/dashboard/iic" replace />} />

            {/* Redirection Logic */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Router>
      </DataProvider>
    </AuthProvider>
  );
}

export default App;
