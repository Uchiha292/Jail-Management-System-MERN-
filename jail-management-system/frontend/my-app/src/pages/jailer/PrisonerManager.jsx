import { useState, useEffect } from 'react';
import { getPrisoners, addPrisoner, updatePrisoner, deletePrisoner } from '../../api/prisoners';
import ActionError from '../../components/ActionError';
import '../../styles/PrisonerManager.css';

const PrisonerManager = () => {
  const [prisoners, setPrisoners] = useState([]);
  // Loading the list: only a failure here replaces the page.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // A failed add/edit/delete is shown on the page, which stays usable.
  const [actionError, setActionError] = useState(null);
  const [saving, setSaving] = useState(false);

  // The form: null = closed, { prisoner: null } = adding, { prisoner } = editing that prisoner
  const [form, setForm] = useState(null);
  const currentPrisoner = form?.prisoner ?? null;
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    crime: '',
    sentenceDuration: '',
    cellNumber: ''
  });

  // Fetch prisoners on component mount
  useEffect(() => {
    const fetchPrisoners = async () => {
      try {
        setPrisoners(await getPrisoners());
      } catch (err) {
        setLoadError('Failed to fetch prisoners.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchPrisoners();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAddClick = () => {
    setActionError(null);
    setFormData({ name: '', age: '', crime: '', sentenceDuration: '', cellNumber: '' });
    setForm({ prisoner: null });
  };

  const handleEditClick = (prisoner) => {
    setActionError(null);
    setForm({ prisoner });
    setFormData({
      name: prisoner.name,
      age: prisoner.age,
      crime: prisoner.crime,
      sentenceDuration: prisoner.sentenceDuration,
      cellNumber: prisoner.cellNumber
    });
  };

  const handleDeleteClick = async (id) => {
    if (window.confirm('Are you sure you want to delete this prisoner?')) {
      setActionError(null);
      try {
        await deletePrisoner(id);
        setPrisoners(prisoners.filter(p => p._id !== id));
      } catch (err) {
        setActionError(err.response?.data?.message || 'Failed to delete prisoner.');
        console.error(err);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setActionError(null);

    try {
      if (currentPrisoner) {
        // Update existing prisoner
        const { prisoner } = await updatePrisoner(currentPrisoner._id, formData);
        setPrisoners(prisoners.map(p => p._id === currentPrisoner._id ? prisoner : p));
      } else {
        // Add new prisoner
        const { prisoner } = await addPrisoner(formData);
        setPrisoners([...prisoners, prisoner]);
      }
      setForm(null);
    } catch (err) {
      // The form stays open with what was typed; the server explains cell
      // problems, e.g. "Cell A-1 is full".
      setActionError(err.response?.data?.message || (currentPrisoner ? 'Failed to update prisoner.' : 'Failed to add prisoner.'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm(null);
    setActionError(null);
  };

  if (loading) return <div>Loading prisoners...</div>;
  if (loadError) return <div>Error: {loadError}</div>;

  return (
    <div className="prisoner-manager">
      <h1>Prisoner Management</h1>
      <button onClick={handleAddClick} className="btn btn-primary">Add Prisoner</button>
      {!form && <ActionError message={actionError} onDismiss={() => setActionError(null)} />}

      {form && (
        <div className="form-overlay">
          <form onSubmit={handleSubmit} className="prisoner-form">
            <h2>{currentPrisoner ? 'Edit Prisoner' : 'Add New Prisoner'}</h2>
            <ActionError message={actionError} onDismiss={() => setActionError(null)} />
            <input
              type="text"
              name="name"
              placeholder="Name"
              value={formData.name}
              onChange={handleInputChange}
              required
            />
            <input
              type="number"
              name="age"
              placeholder="Age"
              value={formData.age}
              onChange={handleInputChange}
              required
            />
            <input
              type="text"
              name="crime"
              placeholder="Crime"
              value={formData.crime}
              onChange={handleInputChange}
              required
            />
            <input
              type="text"
              name="sentenceDuration"
              placeholder="Sentence Duration"
              value={formData.sentenceDuration}
              onChange={handleInputChange}
              required
            />
            <input
              type="text"
              name="cellNumber"
              placeholder="Cell Number (optional, must be an existing cell)"
              value={formData.cellNumber ?? ''}
              onChange={handleInputChange}
            />
            <div className="form-buttons">
              <button type="submit" className="btn btn-success" disabled={saving}>
                {saving ? 'Saving...' : currentPrisoner ? 'Update' : 'Add'}
              </button>
              <button type="button" onClick={handleCancel} className="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <table className="prisoner-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Age</th>
            <th>Crime</th>
            <th>Sentence Duration</th>
            <th>Cell Number</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {prisoners.map(prisoner => (
            <tr key={prisoner._id}>
              <td>{prisoner.name}</td>
              <td>{prisoner.age}</td>
              <td>{prisoner.crime}</td>
              <td>{prisoner.sentenceDuration}</td>
              <td>{prisoner.cellNumber}</td>
              <td>
                <button onClick={() => handleEditClick(prisoner)} className="btn btn-warning">Edit</button>
                <button onClick={() => handleDeleteClick(prisoner._id)} className="btn btn-danger">Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default PrisonerManager;