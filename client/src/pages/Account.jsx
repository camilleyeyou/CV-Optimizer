import { useState } from 'react';
import Seo from '../components/common/Seo';
import { Link, useNavigate } from 'react-router-dom';
import {
  Download, Trash2, ShieldAlert, Sparkles, Settings, ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { exportMyData, deleteMyAccount, openBillingPortal } from '../services/api';
import usePlan from '../hooks/usePlan';
import './Account.css';

const PLAN_NAMES = { free: 'Free', pro: 'Pro', premium: 'Premium' };

const Account = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [billingBusy, setBillingBusy] = useState(false);
  const { plan, credits, maxCredits, loading: planLoading } = usePlan();

  // Strictly paid plans only: usePlan's isPro also treats a failed lookup as
  // entitled, but a billing portal only exists for a real subscription.
  const isPaid = plan === 'pro' || plan === 'premium';
  const planKnown = !planLoading && plan !== 'unknown';
  const unlimited = isPaid || credits === -1;
  const creditPct = !unlimited && maxCredits
    ? Math.max(0, Math.min(100, (credits / maxCredits) * 100))
    : 0;

  // Mirrors the Dashboard's handler: the portal URL comes from the server and
  // the page leaves for Stripe; only a failure brings the button back.
  const handleManageBilling = async () => {
    setBillingBusy(true);
    try {
      const { url } = await openBillingPortal();
      if (url) window.location.href = url;
      else throw new Error('No portal URL');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not open billing portal.');
      setBillingBusy(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await exportMyData();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cv-optimizer-data.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Your data has been downloaded.');
    } catch {
      toast.error('Could not export your data. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (confirmText !== 'DELETE') return;
    setDeleting(true);
    try {
      await deleteMyAccount();
      toast.success('Your account and data have been deleted.');
      await signOut();
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not delete your account. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <div className="app-page acct">
      <Seo
        title="Account & Data — CV Optimizer"
        description="Manage your CV Optimizer account, billing, and data."
        noindex
      />

      <header className="page-head">
        <div>
          <h1>Plan and account</h1>
          <p>
            Signed in as <span className="acct-email">{user?.email}</span>
          </p>
        </div>
      </header>

      <div className="acct-stack">
        {/* ---------------------------------------------------- plan --- */}
        <section className="card acct-section acct-plan" aria-labelledby="acct-plan-title" aria-busy={planLoading || undefined}>
          <div className="acct-section-head">
            <span className="acct-icon" data-paid={isPaid || undefined}>
              <Sparkles size={16} aria-hidden="true" />
            </span>
            <div>
              <h2 id="acct-plan-title">Your plan</h2>
              <p className="acct-section-desc">What you are on now and how many AI credits are left.</p>
            </div>
          </div>

          {planLoading ? (
            <div className="acct-plan-body" aria-hidden="true">
              <div className="skeleton" style={{ height: 22, width: '40%' }} />
              <div className="skeleton" style={{ height: 12, width: '70%', marginTop: 12 }} />
            </div>
          ) : !planKnown ? (
            <div className="acct-plan-body">
              <p className="acct-muted">
                We could not load your plan just now. Refresh the page to try again.
              </p>
            </div>
          ) : (
            <div className="acct-plan-body">
              <dl className="acct-plan-facts">
                <div>
                  <dt>Current plan</dt>
                  <dd className="acct-plan-name">
                    {PLAN_NAMES[plan] || plan}
                    {isPaid && <span className="badge badge-success badge-pill">Active</span>}
                  </dd>
                </div>
                <div>
                  <dt>AI credits</dt>
                  <dd className="acct-plan-credits">
                    {unlimited ? 'Unlimited' : `${credits} of ${maxCredits} left this month`}
                  </dd>
                </div>
              </dl>

              {!unlimited && maxCredits > 0 && (
                <div
                  className="acct-meter"
                  role="progressbar"
                  aria-label="AI credits left this month"
                  aria-valuemin={0}
                  aria-valuemax={maxCredits}
                  aria-valuenow={credits}
                >
                  <i style={{ width: `${creditPct}%` }} />
                </div>
              )}

              <div className="acct-actions">
                {isPaid ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleManageBilling}
                    data-loading={billingBusy || undefined}
                    disabled={billingBusy}
                  >
                    <Settings size={15} aria-hidden="true" /> Manage billing
                  </button>
                ) : (
                  <>
                    {/* /pricing, not straight into Checkout: it lists only the
                        periods that have a real price behind them. */}
                    <Link to="/pricing" className="btn btn-primary">
                      Upgrade <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <span className="acct-muted">Pro removes the credit cap and unlocks every template.</span>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ----------------------------------------------- your data --- */}
        <section className="card acct-section" aria-labelledby="acct-data-title">
          <div className="acct-section-head">
            <span className="acct-icon">
              <Download size={16} aria-hidden="true" />
            </span>
            <div>
              <h2 id="acct-data-title">Your data</h2>
              <p className="acct-section-desc">Take a copy with you, or remove it for good.</p>
            </div>
          </div>

          <div className="acct-block">
            <h3>Export your data</h3>
            <p>
              Download a copy of everything we hold about you — your profile, resumes,
              job applications, and ATS scores — as a JSON file.
            </p>
            <button className="btn btn-secondary" onClick={handleExport} data-loading={exporting || undefined} disabled={exporting}>
              {exporting ? <>Preparing…</> : <><Download size={16} /> Download my data</>}
            </button>
          </div>

          <div className="acct-block acct-danger">
            <h3><ShieldAlert size={18} /> Delete account</h3>
            <p>
              Permanently delete your account and all associated data — resumes, applications,
              scores, and share links. Any active subscription will be cancelled. <strong>This
              cannot be undone.</strong>
            </p>
            <label className="form-label" htmlFor="confirm-delete">
              Type <strong>DELETE</strong> to confirm
            </label>
            <input
              id="confirm-delete"
              className="form-input account-confirm-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
            />
            <button
              className="btn btn-danger-solid"
              onClick={handleDelete}
              data-loading={deleting || undefined}
              disabled={confirmText !== 'DELETE' || deleting}
            >
              {deleting ? <>Deleting…</> : <><Trash2 size={16} /> Delete my account</>}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Account;
