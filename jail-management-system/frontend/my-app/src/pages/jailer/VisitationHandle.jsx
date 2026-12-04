import { useEffect, useState } from 'react';
import { approveVisit, denyVisit, getVisitReviewQueue } from '../../api/visitationRequests';
import Alert from '../../components/Alert';
import { Badge, LoadingRows, PageHeader } from '../../components/ui';
import { daysFromToday, formatDay, relativeDay } from '../../lib/dates';

const TABS = ['Pending', 'Approved', 'Denied', 'All'];

const VisitationHandle = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState('Pending');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    getVisitReviewQueue()
      .then(setRequests)
      .catch(() => setLoadError("Couldn't load visit requests. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const setStatus = (id, status) =>
    setRequests((current) => current.map((r) => (r._id === id ? { ...r, status } : r)));

  // Only a Pending request can be decided. If someone else decided it first
  // (or its date has passed), the server answers 409 with the request as it
  // now stands: show that status, and the server's reason above the table.
  const decide = async (request, send, status) => {
    setError('');
    setBusy(request._id);
    try {
      await send(request._id);
      setStatus(request._id, status);
    } catch (err) {
      const current = err.response?.status === 409 && err.response.data?.request;
      if (current) setStatus(request._id, current.status);
      setError(err.response?.data?.message || `Couldn't ${status === 'Approved' ? 'approve' : 'deny'} the request.`);
    } finally {
      setBusy(null);
    }
  };

  const count = (status) => (status === 'All' ? requests.length : requests.filter((r) => r.status === status).length);
  // Pending: soonest visit first, since those need deciding first. Others: newest visit first.
  const shown = requests
    .filter((r) => tab === 'All' || r.status === tab)
    .sort((a, b) => (tab === 'Pending' ? 1 : -1) * (new Date(a.visitDate) - new Date(b.visitDate)));

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader title="Visit requests" subtitle="Approve or deny visitors' requests. A request whose date has passed can only be denied." />

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <div className="ui-toolbar">
          <div className="ui-tabs" role="group" aria-label="Filter by status">
            {TABS.map((status) => (
              <button key={status} type="button" className="ui-tab" aria-pressed={tab === status} onClick={() => setTab(status)}>
                {status}
                <span className="ui-tab-count">{count(status)}</span>
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : shown.length === 0 ? (
          <p className="ui-empty">{tab === 'Pending' ? 'No requests waiting. All caught up.' : 'Nothing here.'}</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Visit date</th>
                  <th>Visitor</th>
                  <th>Prisoner</th>
                  <th>Status</th>
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const passed = daysFromToday(r.visitDate) < 0;
                  const pending = r.status === 'Pending';
                  return (
                    <tr key={r._id}>
                      <td>
                        <strong>{formatDay(r.visitDate)}</strong>
                        {pending && (
                          <div className={passed ? 'ui-text-danger' : 'ui-cell-muted'}>{passed ? 'Date passed' : relativeDay(r.visitDate)}</div>
                        )}
                      </td>
                      <td>
                        {r.visitorId?.name ?? 'Unknown visitor'}
                        {r.visitorId?.contact && <div className="ui-cell-muted">{r.visitorId.contact}</div>}
                      </td>
                      <td>{r.prisonerId?.name ?? 'Unknown prisoner'}</td>
                      <td><Badge>{r.status}</Badge></td>
                      <td>
                        {pending && (
                          <div className="ui-cell-actions">
                            {!passed && (
                              <button type="button" className="ui-button ui-button--small ui-button--primary" disabled={busy === r._id} onClick={() => decide(r, approveVisit, 'Approved')}>
                                Approve
                              </button>
                            )}
                            <button type="button" className="ui-button ui-button--small ui-button--danger" disabled={busy === r._id} onClick={() => decide(r, denyVisit, 'Denied')}>
                              Deny
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default VisitationHandle;
