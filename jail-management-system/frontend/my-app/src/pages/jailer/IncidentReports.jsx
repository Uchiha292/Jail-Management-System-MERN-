import { useEffect, useState } from 'react';
import { addIncident, deleteIncident, getIncidents, updateIncident } from '../../api/incidents';
import { getPrisoners } from '../../api/prisoners';
import Alert from '../../components/Alert';
import PrisonerPicker from '../../components/PrisonerPicker';
import { Badge, Dialog, Field, LoadingRows, PageHeader } from '../../components/ui';
import { formatEventDay } from '../../lib/dates';

const EMPTY = { prisoner: '', description: '', severity: '' };
const SEVERITIES = ['High', 'Medium', 'Low'];

const IncidentReports = () => {
  const [incidents, setIncidents] = useState([]);
  const [prisoners, setPrisoners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [severity, setSeverity] = useState('All');

  // The dialog: null = closed, { incident: null } = adding, { incident } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.incident ?? null;

  useEffect(() => {
    Promise.all([getIncidents(), getPrisoners()])
      .then(([allIncidents, allPrisoners]) => {
        setIncidents(allIncidents);
        setPrisoners(allPrisoners);
      })
      .catch(() => setLoadError("Couldn't load incidents. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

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
      if (editing) {
        const updated = await updateIncident(editing._id, formData);
        setIncidents((current) => current.map((i) => (i._id === updated._id ? updated : i)));
      } else {
        const added = await addIncident(formData);
        setIncidents((current) => [...current, added]);
      }
      setForm(null);
    } catch (err) {
      setFormError(err.response?.data?.message || "Couldn't save the incident.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (incident) => {
    if (!window.confirm('Delete this incident report? This cannot be undone.')) return;
    setError('');
    try {
      await deleteIncident(incident._id);
      setIncidents((current) => current.filter((i) => i._id !== incident._id));
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't delete the incident.");
    }
  };

  const newestFirst = [...incidents].sort((a, b) => new Date(b.date) - new Date(a.date));
  const shown = severity === 'All' ? newestFirst : newestFirst.filter((i) => i.severity === severity);
  const count = (level) => incidents.filter((i) => i.severity === level).length;

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader title="Incidents" subtitle="Incidents involving prisoners, newest first.">
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Report an incident</button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <div className="ui-toolbar">
          <div className="ui-tabs" role="group" aria-label="Filter by severity">
            {['All', ...SEVERITIES].map((level) => (
              <button key={level} type="button" className="ui-tab" aria-pressed={severity === level} onClick={() => setSeverity(level)}>
                {level}
                <span className="ui-tab-count">{level === 'All' ? incidents.length : count(level)}</span>
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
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
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((incident) => (
                  <tr key={incident._id}>
                    <td className="ui-cell-muted" style={{ whiteSpace: 'nowrap' }}>{formatEventDay(incident.date)}</td>
                    <td><strong>{incident.prisoner?.name ?? 'Deleted prisoner'}</strong></td>
                    <td>{incident.description}</td>
                    <td><Badge>{incident.severity}</Badge></td>
                    <td>
                      <div className="ui-cell-actions">
                        <button type="button" className="ui-button ui-button--small" onClick={() => openForm(incident)}>Edit</button>
                        <button type="button" className="ui-button ui-button--small ui-button--danger" onClick={() => handleDelete(incident)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!form} title={editing ? 'Edit incident' : 'Report an incident'} onClose={() => setForm(null)}>
        <form onSubmit={handleSubmit}>
          <Alert tone="error" onDismiss={() => setFormError('')}>{formError}</Alert>
          <Field id="incident-prisoner" label="Prisoner">
            <PrisonerPicker
              id="incident-prisoner"
              prisoners={prisoners}
              value={formData.prisoner}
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
