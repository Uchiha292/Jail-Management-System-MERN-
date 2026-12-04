// Building blocks shared by the three home pages.
import { Link } from 'react-router-dom';
import '../styles/Dashboard.css';

// Page title with a short line under it, and optional buttons on the right.
export const DashboardHeader = ({ title, subtitle, children }) => (
  <header className="dash-header">
    <div>
      <h1 className="dash-title">{title}</h1>
      {subtitle && <p className="dash-subtitle">{subtitle}</p>}
    </div>
    {children && <div className="dash-header-actions">{children}</div>}
  </header>
);

// One figure with a label. The whole card links to the page behind the number.
// tone: 'default' | 'attention' (needs action) | 'danger' | 'good'.
// While loading, value is a placeholder; if its data failed, `failed` says so.
export const StatCard = ({ label, value, detail, to, tone = 'default', loading, failed }) => {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">
        {loading ? <span className="skeleton skeleton-value" /> : failed ? '–' : value}
      </span>
      <span className="stat-detail">
        {loading ? <span className="skeleton skeleton-line" /> : failed ? "Couldn't load" : detail}
      </span>
    </>
  );
  const className = `stat-card stat-card--${loading || failed ? 'default' : tone}`;
  return to ? (
    <Link to={to} className={className}>{body}</Link>
  ) : (
    <div className={className}>{body}</div>
  );
};

export const StatGrid = ({ children }) => <div className="stat-grid">{children}</div>;

// A titled box holding a short list, with a link to the full page.
export const Panel = ({ title, linkTo, linkLabel = 'View all', children }) => (
  <section className="panel">
    <header className="panel-header">
      <h2 className="panel-title">{title}</h2>
      {linkTo && <Link to={linkTo} className="panel-link">{linkLabel} →</Link>}
    </header>
    <div className="panel-body">{children}</div>
  </section>
);

// What a panel shows instead of its list: loading, failed, or nothing to show.
export const PanelState = ({ loading, failed, empty, children }) => {
  if (loading) {
    return (
      <div className="panel-skeleton" aria-label="Loading">
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-line" />
      </div>
    );
  }
  if (failed) return <p className="panel-message panel-message--error">Couldn&apos;t load this. Refresh to try again.</p>;
  if (empty) return <p className="panel-message">{empty}</p>;
  return children;
};

// A row in a panel list: main text, a smaller line under it, something on the right.
export const PanelRow = ({ title, meta, aside, to }) => {
  const content = (
    <>
      <div className="panel-row-text">
        <span className="panel-row-title">{title}</span>
        {meta && <span className="panel-row-meta">{meta}</span>}
      </div>
      {aside && <div className="panel-row-aside">{aside}</div>}
    </>
  );
  return (
    <li>
      {to ? <Link to={to} className="panel-row panel-row--link">{content}</Link> : <div className="panel-row">{content}</div>}
    </li>
  );
};

// Status words used across the app, coloured by what they mean.
const BADGE_TONE = {
  Pending: 'attention',
  Approved: 'good',
  Denied: 'danger',
  Rejected: 'danger',
  High: 'danger',
  Medium: 'attention',
  Low: 'neutral',
  Full: 'danger',
};

export const Badge = ({ children, tone }) => (
  <span className={`badge badge--${tone ?? BADGE_TONE[children] ?? 'neutral'}`}>{children}</span>
);
