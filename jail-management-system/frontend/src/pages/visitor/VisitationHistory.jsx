import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getVisitHistory } from '../../api/visitationRequests';
import Alert from '../../components/Alert';
import { Badge, LoadingRows, PageHeader } from '../../components/ui';
import { getAuth } from '../../lib/auth';
import { daysFromToday, formatDay, relativeDay } from '../../lib/dates';

const STATUS_NOTE = {
  Pending: 'Waiting for staff to review',
  Approved: 'Approved',
  Denied: 'Not approved',
  Cancelled: 'Cancelled: the prisoner is transferred to another facility',
};

const VisitTable = ({ visits, upcoming }) => (
  <div className="ui-table-wrap">
    <table className="ui-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Prisoner</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {visits.map((v) => (
          <tr key={v._id}>
            <td data-label="Date">
              <strong>{formatDay(v.visitDate)}</strong>
              {upcoming && <div className="ui-cell-muted">{relativeDay(v.visitDate)}</div>}
            </td>
            <td data-label="Prisoner">{v.prisonerId?.name ?? 'Unknown prisoner'}</td>
            <td data-label="Status">
              <Badge>{v.status}</Badge>
              {upcoming && <div className="ui-cell-muted">{STATUS_NOTE[v.status]}</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

// The visitor's own requests: upcoming ones (soonest first), then past ones.
const VisitationHistory = () => {
  const visitorEmail = getAuth().user?.email;
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getVisitHistory(visitorEmail)
      .then(setVisits)
      .catch((err) => setError(err.response?.data?.message || "Couldn't load your visits. Refresh to try again."))
      .finally(() => setLoading(false));
  }, [visitorEmail]);

  const upcoming = visits
    .filter((v) => daysFromToday(v.visitDate) >= 0)
    .sort((a, b) => new Date(a.visitDate) - new Date(b.visitDate));
  const past = visits
    .filter((v) => daysFromToday(v.visitDate) < 0)
    .sort((a, b) => new Date(b.visitDate) - new Date(a.visitDate));

  return (
    <div className="ui-page">
      <PageHeader title="My visits" subtitle="Every visit you have requested and its status.">
        <Link to="/visitation-request" className="ui-button ui-button--primary">Request a visit</Link>
      </PageHeader>

      {loading ? (
        <div className="ui-card"><LoadingRows /></div>
      ) : error ? (
        <Alert tone="error">{error}</Alert>
      ) : visits.length === 0 ? (
        <div className="ui-card ui-done">
          <h2 className="ui-card-title">No visits yet</h2>
          <p className="ui-page-subtitle">Request a visit and it will show up here with its status.</p>
          <div className="ui-actions" style={{ justifyContent: 'center' }}>
            <Link to="/visitation-request" className="ui-button ui-button--primary">Request a visit</Link>
          </div>
        </div>
      ) : (
        <>
          <section className="ui-card">
            <h2 className="ui-card-title">Upcoming</h2>
            {upcoming.length ? <VisitTable visits={upcoming} upcoming /> : <p className="ui-empty">No upcoming visits.</p>}
          </section>
          {past.length > 0 && (
            <section className="ui-card">
              <h2 className="ui-card-title">Past</h2>
              <VisitTable visits={past} />
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default VisitationHistory;
