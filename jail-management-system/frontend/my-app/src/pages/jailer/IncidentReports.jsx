// pages/IncidentReports.jsx
import { useState, useEffect } from 'react';
import { getIncidents, addIncident, updateIncident, deleteIncident } from '../../api/incidents';
import ActionError from '../../components/ActionError';
import '../../styles/IncidentReports.css';

const IncidentReports = () => {
  const [incidents, setIncidents] = useState([]);
  // Loading the list: only a failure here replaces the page.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // A failed add/edit/delete is shown on the page, which stays usable.
  const [actionError, setActionError] = useState(null);
  const [saving, setSaving] = useState(false);

  // The form: null = closed, { incident: null } = adding, { incident } = editing that incident
  const [form, setForm] = useState(null);
  const currentIncident = form?.incident ?? null;
  const [formData, setFormData] = useState({
    prisoner: '', // ID
    description: '',
    severity: ''
  });

  // Fetch incidents on component mount
  useEffect(() => {
    const fetchIncidents = async () => {
      try {
        setIncidents(await getIncidents());
      } catch (err) {
        setLoadError('Failed to fetch incidents.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchIncidents();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAddClick = () => {
    setActionError(null);
    setFormData({ prisoner: '', description: '', severity: '' });
    setForm({ incident: null });
  };

  const handleEditClick = (incident) => {
    setActionError(null);
    setForm({ incident });
    setFormData({
      prisoner: incident.prisoner?._id ?? '', // null if the prisoner was deleted
      description: incident.description,
      severity: incident.severity
    });
  };

  const handleDeleteClick = async (id) => {
    if (window.confirm('Are you sure you want to delete this incident?')) {
      setActionError(null);
      try {
        await deleteIncident(id);
        setIncidents(incidents.filter(i => i._id !== id));
      } catch (err) {
        setActionError(err.response?.data?.message || 'Failed to delete incident.');
        console.error(err);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setActionError(null);

    try {
      if (currentIncident) {
        // Update existing incident
        const updated = await updateIncident(currentIncident._id, formData);
        setIncidents(incidents.map(i => i._id === currentIncident._id ? updated : i));
      } else {
        // Add new incident
        const added = await addIncident(formData);
        setIncidents([...incidents, added]);
      }
      setForm(null);
    } catch (err) {
      // The form stays open with what was typed
      setActionError(err.response?.data?.message || (currentIncident ? 'Failed to update incident.' : 'Failed to add incident.'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm(null);
    setActionError(null);
  };

  if (loading) return <div>Loading incidents...</div>;
  if (loadError) return <div>Error: {loadError}</div>;

  return (
    <div className="incident-reports">
      <h1>Incident Reports</h1>
      <button onClick={handleAddClick} className="btn btn-primary">Add Incident</button>
      {!form && <ActionError message={actionError} onDismiss={() => setActionError(null)} />}

      {form && (
        <div className="form-overlay">
          <form onSubmit={handleSubmit} className="incident-form">
            <h2>{currentIncident ? 'Edit Incident' : 'Add New Incident'}</h2>
            <ActionError message={actionError} onDismiss={() => setActionError(null)} />
            <input
              type="text"
              name="prisoner"
              placeholder="Prisoner ID"
              value={formData.prisoner}
              onChange={handleInputChange}
              required
            />
            <textarea
              name="description"
              placeholder="Description"
              value={formData.description}
              onChange={handleInputChange}
              required
            />
            <select
              name="severity"
              value={formData.severity}
              onChange={handleInputChange}
              required
            >
              <option value="">Select Severity</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
            <div className="form-buttons">
              <button type="submit" className="btn btn-success" disabled={saving}>
                {saving ? 'Saving...' : currentIncident ? 'Update' : 'Add'}
              </button>
              <button type="button" onClick={handleCancel} className="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <table className="incident-table">
        <thead>
          <tr>
            <th>Prisoner Name</th>
            <th>Description</th>
            <th>Severity</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {incidents.map(incident => (
            <tr key={incident._id}>
              <td>{incident.prisoner?.name ?? 'Deleted prisoner'}</td>
              <td>{incident.description}</td>
              <td>{incident.severity}</td>
              <td>
                <button onClick={() => handleEditClick(incident)} className="btn btn-warning">Edit</button>
                <button onClick={() => handleDeleteClick(incident._id)} className="btn btn-danger">Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default IncidentReports;