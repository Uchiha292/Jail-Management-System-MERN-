import { useEffect, useState } from 'react';
import { addCell, addPrisonerToCell, deleteCell, getCells, removePrisonerFromCell, updateCellCapacity } from '../../api/cells';
import { getDashboard } from '../../api/dashboard';
import Alert from '../../components/Alert';
import PrisonerPicker from '../../components/PrisonerPicker';
import { useToast } from '../../components/Toasts';
import { Badge, Dialog, Field, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { usePagedList } from '../../lib/usePagedList';

const byCellNo = (a, b) => String(a.cellNo).localeCompare(String(b.cellNo), undefined, { numeric: true });

const CellManager = () => {
  // One page of cells, in number order (the server sorts them).
  const list = usePagedList(getCells, {}, { limit: 12 });
  const { items: cells, setItems: setCells } = list;
  // Every cell's places, counted by the server: { cellCount, capacity, occupied }.
  const [totals, setTotals] = useState(null);
  // A failed action (e.g. "Cell A-1 is full") shows above the cells, which stay usable.
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id of the cell an action is running on
  const toast = useToast();

  const [adding, setAdding] = useState(false);
  const [formData, setFormData] = useState({ cellNo: '', capacity: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Changing a cell's number of places: the cell, and the number typed
  const [resizing, setResizing] = useState(null);
  const [newCapacity, setNewCapacity] = useState('');
  const [resizeError, setResizeError] = useState('');

  // The prisoner picked in each cell's "add" dropdown, by cell ID
  const [selected, setSelected] = useState({});

  const loadTotals = () =>
    getDashboard()
      .then((summary) => setTotals(summary.cells))
      .catch(() => setTotals(null));
  const reload = () => Promise.all([list.reload(), loadTotals()]);

  useEffect(() => {
    loadTotals();
  }, []);

  const run = async (cellId, action, failMessage) => {
    setError('');
    setBusy(cellId);
    try {
      // Send removals still waiting for Undo first, so the reload below shows them.
      await toast.flush();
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

  // Removing a prisoner or deleting a cell shows at once and is sent to the
  // server unless undone. If the server refuses, reload to show how things are.
  const later = ({ message, apply, putBack, send, failMessage }) => {
    setError('');
    apply();
    toast.later({
      message,
      run: async () => {
        await send();
        await reload();
      },
      undo: putBack,
      failed: (err) => {
        reload().catch(() => {});
        return err.response?.data?.message || failMessage;
      },
    });
  };

  const changeOccupants = (cellId, change) =>
    setCells((current) => current.map((c) => (c._id === cellId ? { ...c, prisoners: change(c.prisoners ?? []) } : c)));

  const handleRemovePrisoner = (cell, prisoner) =>
    later({
      message: `Took ${prisoner.name} out of cell ${cell.cellNo}.`,
      apply: () => changeOccupants(cell._id, (list) => list.filter((p) => p._id !== prisoner._id)),
      putBack: () => changeOccupants(cell._id, (list) => [...list, prisoner]),
      send: () => removePrisonerFromCell(cell._id, prisoner._id),
      failMessage: "Couldn't remove the prisoner.",
    });

  const handleDeleteCell = (cell) =>
    later({
      message: `Deleted cell ${cell.cellNo}.`,
      apply: () => setCells((current) => current.filter((c) => c._id !== cell._id)),
      putBack: () => setCells((current) => [...current, cell]),
      send: () => deleteCell(cell._id),
      failMessage: "Couldn't delete the cell.",
    });

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      await addCell(formData);
      setAdding(false);
      reload(); // it may sort onto another page
    } catch (err) {
      setFormError(err.response?.data?.message || "Couldn't add the cell."); // e.g. "Cell A-1 already exists"
    } finally {
      setSaving(false);
    }
  };

  const openResize = (cell) => {
    setResizeError('');
    setNewCapacity(String(cell.capacity));
    setResizing(cell);
  };

  const handleResize = async (e) => {
    e.preventDefault();
    setSaving(true);
    setResizeError('');
    try {
      const updated = await updateCellCapacity(resizing._id, Number(newCapacity));
      setCells((current) => current.map((c) => (c._id === updated._id ? updated : c)));
      setResizing(null);
      loadTotals();
    } catch (err) {
      setResizeError(err.response?.data?.message || "Couldn't change the number of places."); // e.g. "cannot go below 2"
    } finally {
      setSaving(false);
    }
  };

  const loading = list.loading && cells.length === 0;

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader
        title="Cells"
        subtitle={totals ? `${totals.cellCount} cells · ${totals.occupied} of ${totals.capacity} places used` : null}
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
      ) : list.error ? (
        <Alert tone="error">Couldn&apos;t load cells. Refresh to try again.</Alert>
      ) : cells.length === 0 ? (
        <div className="ui-card"><p className="ui-empty">No cells yet. Add the first one.</p></div>
      ) : (
        <div className="ui-card-grid">
          {[...cells].sort(byCellNo).map((cell) => {
            const occupants = cell.prisoners ?? [];
            const full = occupants.length >= cell.capacity;
            const percent = Math.min((occupants.length / cell.capacity) * 100, 100);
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
                    <label className="visually-hidden" htmlFor={`add-to-${cell._id}`}>Prisoner to add to cell {cell.cellNo}</label>
                    <PrisonerPicker
                      id={`add-to-${cell._id}`}
                      placeholder="Add a prisoner…"
                      value={selected[cell._id] ?? ''}
                      exclude={(p) => occupants.some((o) => o._id === p._id)}
                      onChange={(prisonerId) => setSelected((current) => ({ ...current, [cell._id]: prisonerId }))}
                    />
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
                    className="ui-link-button"
                    onClick={() => openResize(cell)}
                    disabled={busy === cell._id}
                  >
                    Change places
                  </button>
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
      <Pager pagination={list.pagination} shown={cells.length} onPage={list.setPage} disabled={list.loading} />

      <Dialog open={!!resizing} title={`Places in cell ${resizing?.cellNo ?? ''}`} onClose={() => setResizing(null)}>
        <form onSubmit={handleResize}>
          <Alert tone="error" onDismiss={() => setResizeError('')}>{resizeError}</Alert>
          <Field
            id="cell-new-capacity"
            label="Places"
            hint={resizing?.prisoners?.length ? `It holds ${resizing.prisoners.length} now, so at least ${resizing.prisoners.length}.` : null}
          >
            <input
              id="cell-new-capacity"
              type="number"
              min={Math.max(1, resizing?.prisoners?.length ?? 0)}
              step="1"
              className="ui-input"
              value={newCapacity}
              onChange={(e) => setNewCapacity(e.target.value)}
              required
            />
          </Field>
          <div className="ui-actions">
            <button type="submit" className="ui-button ui-button--primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="ui-button" onClick={() => setResizing(null)}>Cancel</button>
          </div>
        </form>
      </Dialog>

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
