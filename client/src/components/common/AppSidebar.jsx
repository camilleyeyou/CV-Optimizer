import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, PenTool, Layout, FileSearch, Mail, Send, Sparkles,
  MessageSquare, Briefcase, BarChart3, Settings, Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useCredits from '../../hooks/useCredits';
import './AppSidebar.css';

/**
 * Signed-in navigation on wide screens. Every tool is one click away and
 * grouped by what you are doing: making a resume, improving it with AI, or
 * tracking the search. Below 1100px the header's menu and drawer take over.
 */
export const NAV_GROUPS = [
  {
    label: 'Workspace',
    links: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/builder', label: 'New resume', icon: PenTool, exact: true },
      { to: '/templates', label: 'Templates', icon: Layout },
    ],
  },
  {
    label: 'AI tools',
    links: [
      { to: '/ats-checker', label: 'ATS checker', icon: FileSearch },
      { to: '/cover-letter', label: 'Cover letters', icon: Mail },
      { to: '/emails', label: 'Emails', icon: Send },
      { to: '/ai-creator', label: 'AI creator', icon: Sparkles },
      { to: '/interview-prep', label: 'Interview prep', icon: MessageSquare },
    ],
  },
  {
    label: 'Progress',
    links: [
      { to: '/tracker', label: 'Job tracker', icon: Briefcase },
      { to: '/analytics', label: 'Score history', icon: BarChart3 },
    ],
  },
  {
    label: 'Account',
    links: [{ to: '/account', label: 'Plan and account', icon: Settings }],
  },
];

/** Whether a signed-in page uses the sidebar shell. Auth screens and the public
 * shared-resume view keep the plain header. */
export const usesAppShell = (pathname, isAuthenticated) =>
  isAuthenticated &&
  !['/login', '/register', '/forgot-password', '/reset-password'].includes(pathname) &&
  !pathname.startsWith('/share/');

const planName = (p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Free');

const AppSidebar = ({ compact = false }) => {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const credits = useCredits(isAuthenticated, pathname);

  const unlimited = credits?.credits === -1;
  const pct = credits && !unlimited && credits.max_credits
    ? Math.max(0, Math.min(100, (credits.credits / credits.max_credits) * 100))
    : 0;

  return (
    <aside className={`app-sidebar ${compact ? 'is-compact' : ''}`} aria-label="App navigation">
      <nav className="app-sidebar-nav">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="app-sidebar-group">
            <p className="app-sidebar-heading">{group.label}</p>
            {group.links.map(({ to, label, icon: Icon, exact }) => (
              <NavLink
                key={to}
                to={to}
                end={exact}
                className={({ isActive }) => `app-sidebar-link ${isActive ? 'is-active' : ''}`}
                title={compact ? label : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span className="app-sidebar-label">{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {credits && (
        <div className="app-sidebar-credits">
          <div className="app-sidebar-credits-row">
            <span className="app-sidebar-plan">{planName(credits.plan)} plan</span>
            <Zap size={14} aria-hidden="true" />
          </div>
          {unlimited ? (
            <span className="app-sidebar-credits-text">Unlimited AI credits</span>
          ) : (
            <>
              <span className="app-sidebar-credits-text">
                {credits.credits} of {credits.max_credits} AI credits left
              </span>
              <div
                className="app-sidebar-bar"
                role="progressbar"
                aria-label="AI credits left"
                aria-valuemin={0}
                aria-valuemax={credits.max_credits}
                aria-valuenow={credits.credits}
              >
                <i style={{ width: `${pct}%` }} />
              </div>
              {credits.plan === 'free' && (
                <Link to="/pricing" className="btn btn-primary btn-sm btn-liquid app-sidebar-upgrade">
                  <span className="liquid-fill" aria-hidden="true" />
                  Upgrade
                </Link>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
};

export default AppSidebar;
