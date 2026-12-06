import './App.css'
import FreelancerPayrollUpload from './pages/FreelancerPayrollUpload';
import Reports from './pages/Reports';
import DesignationPermissions from './pages/DesignationPermissions';
import WorkforceAlignment from './pages/WorkforceAlignment';
import SupervisorWorkspace from './pages/SupervisorWorkspace';
import SmeWorkspace from './pages/SmeWorkspace';
import OtpSearch from './pages/OtpSearch';
import SlotAttendanceOverview from './pages/SlotAttendanceOverview';

import FreelancerPayrollView from './pages/FreelancerPayrollView';
import AdminPayrollView from './pages/AdminPayrollView';

import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ProtectedRoute from '@/components/ProtectedRoute';
import Register from './pages/Register';
import LoginRedirect from './pages/LoginRedirect';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth(); // eslint-disable-line

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError?.type === 'user_not_registered') {
    return <UserNotRegisteredError />;
  }

  // Render the main app
  return (
    <Routes>
      {/* Public auth routes */}
      <Route path="/login" element={<LoginRedirect />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* All app routes are protected — redirect unauthenticated users to /login */}
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route path="/" element={
          <LayoutWrapper currentPageName={mainPageKey}>
            <MainPage />
          </LayoutWrapper>
        } />
        {Object.entries(Pages).map(([path, Page]) => (
          <Route
            key={path}
            path={`/${path}`}
            element={
              <LayoutWrapper currentPageName={path}>
                <Page />
              </LayoutWrapper>
            }
          />
        ))}
        <Route path="/FreelancerPayrollUpload" element={<LayoutWrapper currentPageName="FreelancerPayrollUpload"><FreelancerPayrollUpload /></LayoutWrapper>} />
        <Route path="/FreelancerPayrollView" element={<LayoutWrapper currentPageName="FreelancerPayrollView"><FreelancerPayrollView /></LayoutWrapper>} />
        <Route path="/AdminPayrollView" element={<LayoutWrapper currentPageName="AdminPayrollView"><AdminPayrollView /></LayoutWrapper>} />

        <Route path="/Reports" element={<LayoutWrapper currentPageName="Reports"><Reports /></LayoutWrapper>} />
        <Route path="/WorkforceAlignment" element={<LayoutWrapper currentPageName="WorkforceAlignment"><WorkforceAlignment /></LayoutWrapper>} />
        <Route path="/SupervisorWorkspace" element={<LayoutWrapper currentPageName="SupervisorWorkspace"><SupervisorWorkspace /></LayoutWrapper>} />
        <Route path="/SmeWorkspace" element={<LayoutWrapper currentPageName="SmeWorkspace"><SmeWorkspace /></LayoutWrapper>} />
        <Route path="/OtpSearch" element={<LayoutWrapper currentPageName="OtpSearch"><OtpSearch /></LayoutWrapper>} />
        <Route path="/SlotAttendanceOverview" element={<LayoutWrapper currentPageName="SlotAttendanceOverview"><SlotAttendanceOverview /></LayoutWrapper>} />
        <Route path="/DesignationPermissions" element={<LayoutWrapper currentPageName="DesignationPermissions"><DesignationPermissions /></LayoutWrapper>} />
      </Route>

      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        <SonnerToaster richColors position="top-right" />
        <VisualEditAgent />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App