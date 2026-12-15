import { useEffect, useState } from 'react';
import { getCells } from '../../api/cells';
import { addPrisoner, deletePrisoner, getPrisoners, updatePrisoner } from '../../api/prisoners';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { Badge, Dialog, DownloadCsv, Field, LoadingRows, PageHeader } from '../../components/ui';

const EMPTY = { name: '', age: '', crime: '', sentenceDuration: '', cellNumber: '' };

const matchesSearch = (prisoner, text) =>
  [prisoner.name, prisoner.crime, prisoner.cellNumber].some((v) => (v ?? '').toLowerCase().includes(text));

const PrisonerManager = () => {
  const [prisoners, setPrisoners] = useState([]);
  const [cells, setCells] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const toast = useToast();

  // The dialog: null = closed, { prisoner: null } = adding, { prisoner } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.prisoner ?? null;

  useEffect(() => {
    Promise.all([getPrisoners(), getCells()])
      .then(([allPrisoners, allCells]) => {
        setPrisoners(allPrisoners);
        setCells(allCells);
      })
      .catch(() => setLoadError("Couldn't load prisoners. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const openForm = (prisoner) => {
    setFormError('');
    setFormData(
      prisoner
        ? {
            name: prisoner.name,
            age: prisoner.age,
            crime: prisoner.crime,
            sentenceDuration: prisoner.sentenceDuration,
            cellNumber: prisoner.cellNumber ?? '',
          }
        : EMPTY
    );
    setForm({ prisoner });
  };

  const update = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        const { prisoner } = await updatePrisoner(editing._id, formData);
        setPrisoners((current) => current.map((p) => (p._id === prisoner._id ? prisoner : p)));
      } else {
        const { prisoner } = await addPrisoner(formData);
        setPrisoners((current) => [...current, prisoner]);
      }
      // Occupancy changed: reload cells so the dropdown shows free places correctly.
      getCells().then(setCells).catch(() => {});
      setForm(null);
    } catch (err) {
      // The dialog stays open with what was typed; the server explains, e.g. "Cell A-1 is full".
      setFormError(err.response?.data?.message || "Couldn't save the prisoner.");
    } finally {
      setSaving(false);
    }
  };

  // Gone from the list at once; deleted on the server unless undone.
  const handleDelete = (prisoner) => {
    setError('');
    const index = prisoners.findIndex((p) => p._id === prisoner._id);
    const putBack = () => setPrisoners((current) => [...current.slice(0, index), prisoner, ...current.slice(index)]);
    setPrisoners((current) => current.filter((p) => p._id !== prisoner._id));
    toast.later({
      message: `Deleted ${prisoner.name}'s record.`,
      run: async () => {
        await deletePrisoner(prisoner._id);
        // Their cell has a free place now.
        getCells().then(setCells).catch(() => {});
      },
      undo: putBack,
      failed: (err) => {
        putBack();
        return err.response?.data?.message || "Couldn't delete the prisoner.";
      },
    });
  };

  const text = search.trim().toLowerCase();
  const shown = text ? prisoners.filter((p) => matchesSearch(p, text)) : prisoners;

  // A cell can be chosen if it has room, or if it is the prisoner's current one.
  const cellOptions = cells.map((c) => {
    const used = c.prisoners?.length ?? 0;
    const current = c.cellNo === (editing?.cellNumber ?? null);
    return { cellNo: c.cellNo, label: `${c.cellNo} (${used}/${c.capacity})`, disabled: used >= c.capacity && !current };
  });

  return (
    <div className="ui-page">
      <PageHeader title="Prisoners" subtitle={loading ? null : `${prisoners.length} on record`}>
        <DownloadCsv
          name="prisoners"
          label={text ? 'Download these as CSV' : 'Download CSV'}
          rows={shown}
          columns={[
            { label: 'Name', value: (p) => p.name },
            { label: 'Age', value: (p) => p.age },
            { label: 'Crime', value: (p) => p.crime },
            { label: 'Sentence', value: (p) => p.sentenceDuration },
            { label: 'Cell', value: (p) => p.cellNumber ?? '' },
          ]}
        />
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Add prisoner</button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <div className="ui-toolbar">
          <input
            type="search"
            className="ui-input ui-search"
            placeholder="Search name, crime or cell"
            aria-label="Search prisoners"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : shown.length === 0 ? (
          <p className="ui-empty">{text ? `No prisoner matches “${search}”.` : 'No prisoners yet. Add the first one.'}</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Age</th>
                  <th>Crime</th>
                  <th>Sentence</th>
                  <th>Cell</th>
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p._id}>
                    <td data-label="Name"><strong>{p.name}</strong></td>
                    <td data-label="Age">{p.age}</td>
                    <td data-label="Crime">{p.crime}</td>
                    <td data-label="Sentence">{p.sentenceDuration}</td>
                    <td data-label="Cell">{p.cellNumber || <Badge tone="attention">No cell</Badge>}</td>
                    <td>
                      <div className="ui-cell-actions">
                        <button type="button" className="ui-button ui-button--small" onClick={() => openForm(p)}>Edit</button>
                        <button type="button" className="ui-button ui-button--small ui-button--danger" onClick={() => handleDelete(p)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!form} title={editing ? `Edit ${editing.name}` : 'Add a prisoner'} onClose={() => setForm(null)}>
        <form onSubmit={handleSubmit}>
          <Alert tone="error" onDismiss={() => setFormError('')}>{formError}</Alert>
          <div className="ui-form-grid">
            <Field id="prisoner-name" label="Full name" wide>
              <input id="prisoner-name" name="name" className="ui-input" value={formData.name} onChange={update} required />
            </Field>
            <Field id="prisoner-age" label="Age">
              <input id="prisoner-age" name="age" type="number" min="0" className="ui-input" value={formData.age} onChange={update} required />
            </Field>
            <Field id="prisoner-sentence" label="Sentence">
              <input id="prisoner-sentence" name="sentenceDuration" className="ui-input" placeholder="e.g. 5 years" value={formData.sentenceDuration} onChange={update} required />
            </Field>
            <Field id="prisoner-crime" label="Crime" wide>
              <input id="prisoner-crime" name="crime" className="ui-input" value={formData.crime} onChange={update} required />
            </Field>
            <Field id="prisoner-cell" label="Cell" hint="Full cells can't be chosen." wide>
              <select id="prisoner-cell" name="cellNumber" className="ui-input" value={formData.cellNumber} onChange={update}>
                <option value="">No cell</option>
                {cellOptions.map((c) => (
                  <option key={c.cellNo} value={c.cellNo} disabled={c.disabled}>
                    {c.label}{c.disabled ? ' · full' : ''}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="ui-actions">
            <button type="submit" className="ui-button ui-button--primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add prisoner'}
            </button>
            <button type="button" className="ui-button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export default PrisonerManager;
