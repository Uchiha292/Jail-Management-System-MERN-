import { useState } from 'react';
import { getAuditLog, restoreDeletion } from '../../api/auditLog';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { DownloadAllCsv, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { ROLE_LABEL } from '../../components/navigation';
import { usePagedList } from '../../lib/usePagedList';

// The kinds of record the server logs, as staff call them.
const KINDS = {
  Prisoner: 'Prisoner',
  VisitationRequest: 'Visit request',
  Cell: 'Cell',
  Incident: 'Incident',
  Guideline: 'Guideline',
  Jailer: 'Jailer',
  Transfer: 'Transfer',
};

const ACTIONS = {
  delete: 'Deleted',
  restore: 'Restored',
  deactivate: 'Deactivated',
  reactivate: 'Reactivated',
  approve: 'Approved',
  reject: 'Rejected',
};

const when = (time) =>
  new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const who = (actor) => `${actor.email || 'Unknown account'} (${ROLE_LABEL[actor.role] ?? actor.role})`;

// "2 pending visits denied, 1 approved visit cancelled" for a transfer approval.
const detailsText = (details) => {
  if (!details) return '';
  const parts = [];
  const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
  if (details.visitsDenied) parts.push(`${count(details.visitsDenied, 'pending visit')} denied`);
  if (details.visitsCancelled) parts.push(`${count(details.visitsCancelled, 'approved visit')} cancelled`);
  return parts.join(', ');
};

// Who deleted, restored, deactivated or decided what, and when, newest first.
// Each entry keeps a copy of the record as it then was, shown on request. A
// deletion can be undone with Restore while it is the latest one of its record.
const AuditLog = () => {
  const toast = useToast();
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const list = usePagedList(getAuditLog, { entity, action }, { limit: 25 });
  const { items: entries, reload: load } = list;
  const loading = list.loading && entries.length === 0;
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(null); // entry id

  const restore = async (entry) => {
    setRestoring(entry._id);
    setError('');
    try {
      const { message } = await restoreDeletion(entry._id);
      toast.show(entry.entity === 'Prisoner' ? `${message} Assign them a cell again from Prisoners.` : message);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't restore the record.");
      if (err.response?.status === 409) load(); // someone else restored it, or it can't come back
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div className="ui-page">
      <PageHeader title="Audit log" subtitle="Deletions, restores, jailer deactivations and transfer decisions: who did what and when, newest first.">
        <DownloadAllCsv
          name="audit-log"
          label={entity || action ? 'Download these as CSV' : 'Download CSV'}
          fetchPage={(paging) => getAuditLog({ entity, action, ...paging })}
          disabled={!list.pagination?.total}
          onError={setError}
          columns={[
            { label: 'When', value: (e) => new Date(e.at).toISOString() },
            { label: 'Action', value: (e) => ACTIONS[e.action] ?? e.action },
            { label: 'Kind', value: (e) => KINDS[e.entity] ?? e.entity },
            { label: 'Record', value: (e) => e.label },
            { label: 'Record ID', value: (e) => e.entityId },
            { label: 'By', value: (e) => who(e.actor) },
            { label: 'Also changed', value: (e) => detailsText(e.details) },
            { label: 'Record as it was', value: (e) => JSON.stringify(e.snapshot) },
          ]}
        />
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>
      {list.error && <Alert tone="error">Couldn&apos;t load the audit log. Refresh to try again.</Alert>}

      <section className="ui-card">
        <div className="ui-form-grid" style={{ maxWidth: 480 }}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="audit-action">Action</label>
            <select id="audit-action" className="ui-input" value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">All</option>
              {Object.entries(ACTIONS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="audit-kind">Kind of record</label>
            <select id="audit-kind" className="ui-input" value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="">All</option>
              {Object.entries(KINDS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingRows />
        ) : entries.length === 0 ? (
          !list.error && <p className="ui-empty">Nothing has been logged{entity || action ? ' that matches' : ' yet'}.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>By</th>
                  <th><span className="visually-hidden">Restore</span></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e._id}>
                    <td data-label="When">{when(e.at)}</td>
                    <td data-label="Action">
                      {ACTIONS[e.action] ?? e.action} {(KINDS[e.entity] ?? e.entity).toLowerCase()}
                      {detailsText(e.details) && <div className="ui-cell-muted">{detailsText(e.details)}</div>}
                    </td>
                    <td data-label="Record">
                      <details>
                        <summary>{e.label || e.entityId}</summary>
                        <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.8rem', margin: '0.5rem 0 0' }}>
                          {JSON.stringify(e.snapshot, null, 2)}
                        </pre>
                      </details>
                    </td>
                    <td data-label="By">{who(e.actor)}</td>
                    <td>
                      {e.restorable && (
                        <button type="button" className="ui-button ui-button--small" disabled={restoring === e._id} onClick={() => restore(e)}>
                          {restoring === e._id ? 'Restoring…' : 'Restore'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pagination={list.pagination} shown={entries.length} onPage={list.setPage} disabled={list.loading} />
      </section>
    </div>
  );
};

export default AuditLog;
