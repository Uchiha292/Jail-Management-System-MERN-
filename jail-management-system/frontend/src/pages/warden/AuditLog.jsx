import { useEffect, useState } from 'react';
import { getAuditLog } from '../../api/auditLog';
import Alert from '../../components/Alert';
import { DownloadCsv, LoadingRows, PageHeader } from '../../components/ui';
import { ROLE_LABEL } from '../../components/navigation';

// The kinds of record the server logs, as staff call them.
const KINDS = {
  Prisoner: 'Prisoner',
  VisitationRequest: 'Visit request',
  Cell: 'Cell',
  Incident: 'Incident',
  Guideline: 'Guideline',
};

const when = (time) =>
  new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const who = (actor) => `${actor.email || 'Unknown account'} (${ROLE_LABEL[actor.role] ?? actor.role})`;

// Who deleted what and when, newest first. Each entry keeps a copy of the
// record as it was, shown on request, so a deletion can be checked or undone by hand.
const AuditLog = () => {
  const [entity, setEntity] = useState('');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    getAuditLog({ entity })
      .then((data) => setEntries(data.entries ?? []))
      .catch(() => setError("Couldn't load the deleted records. Refresh to try again."))
      .finally(() => setLoading(false));
  }, [entity]);

  return (
    <div className="ui-page">
      <PageHeader title="Deleted records" subtitle="Every deletion, who made it and when, newest first. The latest 100 are shown.">
        <DownloadCsv
          name="deleted-records"
          rows={entries}
          columns={[
            { label: 'When', value: (e) => new Date(e.at).toISOString() },
            { label: 'Kind', value: (e) => KINDS[e.entity] ?? e.entity },
            { label: 'Record', value: (e) => e.label },
            { label: 'Record ID', value: (e) => e.entityId },
            { label: 'Deleted by', value: (e) => who(e.actor) },
            { label: 'Record as it was', value: (e) => JSON.stringify(e.snapshot) },
          ]}
        />
      </PageHeader>

      <section className="ui-card">
        <div className="ui-field" style={{ maxWidth: 240 }}>
          <label className="ui-label" htmlFor="audit-kind">Kind of record</label>
          <select id="audit-kind" className="ui-input" value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">All</option>
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <LoadingRows />
        ) : error ? (
          <Alert tone="error">{error}</Alert>
        ) : entries.length === 0 ? (
          <p className="ui-empty">Nothing has been deleted{entity ? ' of this kind' : ''}.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Kind</th>
                  <th>Record</th>
                  <th>Deleted by</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e._id}>
                    <td data-label="When">{when(e.at)}</td>
                    <td data-label="Kind">{KINDS[e.entity] ?? e.entity}</td>
                    <td data-label="Record">
                      <details>
                        <summary>{e.label || e.entityId}</summary>
                        <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.8rem', margin: '0.5rem 0 0' }}>
                          {JSON.stringify(e.snapshot, null, 2)}
                        </pre>
                      </details>
                    </td>
                    <td data-label="Deleted by">{who(e.actor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default AuditLog;
