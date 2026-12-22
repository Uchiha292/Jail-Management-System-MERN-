import { useState } from 'react';
import { addIncident, deleteIncident, getIncidents, updateIncident } from '../../api/incidents';
import Alert from '../../components/Alert';
import PrisonerPicker from '../../components/PrisonerPicker';
import { useToast } from '../../components/Toasts';
import { Badge, Dialog, DownloadAllCsv, Field, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { getAuth } from '../../lib/auth';
import { formatEventDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

const EMPTY = { prisoner: '', description: '', severity: '' };
const SEVERITIES = ['High', 'Medium', 'Low'];
const MODEL_BY_ROLE = { jailer: 'Jailer', warden: 'Warden' };

// Only the person who reported an incident may edit or delete it; one with
// no recorded reporter (older records), only a warden. The server checks too.
const mayChange = (incident, { role, user }) => {
  const reporter = incident.reportedBy;
  if (!reporter) return role === 'warden';
  return (reporter._id ?? reporter) === user?.id && incident.reporterModel === MODEL_BY_ROLE[role];
};

const reporterName = (incident) => incident.reportedBy?.name ?? 'Not recorded';

const IncidentReports = () => {
  const [error, setError] = useState('');
  const [severity, setSeverity] = useState('All');
  const filter = severity === 'All' ? {} : { severity };
  // One page, newest first; counts gives each severity's total for the tabs.
  const list = usePagedList(getIncidents, filter, { limit: 25 });
  const { items: shown, setItems, reload } = list;
  const counts = list.extra.counts ?? {};
  const toast = useToast();

  // The dialog: null = closed, { incident: null } = adding, { incident } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.incident ?? null;
  const me = getAuth();

  const openForm = (incident) => {
    setFormError('');
    setFormData(
      incident
        ? { prisoner: incident.prisoner?._id ?? '', description: incident.description, severity: incident.severity }
        : EMPTY
    );
    setForm({ incident });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.prisoner) {
      setFormError('Choose the prisoner involved.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) await updateIncident(editing._id, formData);
      else await addIncident(formData);
      setForm(null);
      // A new incident goes to the top; a changed severity may leave this tab.
      reload();
    } catch (err) {
      setFormError(err.response?.data?.message || "Couldn't save the incident.");
    } finally {
      setSaving(false);
    }
  };

  // Gone from the list at once; deleted on the server unless undone.
  const handleDelete = (incident) => {
    setError('');
    const putBack = () => reload();
    setItems((current) => current.filter((i) => i._id !== incident._id));
    toast.later({
      message: `Deleted the incident involving ${incident.prisoner?.name ?? 'a deleted prisoner'}.`,
      run: async () => {
        await deleteIncident(incident._id);
        reload(); // brings the next incident up from the following page
      },
      undo: putBack,
      failed: (err) => {
        putBack();
        return err.response?.data?.message || "Couldn't delete the incident.";
      },
    });
  };

  const count = (level) => (level === 'All' ? SEVERITIES.reduce((sum, s) => sum + (counts[s] ?? 0), 0) : counts[level] ?? 0);

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader title="Incidents" subtitle="Incidents involving prisoners, newest first. Only the person who reported an incident can edit or delete it.">
        <DownloadAllCsv
          name="incidents"
          label={severity === 'All' ? 'Download CSV' : `Download ${severity.toLowerCase()} as CSV`}
          fetchPage={(paging) => getIncidents({ ...filter, ...paging })}
          disabled={count(severity) === 0}
          onError={setError}
          columns={[
            { label: 'Date', value: (i) => new Date(i.date).toLocaleString() },
            { label: 'Prisoner', value: (i) => i.prisoner?.name ?? 'Deleted prisoner' },
            { label: 'What happened', value: (i) => i.description },
            { label: 'Severity', value: (i) => i.severity },
            { label: 'Reported by', value: reporterName },
          ]}
        />
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Report an incident</button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <div className="ui-toolbar">
          <div className="ui-tabs" role="group" aria-label="Filter by severity">
            {['All', ...SEVERITIES].map((level) => (
              <button key={level} type="button" className="ui-tab" aria-pressed={severity === level} onClick={() => setSeverity(level)}>
                {level}
                <span className="ui-tab-count">{count(level)}</span>
              </button>
            ))}
          </div>
        </div>
        {list.loading && shown.length === 0 ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load incidents. Refresh to try again.</Alert>
        ) : shown.length === 0 ? (
          <p className="ui-empty">{severity === 'All' ? 'No incidents reported.' : `No ${severity.toLowerCase()} severity incidents.`}</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Prisoner</th>
                  <th>What happened</th>
                  <th>Severity</th>
                  <th>Reported by</th>
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((incident) => (
                  <tr key={incident._id}>
                    <td data-label="Date" className="ui-cell-muted" style={{ whiteSpace: 'nowrap' }}>{formatEventDay(incident.date)}</td>
                    <td data-label="Prisoner"><strong>{incident.prisoner?.name ?? 'Deleted prisoner'}</strong></td>
                    <td data-label="What happened">{incident.description}</td>
                    <td data-label="Severity"><Badge>{incident.severity}</Badge></td>
                    <td data-label="Reported by" className="ui-cell-muted">{reporterName(incident)}</td>
                    <td>
                      {mayChange(incident, me) && (
                        <div className="ui-cell-actions">
                          <button type="button" className="ui-button ui-button--small" onClick={() => openForm(incident)}>Edit</button>
                          <button type="button" className="ui-button ui-button--small ui-button--danger" onClick={() => handleDelete(incident)}>Delete</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pagination={list.pagination} shown={shown.length} onPage={list.setPage} disabled={list.loading} />
      </section>

      <Dialog open={!!form} title={editing ? 'Edit incident' : 'Report an incident'} onClose={() => setForm(null)}>
        <form onSubmit={handleSubmit}>
          <Alert tone="error" onDismiss={() => setFormError('')}>{formError}</Alert>
          <Field id="incident-prisoner" label="Prisoner">
            <PrisonerPicker
              id="incident-prisoner"
              value={formData.prisoner}
              initial={editing?.prisoner ?? null}
              onChange={(prisoner) => setFormData((current) => ({ ...current, prisoner }))}
              required
            />
          </Field>
          <Field id="incident-description" label="What happened">
            <textarea
              id="incident-description"
              className="ui-input"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
            />
          </Field>
          <Field id="incident-severity" label="Severity">
            <select
              id="incident-severity"
              className="ui-input"
              value={formData.severity}
              onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
              required
            >
              <option value="" disabled>Choose…</option>
              {SEVERITIES.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </Field>
          <div className="ui-actions" style={{ marginTop: 0 }}>
            <button type="submit" className="ui-button ui-button--primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Report incident'}
            </button>
            <button type="button" className="ui-button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export default IncidentReports;
