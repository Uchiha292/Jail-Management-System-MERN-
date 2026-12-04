import { useEffect, useState } from 'react';
import { addCell, addPrisonerToCell, deleteCell, getCells, removePrisonerFromCell } from '../../api/cells';
import { getPrisoners } from '../../api/prisoners';
import Alert from '../../components/Alert';
import { Badge, Dialog, Field, LoadingRows, PageHeader } from '../../components/ui';

const byCellNo = (a, b) => String(a.cellNo).localeCompare(String(b.cellNo), undefined, { numeric: true });

const CellManager = () => {
  const [cells, setCells] = useState([]);
  const [prisoners, setPrisoners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  // A failed action (e.g. "Cell A-1 is full") shows above the cells, which stay usable.
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id of the cell an action is running on

  const [adding, setAdding] = useState(false);
  const [formData, setFormData] = useState({ cellNo: '', capacity: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // The prisoner picked in each cell's "add" dropdown, by cell ID
  const [selected, setSelected] = useState({});

  const reload = () => Promise.all([getCells(), getPrisoners()]).then(([allCells, allPrisoners]) => {
    setCells(allCells);
    setPrisoners(allPrisoners);
  });

  useEffect(() => {
    reload()
      .catch(() => setLoadError("Couldn't load cells. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const run = async (cellId, action, failMessage) => {
    setError('');
    setBusy(cellId);
    try {
      await action();
      // Reload everything: a prisoner added here may have left another cell.
      await reload();
    } catch (err) {
      setError(err.response?.data?.message || failMessage);
    } finally {
      setBusy(null);
    }
  };

  const handleAddPrisoner = (cell) => {
    const prisonerId = selected[cell._id];
    if (!prisonerId) return;
    run(cell._id, async () => {
      await addPrisonerToCell(cell._id, prisonerId);
      setSelected((current) => ({ ...current, [cell._id]: '' }));
    }, "Couldn't add the prisoner to this cell.");
  };

  const handleRemovePrisoner = (cell, prisoner) => {
    if (!window.confirm(`Take ${prisoner.name} out of cell ${cell.cellNo}?`)) return;
    run(cell._id, () => removePrisonerFromCell(cell._id, prisoner._id), "Couldn't remove the prisoner.");
  };

  const handleDeleteCell = (cell) => {
    if (!window.confirm(`Delete cell ${cell.cellNo}?`)) return;
    run(cell._id, () => deleteCell(cell._id), "Couldn't delete the cell.");
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const cell = await addCell(formData);
      setCells((current) => [...current, cell]);
      setAdding(false);
    } catch (err) {
      setFormError(err.response?.data?.message || "Couldn't add the cell."); // e.g. "Cell A-1 already exists"
    } finally {
      setSaving(false);
    }
  };

  const totalPlaces = cells.reduce((sum, c) => sum + c.capacity, 0);
  const usedPlaces = cells.reduce((sum, c) => sum + (c.prisoners?.length ?? 0), 0);

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader
        title="Cells"
        subtitle={loading ? null : `${cells.length} cells · ${usedPlaces} of ${totalPlaces} places used`}
      >
        <button
          type="button"
          className="ui-button ui-button--primary"
          onClick={() => {
            setFormData({ cellNo: '', capacity: '' });
            setFormError('');
            setAdding(true);
          }}
        >
          Add cell
        </button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      {loading ? (
        <div className="ui-card"><LoadingRows /></div>
      ) : loadError ? (
        <Alert tone="error">{loadError}</Alert>
      ) : cells.length === 0 ? (
        <div className="ui-card"><p className="ui-empty">No cells yet. Add the first one.</p></div>
      ) : (
        <div className="ui-card-grid">
          {[...cells].sort(byCellNo).map((cell) => {
            const occupants = cell.prisoners ?? [];
            const full = occupants.length >= cell.capacity;
            const percent = Math.min((occupants.length / cell.capacity) * 100, 100);
            const candidates = prisoners.filter((p) => !occupants.some((o) => o._id === p._id));
            return (
              <article key={cell._id} className="ui-card cell-card" aria-busy={busy === cell._id}>
                <header className="cell-card-header">
                  <h2 className="ui-card-title">Cell {cell.cellNo}</h2>
                  {full ? <Badge>Full</Badge> : <span className="ui-cell-muted">{cell.capacity - occupants.length} free</span>}
                </header>
                <div className="cell-meter" aria-label={`${occupants.length} of ${cell.capacity} places used`}>
                  <span className={`cell-meter-fill${full ? ' cell-meter-fill--full' : ''}`} style={{ width: `${percent}%` }} />
                </div>
                <p className="ui-cell-muted">{occupants.length} of {cell.capacity} places used</p>

                {occupants.length > 0 ? (
                  <ul className="cell-occupants">
                    {occupants.map((p) => (
                      <li key={p._id}>
                        <span>{p.name} <span className="ui-cell-muted">· {p.crime}</span></span>
                        <button
                          type="button"
                          className="ui-button ui-button--small"
                          onClick={() => handleRemovePrisoner(cell, p)}
                          disabled={busy === cell._id}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ui-empty">Empty</p>
                )}

                {!full && (
                  <div className="ui-inline-form cell-add">
                    <select
                      className="ui-input"
                      aria-label={`Prisoner to add to cell ${cell.cellNo}`}
                      value={selected[cell._id] ?? ''}
                      onChange={(e) => setSelected({ ...selected, [cell._id]: e.target.value })}
                    >
                      <option value="">Add a prisoner…</option>
                      {candidates.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}{p.cellNumber ? ` (moves from ${p.cellNumber})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="ui-button"
                      onClick={() => handleAddPrisoner(cell)}
                      disabled={!selected[cell._id] || busy === cell._id}
                    >
                      Add
                    </button>
                  </div>
                )}

                <footer className="cell-card-footer">
                  <button
                    type="button"
                    className="ui-link-button ui-link-button--danger"
                    onClick={() => handleDeleteCell(cell)}
                    disabled={busy === cell._id}
                  >
                    Delete cell
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={adding} title="Add a cell" onClose={() => setAdding(false)}>
        <form onSubmit={handleCreate}>
          <Alert tone="error" onDismiss={() => setFormError('')}>{formError}</Alert>
          <div className="ui-form-grid">
            <Field id="cell-no" label="Cell number">
              <input id="cell-no" className="ui-input" placeholder="e.g. A-1" value={formData.cellNo} onChange={(e) => setFormData({ ...formData, cellNo: e.target.value })} required />
            </Field>
            <Field id="cell-capacity" label="Places">
              <input id="cell-capacity" type="number" min="1" className="ui-input" value={formData.capacity} onChange={(e) => setFormData({ ...formData, capacity: e.target.value })} required />
            </Field>
          </div>
          <div className="ui-actions">
            <button type="submit" className="ui-button ui-button--primary" disabled={saving}>{saving ? 'Adding…' : 'Add cell'}</button>
            <button type="button" className="ui-button" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export default CellManager;
