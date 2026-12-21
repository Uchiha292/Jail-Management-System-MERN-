import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getGuidelines } from '../../api/guidelines';
import { getVisitHistory } from '../../api/visitationRequests';
import { Badge, DashboardHeader, Panel, PanelRow, PanelState, StatCard, StatGrid } from '../../components/Dashboard';
import { getAuth } from '../../lib/auth';
import { daysFromToday, formatDay, greeting, relativeDay } from '../../lib/dates';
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

  const loaders = useMemo(
    () => ({ visits: () => getVisitHistory(email), guidelines: getGuidelines }),
    [email]
  );
  const { loading, data, failed } = useDashboardData(loaders);

  const visits = data.visits ?? [];
  // Visits still to come that may go ahead (pending or approved), soonest first.
  const upcoming = visits
    .filter((v) => daysFromToday(v.visitDate) >= 0 && (v.status === 'Pending' || v.status === 'Approved'))
    .sort((a, b) => new Date(a.visitDate) - new Date(b.visitDate));
  const next = upcoming[0];
  const awaiting = upcoming.filter((v) => v.status === 'Pending').length;
  const recent = [...visits].sort((a, b) => new Date(b.requestDate ?? b.visitDate) - new Date(a.requestDate ?? a.visitDate));
  const guidelines = data.guidelines ?? [];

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
                {visits.length ? 'You have no upcoming visits.' : 'You haven’t requested a visit yet.'}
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
          value={upcoming.length}
          detail={upcoming.length ? `Next: ${relativeDay(upcoming[0].visitDate)}` : 'None booked'}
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
          value={visits.length}
          detail="Past and upcoming"
          to="/visitation-history"
          loading={loading}
          failed={failed.visits}
        />
      </StatGrid>

      <div className="panel-grid">
        <Panel title="Your recent requests" linkTo="/visitation-history">
          <PanelState loading={loading} failed={failed.visits} empty={visits.length === 0 && 'Your requests will appear here.'}>
            <ul>
              {recent.slice(0, 5).map((v) => (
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
              {guidelines.slice(0, 4).map((g) => (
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
