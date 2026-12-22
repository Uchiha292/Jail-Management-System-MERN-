import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getGuidelines } from '../../api/guidelines';
import { getVisitHistory } from '../../api/visitationRequests';
import { Badge, DashboardHeader, Panel, PanelRow, PanelState, StatCard, StatGrid } from '../../components/Dashboard';
import { getAuth } from '../../lib/auth';
import { formatDay, greeting, relativeDay } from '../../lib/dates';
import { useDashboardData } from '../../lib/useDashboardData';

const STATUS_NOTE = {
  Pending: 'Waiting for staff to review your request.',
  Approved: 'Approved. Read the visitor guidelines before you go.',
};

// The visitor's start page: their next visit and its status first, then
// their recent requests and the rules for visiting.
const VisitorHomePage = () => {
  const { user } = getAuth();
  const email = user?.email;
  const firstName = user?.name?.split(' ')[0];

  // Each count is the total of a one-item page; the server does the counting.
  const loaders = useMemo(
    () => ({
      // Visits still to come that may go ahead (pending or approved), soonest first.
      upcoming: () => getVisitHistory(email, { when: 'upcoming', status: 'Pending,Approved', limit: 1 }),
      awaiting: () => getVisitHistory(email, { when: 'upcoming', status: 'Pending', limit: 1 }),
      // The latest requests, and how many there are in all.
      recent: () => getVisitHistory(email, { limit: 5 }),
      guidelines: () => getGuidelines({ limit: 4 }),
    }),
    [email]
  );
  const { loading, data, failed: failedSource } = useDashboardData(loaders);
  const failed = { visits: failedSource.upcoming || failedSource.awaiting || failedSource.recent, guidelines: failedSource.guidelines };

  const next = data.upcoming?.data[0];
  const upcomingCount = data.upcoming?.pagination.total ?? 0;
  const awaiting = data.awaiting?.pagination.total ?? 0;
  const recent = data.recent?.data ?? [];
  const requestCount = data.recent?.pagination.total ?? 0;
  const guidelines = data.guidelines?.data ?? [];

  return (
    <div className="dashboard">
      <DashboardHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle="Here is where your visits stand."
      >
        <Link to="/visitation-request" className="dash-button dash-button--primary">Request a visit</Link>
      </DashboardHeader>

      {!loading && !failed.visits && (
        next ? (
          <section className={`next-visit next-visit--${next.status}`} aria-label="Your next visit">
            <div>
              <p className="next-visit-label">Your next visit · {relativeDay(next.visitDate)}</p>
              <p className="next-visit-title">{next.prisonerId?.name ?? 'Unknown prisoner'}</p>
              <p className="next-visit-meta">{formatDay(next.visitDate)} · {STATUS_NOTE[next.status]}</p>
            </div>
            <Badge>{next.status}</Badge>
          </section>
        ) : (
          <section className="next-visit next-visit-empty" aria-label="Your next visit">
            <div>
              <p className="next-visit-label">Your next visit</p>
              <p className="next-visit-title">
                {requestCount ? 'You have no upcoming visits.' : 'You haven’t requested a visit yet.'}
              </p>
              <p className="next-visit-meta">Choose a prisoner and a date, and staff will review your request.</p>
            </div>
            <Link to="/visitation-request" className="dash-button dash-button--primary">Request a visit</Link>
          </section>
        )
      )}

      <StatGrid>
        <StatCard
          label="Upcoming visits"
          value={upcomingCount}
          detail={next ? `Next: ${relativeDay(next.visitDate)}` : 'None booked'}
          to="/visitation-history"
          loading={loading}
          failed={failed.visits}
        />
        <StatCard
          label="Awaiting review"
          value={awaiting}
          detail={awaiting ? 'Staff will approve or deny these' : 'Nothing waiting'}
          to="/visitation-history"
          tone={awaiting ? 'attention' : 'default'}
          loading={loading}
          failed={failed.visits}
        />
        <StatCard
          label="All requests"
          value={requestCount}
          detail="Past and upcoming"
          to="/visitation-history"
          loading={loading}
          failed={failed.visits}
        />
      </StatGrid>

      <div className="panel-grid">
        <Panel title="Your recent requests" linkTo="/visitation-history">
          <PanelState loading={loading} failed={failed.visits} empty={recent.length === 0 && 'Your requests will appear here.'}>
            <ul>
              {recent.map((v) => (
                <PanelRow
                  key={v._id}
                  to="/visitation-history"
                  title={v.prisonerId?.name ?? 'Unknown prisoner'}
                  meta={formatDay(v.visitDate)}
                  aside={<Badge>{v.status}</Badge>}
                />
              ))}
            </ul>
          </PanelState>
        </Panel>
        <Panel title="Before you visit" linkTo="/guidelines" linkLabel="All guidelines">
          <PanelState loading={loading} failed={failed.guidelines} empty={guidelines.length === 0 && 'No guidelines published yet.'}>
            <ul>
              {guidelines.map((g) => (
                <PanelRow key={g._id} to="/guidelines" title={g.title} meta={g.description} />
              ))}
            </ul>
          </PanelState>
        </Panel>
      </div>
    </div>
  );
};

export default VisitorHomePage;
