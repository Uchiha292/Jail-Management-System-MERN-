import { useEffect, useState } from 'react';
import { addGuideline, deleteGuideline, getGuidelines, updateGuideline } from '../../api/guidelines';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { LoadingRows } from '../../components/ui';

// Fields for a guideline, used both to add one and to edit one in place.
const GuidelineFields = ({ idPrefix, value, onChange }) => (
  <>
    <div className="ui-field">
      <label className="ui-label" htmlFor={`${idPrefix}-title`}>Title</label>
      <input
        id={`${idPrefix}-title`}
        className="ui-input"
        value={value.title}
        onChange={(e) => onChange({ ...value, title: e.target.value })}
        placeholder="e.g. Bring your original CNIC"
        required
      />
    </div>
    <div className="ui-field">
      <label className="ui-label" htmlFor={`${idPrefix}-description`}>Description</label>
      <textarea
        id={`${idPrefix}-description`}
        className="ui-input"
        value={value.description}
        onChange={(e) => onChange({ ...value, description: e.target.value })}
        placeholder="What visitors need to know"
        required
      />
    </div>
  </>
);

const EMPTY = { title: '', description: '' };

// Wardens see every guideline visitors see, and add, edit or delete them here.
const ManageGuidelines = () => {
  const [guidelines, setGuidelines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');

  const [draft, setDraft] = useState(EMPTY);
  const [adding, setAdding] = useState(false);

  // The guideline being edited: { id, title, description }, or null.
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  useEffect(() => {
    getGuidelines()
      .then(setGuidelines)
      .catch(() => setLoadError("Couldn't load the guidelines. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const clearMessages = () => setError('');

  const handleAdd = async (e) => {
    e.preventDefault();
    clearMessages();
    setAdding(true);
    try {
      const { guideline } = await addGuideline(draft);
      setGuidelines((current) => [...current, guideline]);
      setDraft(EMPTY);
      toast.show(`Added “${guideline.title}”. Visitors can see it now.`);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't add the guideline.");
    } finally {
      setAdding(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    clearMessages();
    setBusyId(editing.id);
    try {
      const { guideline } = await updateGuideline(editing.id, { title: editing.title, description: editing.description });
      setGuidelines((current) => current.map((g) => (g._id === guideline._id ? guideline : g)));
      setEditing(null);
      toast.show('Guideline updated.');
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't save the guideline.");
    } finally {
      setBusyId(null);
    }
  };

  // Gone from the list at once; deleted on the server unless undone.
  const handleDelete = (guideline) => {
    clearMessages();
    // Back in its old place: the list keeps the order guidelines were added in.
    const index = guidelines.findIndex((g) => g._id === guideline._id);
    const putBack = () =>
      setGuidelines((current) => [...current.slice(0, index), guideline, ...current.slice(index)]);
    setGuidelines((current) => current.filter((g) => g._id !== guideline._id));
    toast.later({
      message: `Deleted “${guideline.title}”. Visitors no longer see it.`,
      run: () => deleteGuideline(guideline._id),
      undo: putBack,
      failed: (err) => {
        putBack();
        return err.response?.data?.message || "Couldn't delete the guideline.";
      },
    });
  };

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Visitor guidelines</h1>
          <p className="ui-page-subtitle">The rules visitors see before they request a visit.</p>
        </div>
      </header>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <form className="ui-card" onSubmit={handleAdd}>
        <h2 className="ui-card-title">Add a guideline</h2>
        <GuidelineFields idPrefix="new-guideline" value={draft} onChange={setDraft} />
        <div className="ui-actions" style={{ marginTop: 0 }}>
          <button type="submit" className="ui-button ui-button--primary" disabled={adding}>
            {adding ? 'Adding…' : 'Add guideline'}
          </button>
        </div>
      </form>

      <section className="ui-card">
        <h2 className="ui-card-title">Published ({guidelines.length})</h2>
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : guidelines.length === 0 ? (
          <p className="ui-empty">No guidelines yet. Visitors see an empty page until you add one.</p>
        ) : (
          <ul className="ui-list">
            {guidelines.map((g) =>
              editing?.id === g._id ? (
                <li key={g._id} className="ui-list-item">
                  <form onSubmit={handleSave}>
                    <GuidelineFields idPrefix={`edit-${g._id}`} value={editing} onChange={(v) => setEditing({ ...v, id: g._id })} />
                    <div className="ui-inline-actions">
                      <button type="submit" className="ui-button ui-button--primary ui-button--small" disabled={busyId === g._id}>
                        {busyId === g._id ? 'Saving…' : 'Save'}
                      </button>
                      <button type="button" className="ui-button ui-button--small" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={g._id} className="ui-list-item">
                  <div className="ui-list-item-head">
                    <div>
                      <h3 className="ui-list-item-title">{g.title}</h3>
                      <p className="ui-list-item-text">{g.description}</p>
                    </div>
                    <div className="ui-inline-actions">
                      <button
                        type="button"
                        className="ui-button ui-button--small"
                        onClick={() => {
                          clearMessages();
                          setEditing({ id: g._id, title: g.title, description: g.description });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="ui-button ui-button--danger ui-button--small"
                        onClick={() => handleDelete(g)}
                        disabled={busyId === g._id}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              )
            )}
          </ul>
        )}
      </section>
    </div>
  );
};

export default ManageGuidelines;
