import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../config/supabase';
import { useAuth } from '../context/AuthContext';
import { useResume } from '../context/ResumeContext';
import { BarChart3, TrendingUp, Target, Award, Loader } from 'lucide-react';
import './Analytics.css';

// Score bands. The thresholds are the ones this page has always used
// (80 and up is strong, 60 to 79 is fair); the colours come from the shared
// --score-* tokens via .score-bar / data-band.
const scoreBand = (score) => (score >= 80 ? 'high' : score >= 60 ? 'mid' : 'low');
const clampPct = (n) => Math.max(0, Math.min(100, Number(n) || 0));
const AXIS_TICKS = [100, 75, 50, 25, 0];

const Analytics = () => {
  const { user } = useAuth();
  const { resumes } = useResume();
  const [scores, setScores] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchScores = useCallback(async () => {
    const { data, error } = await supabase
      .from('resume_scores')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (!error) setScores(data || []);
    setLoading(false);
  }, [user.id]);

  useEffect(() => { fetchScores(); }, [fetchScores]);

  // Compute analytics
  const totalScans = scores.length;
  const latestScores = scores.slice(-10);
  const avgScore = totalScans > 0
    ? Math.round(scores.reduce((s, sc) => s + sc.score, 0) / totalScans)
    : null;
  const bestScore = totalScans > 0 ? Math.max(...scores.map((s) => s.score)) : null;

  // Score trend (last 5 vs previous 5)
  const recent5 = scores.slice(-5);
  const prev5 = scores.slice(-10, -5);
  const recentAvg = recent5.length > 0 ? recent5.reduce((s, sc) => s + sc.score, 0) / recent5.length : 0;
  const prevAvg = prev5.length > 0 ? prev5.reduce((s, sc) => s + sc.score, 0) / prev5.length : 0;
  const trend = prev5.length > 0 ? Math.round(recentAvg - prevAvg) : null;

  // Missing keywords frequency
  const keywordFreq = {};
  scores.forEach((s) => {
    (s.missing_keywords || []).forEach((kw) => {
      keywordFreq[kw] = (keywordFreq[kw] || 0) + 1;
    });
  });
  const topMissing = Object.entries(keywordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Per-resume stats
  const resumeStats = {};
  scores.forEach((s) => {
    if (!resumeStats[s.resume_id]) {
      resumeStats[s.resume_id] = { scores: [], latest: s.score };
    }
    resumeStats[s.resume_id].scores.push(s.score);
    resumeStats[s.resume_id].latest = s.score;
  });

  const bestScan = totalScans > 0 ? scores.find((s) => s.score === bestScore) : null;
  const bestResume = bestScan ? resumes.find((r) => r.id === bestScan.resume_id) : null;

  if (loading) {
    return (
      <div className="app-page an">
        <header className="page-head">
          <div>
            <h1>Score history</h1>
            <p>How your resumes are improving over time.</p>
          </div>
        </header>
        <div className="an-loading" role="status">
          <Loader size={22} className="spin" aria-hidden="true" />
          <span>Loading your scores…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app-page an">
      <header className="page-head">
        <div>
          <h1>Score history</h1>
          <p>How your resumes are improving over time. Every score is out of 100.</p>
        </div>
      </header>

      {totalScans === 0 ? (
        <div className="empty-state an-empty">
          <span className="empty-state-icon">
            <BarChart3 size={22} aria-hidden="true" />
          </span>
          <h2 className="empty-state-title">No scores yet</h2>
          <p className="empty-state-description">
            Use the ATS Score widget in the Builder to start tracking your scores.
          </p>
        </div>
      ) : (
        <>
          {/* KPI cards */}
          <section className="an-kpis" aria-label="Summary">
            <div className="an-kpi">
              <span className="an-kpi-label"><Target size={14} aria-hidden="true" /> Average score</span>
              <span className="an-kpi-value">{avgScore}</span>
              <div className="score-bar" data-band={scoreBand(avgScore)} aria-hidden="true">
                <i style={{ width: `${clampPct(avgScore)}%` }} />
              </div>
            </div>
            <div className="an-kpi">
              <span className="an-kpi-label"><Award size={14} aria-hidden="true" /> Best score</span>
              <span className="an-kpi-value">{bestScore}</span>
              <span className="an-kpi-note">
                {bestResume ? (bestResume.title || 'Untitled resume') : 'Out of 100'}
              </span>
            </div>
            <div className="an-kpi">
              <span className="an-kpi-label"><BarChart3 size={14} aria-hidden="true" /> Checks run</span>
              <span className="an-kpi-value">{totalScans}</span>
              <span className="an-kpi-note">All time</span>
            </div>
            <div className="an-kpi">
              <span className="an-kpi-label"><TrendingUp size={14} aria-hidden="true" /> Trend</span>
              <span className={`an-kpi-value ${trend > 0 ? 'positive' : trend < 0 ? 'negative' : ''}`}>
                {trend !== null ? `${trend > 0 ? '+' : ''}${trend}` : '—'}
              </span>
              <span className="an-kpi-note">
                {trend !== null ? 'Last 5 checks against the 5 before' : 'Needs 6 or more checks'}
              </span>
            </div>
          </section>

          {/* Score history chart — always on a fixed 0–100 scale, so a 60
              never looks nearly full just because it is the best so far. */}
          <section className="card an-section">
            <div className="an-section-head">
              <h2>Recent checks</h2>
              <span className="an-section-desc">Scale 0 to 100</span>
            </div>

            <div className="an-chart">
              <div className="an-axis" aria-hidden="true">
                {AXIS_TICKS.map((t) => (
                  <span key={t} style={{ bottom: `${t}%` }}>{t}</span>
                ))}
              </div>

              <div className="an-plot">
                <div className="an-grid" aria-hidden="true">
                  {AXIS_TICKS.map((t) => (
                    <span key={t} style={{ bottom: `${t}%` }} />
                  ))}
                </div>

                <ol className="an-bars">
                  {latestScores.map((s) => {
                    const date = new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                    return (
                      <li key={s.id} className="an-col">
                        <div className="an-track">
                          <div
                            className="an-bar"
                            data-band={scoreBand(s.score)}
                            style={{ height: `${clampPct(s.score)}%` }}
                          >
                            <span className="an-bar-val">{s.score}</span>
                          </div>
                        </div>
                        <span className="an-bar-date">
                          <span className="sr-only">Score {s.score} out of 100 on </span>
                          {date}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            {scores.length > 10 && (
              <p className="an-note">Showing the last 10 checks</p>
            )}
          </section>

          {/* Two columns: missing keywords + per resume */}
          <div className="an-grid-2">
            {topMissing.length > 0 && (
              <section className="card an-section">
                <h2>Most missed keywords</h2>
                <p className="an-section-desc">Keywords that appeared most often across your ATS scans.</p>
                <ul className="an-kw-list">
                  {topMissing.map(([kw, count]) => (
                    <li key={kw} className="an-kw">
                      <span className="an-kw-name">{kw}</span>
                      <div className="an-kw-track" aria-hidden="true">
                        <i style={{ width: `${(count / topMissing[0][1]) * 100}%` }} />
                      </div>
                      <span className="an-kw-count">{count}x</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {Object.keys(resumeStats).length > 0 && (
              <section className="card an-section">
                <h2>By resume</h2>
                <p className="an-section-desc">Average score per resume version, out of 100.</p>
                <ul className="an-rs-list">
                  {Object.entries(resumeStats).map(([resumeId, stats]) => {
                    const resume = resumes.find((r) => r.id === resumeId);
                    const name = resume
                      ? (resume.title || `${resume.personal_info?.first_name || 'Untitled'}'s Resume`)
                      : 'Deleted Resume';
                    const avg = Math.round(stats.scores.reduce((a, b) => a + b, 0) / stats.scores.length);
                    return (
                      <li key={resumeId} className="an-rs">
                        <div className="an-rs-info">
                          <span className="an-rs-name">{name}</span>
                          <span className="an-rs-scans">{stats.scores.length} scan{stats.scores.length !== 1 ? 's' : ''}</span>
                        </div>
                        <div
                          className="score-bar an-rs-bar"
                          data-band={scoreBand(avg)}
                          role="img"
                          aria-label={`Average ${avg} out of 100`}
                        >
                          <i style={{ width: `${clampPct(avg)}%` }} />
                        </div>
                        <span className="an-rs-avg">{avg}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default Analytics;
