import { useEffect, useRef, useState } from 'react';
import { approveVisit, denyVisit, getVisitReviewQueue } from '../../api/visitationRequests';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { Badge, DownloadAllCsv, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { dayKey, daysFromToday, formatDay, relativeDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

const TABS = ['Pending', 'Approved', 'Denied', 'Cancelled', 'All'];

// Keys typed into a field are text, not shortcuts.
const isTyping = (target) => target.closest?.('input, textarea, select, [contenteditable="true"]');

const VisitationHandle = () => {
  const [error, setError] = useState('');
  const [tab, setTab] = useState('Pending');
  const filter = tab === 'All' ? {} : { status: tab };
  // One page of the tab's requests. Pending comes soonest visit first (those
  // need deciding first), the others latest visit first; the server sorts.
  // counts gives every status's total, for the tabs.
  const list = usePagedList(getVisitReviewQueue, filter, { limit: 25 });
  const { items: requests, setItems: setRequests, reload } = list;
  const counts = list.extra.counts ?? {};
  const loading = list.loading && requests.length === 0;
  const [busy, setBusy] = useState(null);
  // The row the keyboard shortcuts act on, as an index into `shown`.
  const [selected, setSelected] = useState(0);
  const selectedRow = useRef(null);
  const toast = useToast();

  // Fetches the page and the counts again a moment after the last decision,
  // so deciding several in a row isn't interrupted by rows moving.
  const refreshTimer = useRef(null);
  const refreshSoon = () => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(reload, 1500);
  };
  useEffect(() => () => clearTimeout(refreshTimer.current), []);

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
      refreshSoon();
      toast.show(`${status} ${request.visitorId?.name ?? 'the visitor'}'s visit on ${formatDay(request.visitDate)}.`);
    } catch (err) {
      const current = err.response?.status === 409 && err.response.data?.request;
      if (current) {
        setStatus(request._id, current.status);
        refreshSoon();
      }
      setError(err.response?.data?.message || `Couldn't ${status === 'Approved' ? 'approve' : 'deny'} the request.`);
    } finally {
      setBusy(null);
    }
  };

  const count = (status) =>
    status === 'All' ? Object.values(counts).reduce((sum, n) => sum + n, 0) : counts[status] ?? 0;
  // A decided request leaves its tab at once; the page and the counts are
  // fetched again once deciding pauses, so the next requests move up.
  const shown = requests.filter((r) => tab === 'All' || r.status === tab);
  // A decided request leaves the Pending tab; the selection moves onto the next one.
  const current = Math.min(selected, shown.length - 1);
  const currentRequest = shown[current];

  const canApprove = (r) => r?.status === 'Pending' && daysFromToday(r.visitDate) >= 0;
  const canDeny = (r) => r?.status === 'Pending';

  const switchTab = (status) => {
    setTab(status);
    setSelected(0);
  };

  // J/K move between rows, A approves, D denies, 1-4 switch tabs.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (key === 'j') setSelected(Math.min(current + 1, shown.length - 1));
      else if (key === 'k') setSelected(Math.max(current - 1, 0));
      else if (key === 'a' && canApprove(currentRequest) && !busy) decide(currentRequest, approveVisit, 'Approved');
      else if (key === 'd' && canDeny(currentRequest) && !busy) decide(currentRequest, denyVisit, 'Denied');
      else if (['1', '2', '3', '4'].includes(key)) switchTab(TABS[Number(key) - 1]);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    selectedRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [current, tab]);

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader title="Visit requests" subtitle="Approve or deny visitors' requests. A request whose date has passed can only be denied.">
        <DownloadAllCsv
          name={`visit-requests-${tab.toLowerCase()}`}
          label={tab === 'All' ? 'Download CSV' : `Download ${tab.toLowerCase()} as CSV`}
          fetchPage={(paging) => getVisitReviewQueue({ ...filter, ...paging })}
          disabled={count(tab) === 0}
          onError={setError}
          columns={[
            { label: 'Visit date', value: (r) => dayKey(r.visitDate) },
            { label: 'Visitor', value: (r) => r.visitorId?.name ?? 'Unknown visitor' },
            { label: 'Visitor contact', value: (r) => r.visitorId?.contact ?? '' },
            { label: 'Prisoner', value: (r) => r.prisonerId?.name ?? 'Unknown prisoner' },
            { label: 'Status', value: (r) => r.status },
          ]}
        />
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <div className="ui-toolbar">
          <div className="ui-tabs" role="group" aria-label="Filter by status">
            {TABS.map((status) => (
              <button key={status} type="button" className="ui-tab" aria-pressed={tab === status} onClick={() => switchTab(status)}>
                {status}
                <span className="ui-tab-count">{count(status)}</span>
              </button>
            ))}
          </div>
          <p className="ui-hint ui-shortcuts" aria-hidden="true">
            <kbd>J</kbd> <kbd>K</kbd> move · <kbd>A</kbd> approve · <kbd>D</kbd> deny · <kbd>1</kbd>–<kbd>4</kbd> tabs
          </p>
        </div>
        {loading ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load visit requests. Refresh to try again.</Alert>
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
                {shown.map((r, i) => {
                  const passed = daysFromToday(r.visitDate) < 0;
                  const pending = r.status === 'Pending';
                  const isSelected = i === current;
                  return (
                    <tr
                      key={r._id}
                      ref={isSelected ? selectedRow : null}
                      className={isSelected ? 'ui-row-selected' : undefined}
                      onClick={() => setSelected(i)}
                    >
                      <td data-label="Visit date">
                        <strong>{formatDay(r.visitDate)}</strong>
                        {pending && (
                          <div className={passed ? 'ui-text-danger' : 'ui-cell-muted'}>{passed ? 'Date passed' : relativeDay(r.visitDate)}</div>
                        )}
                      </td>
                      <td data-label="Visitor">
                        {r.visitorId?.name ?? 'Unknown visitor'}
                        {r.visitorId?.contact && <div className="ui-cell-muted">{r.visitorId.contact}</div>}
                      </td>
                      <td data-label="Prisoner">{r.prisonerId?.name ?? 'Unknown prisoner'}</td>
                      <td data-label="Status"><Badge>{r.status}</Badge></td>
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
        <Pager pagination={list.pagination} shown={shown.length} onPage={list.setPage} disabled={list.loading} />
      </section>
    </div>
  );
};

export default VisitationHandle;
