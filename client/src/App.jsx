import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ResumeProvider } from './context/ResumeContext';
import Header from './components/common/Header';
import Footer from './components/common/Footer';
import AppSidebar, { usesAppShell } from './components/common/AppSidebar';
import ErrorBoundary from './components/common/ErrorBoundary';
import PrivateRoute from './components/common/PrivateRoute';
import PublicRoute from './components/common/PublicRoute';
import { SeoDefaults } from './components/common/Seo';
import Skeleton, { SkeletonCard } from './components/common/Skeleton';
// LandingPage is the entry point — keep it eager. Everything else is
// code-split so the initial bundle stays small.
import LandingPage from './pages/LandingPage';
import './styles.css';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Builder = lazy(() => import('./pages/Builder'));
const Templates = lazy(() => import('./pages/Templates'));
const Pricing = lazy(() => import('./pages/Pricing'));
const TemplateDetail = lazy(() => import('./pages/TemplateDetail'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const ATSChecker = lazy(() => import('./pages/ATSChecker'));
const FreeAtsChecker = lazy(() => import('./pages/FreeAtsChecker'));
const AICreator = lazy(() => import('./pages/AICreator'));
const CoverLetter = lazy(() => import('./pages/CoverLetter'));
const Tracker = lazy(() => import('./pages/Tracker'));
const InterviewPrep = lazy(() => import('./pages/InterviewPrep'));
const EmailGenerator = lazy(() => import('./pages/EmailGenerator'));
const Analytics = lazy(() => import('./pages/Analytics'));
const SharedResume = lazy(() => import('./pages/SharedResume'));
const Account = lazy(() => import('./pages/Account'));
const Privacy = lazy(() => import('./pages/legal/Privacy'));
const Terms = lazy(() => import('./pages/legal/Terms'));
const Refund = lazy(() => import('./pages/legal/Refund'));
const NotFound = lazy(() => import('./pages/NotFound'));
// Internal design-system reference. Lazy, unlinked from any nav, and noindex —
// it costs nothing on the main bundle but stays reachable on deploy previews.
const UiShowcase = lazy(() => import('./pages/dev/UiShowcase'));

/**
 * Fallback for a code-split route.
 *
 * Holds the viewport height on purpose. A short fallback parks the footer
 * mid-screen and the real page then shoves it thousands of pixels down, which
 * is a large layout shift on every lazy route — the same defect the auth
 * loading state had. Reserving the height keeps the footer below the fold, so
 * the swap costs nothing.
 */
const PageFallback = () => (
  <div
    style={{
      flex: 1,
      minHeight: 'calc(100vh - var(--header-height))',
      maxWidth: 960,
      width: '100%',
      margin: '0 auto',
      padding: '2rem 1rem',
    }}
  >
    <Skeleton width="40%" height="2rem" />
    <div style={{ height: '1rem' }} />
    <SkeletonCard />
  </div>
);

/** Main column, with the sidebar beside it on signed-in pages. */
const AppBody = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const shell = usesAppShell(pathname, isAuthenticated);
  return (
    <div className={`app-body ${shell ? 'has-sidebar' : ''}`}>
      {shell && <AppSidebar compact={pathname.startsWith('/builder')} />}
      {children}
    </div>
  );
};

function App() {
  return (
    <>
      <SeoDefaults />
      <Router>
        <AuthProvider>
          <ResumeProvider>
            <ErrorBoundary>
              <div className="app">
                {/* First tab stop on every page — lets keyboard users skip the
                    nav instead of tabbing through it on each navigation. */}
                <a href="#main" className="skip-link">Skip to content</a>
                <Header />
                <AppBody>
                <main className="main-content" id="main" tabIndex={-1}>
                  <Suspense fallback={<PageFallback />}>
                  <Routes>
                    {/* Public */}
                    <Route path="/" element={<PublicRoute><LandingPage /></PublicRoute>} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    {/* Not wrapped in PublicRoute: following the emailed link
                        establishes a recovery session, and PublicRoute would
                        bounce the user to the dashboard before they can set a
                        password. */}
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/share/:token" element={<SharedResume />} />
                    {/* Deliberately not behind PublicRoute: the free checker is
                        a marketing page, but a signed-in user pasting a friend's
                        resume is a fine use of it. */}
                    <Route path="/free-ats-resume-checker" element={<FreeAtsChecker />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="/refund" element={<Refund />} />
                    {/* Public and indexable: the template gallery is a top-of-funnel
                        SEO surface, not an app screen. */}
                    <Route path="/templates" element={<Templates />} />
                    <Route path="/pricing" element={<Pricing />} />
                    <Route path="/templates/:slug" element={<TemplateDetail />} />

                    {/* Protected */}
                    <Route path="/dashboard" element={<PrivateRoute title="Dashboard"><Dashboard /></PrivateRoute>} />
                    <Route path="/builder" element={<PrivateRoute title="Resume builder"><Builder /></PrivateRoute>} />
                    <Route path="/builder/:id" element={<PrivateRoute title="Resume builder"><Builder /></PrivateRoute>} />
                    <Route path="/ats-checker" element={<PrivateRoute title="ATS checker"><ATSChecker /></PrivateRoute>} />
                    <Route path="/ai-creator" element={<PrivateRoute title="AI resume creator"><AICreator /></PrivateRoute>} />
                    <Route path="/cover-letter" element={<PrivateRoute title="Cover letter"><CoverLetter /></PrivateRoute>} />
                    <Route path="/tracker" element={<PrivateRoute title="Job tracker"><Tracker /></PrivateRoute>} />
                    <Route path="/interview-prep" element={<PrivateRoute title="Interview prep"><InterviewPrep /></PrivateRoute>} />
                    <Route path="/emails" element={<PrivateRoute title="Follow-up emails"><EmailGenerator /></PrivateRoute>} />
                    <Route path="/analytics" element={<PrivateRoute title="Score history"><Analytics /></PrivateRoute>} />
                    <Route path="/account" element={<PrivateRoute><Account /></PrivateRoute>} />

                    {/* Internal — design system reference, not in any nav */}
                    <Route path="/dev/ui" element={<UiShowcase />} />

                    {/* Fallback — friendly 404 (noindex) instead of a silent redirect */}
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                  </Suspense>
                </main>
                </AppBody>
                <Footer />
              </div>
              <Toaster
                position="bottom-right"
                gutter={10}
                toastOptions={{
                  duration: 3500,
                  // Pulled from the token layer so toasts stay in step with the
                  // rest of the system rather than drifting on their own.
                  style: {
                    background: 'var(--surface-overlay)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: 'var(--shadow-overlay)',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 'var(--weight-medium)',
                    letterSpacing: 'var(--tracking-tight)',
                    padding: 'var(--space-3) var(--space-4)',
                    maxWidth: '400px',
                  },
                  success: { iconTheme: { primary: 'var(--success-fg)', secondary: 'var(--surface-overlay)' } },
                  error: { iconTheme: { primary: 'var(--error-fg)', secondary: 'var(--surface-overlay)' } },
                }}
              />
            </ErrorBoundary>
          </ResumeProvider>
        </AuthProvider>
      </Router>
    </>
  );
}

export default App;
