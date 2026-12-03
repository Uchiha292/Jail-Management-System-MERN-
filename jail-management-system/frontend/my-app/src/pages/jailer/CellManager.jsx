// pages/CellManager.jsx
import { useState, useEffect } from 'react';
import { getCells, addCell, deleteCell, addPrisonerToCell, removePrisonerFromCell } from '../../api/cells';
import { getPrisoners } from '../../api/prisoners';
import ActionError from '../../components/ActionError';
import '../../styles/CellManager.css';

const CellManager = () => {
  const [cells, setCells] = useState([]);
  const [prisoners, setPrisoners] = useState([]); // For assigning prisoners
  // Loading the page: only a failure here replaces the page.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // A failed action (e.g. "Cell A-1 is full") is shown on the page, which stays usable.
  const [actionError, setActionError] = useState(null);
  const [saving, setSaving] = useState(false);

  // Add Cell form
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState({ cellNo: '', capacity: '' });

  // The prisoner picked in each cell's "add" dropdown, by cell ID
  const [selectedPrisoner, setSelectedPrisoner] = useState({});

  // Fetch cells and prisoners on component mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [allCells, allPrisoners] = await Promise.all([getCells(), getPrisoners()]);
        setCells(allCells);
        setPrisoners(allPrisoners);
      } catch (err) {
        setLoadError('Failed to fetch data.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAddCellClick = () => {
    setActionError(null);
    setFormData({ cellNo: '', capacity: '' });
    setIsFormOpen(true);
  };

  const handleDeleteCellClick = async (id) => {
    if (window.confirm('Are you sure you want to delete this cell?')) {
      setActionError(null);
      try {
        await deleteCell(id);
        setCells(cells.filter(c => c._id !== id));
      } catch (err) {
        setActionError(err.response?.data?.message || 'Failed to delete cell.'); // e.g. cell still holds prisoners
        console.error(err);
      }
    }
  };

  const handleAddPrisonerToCell = async (cellId) => {
    const prisonerId = selectedPrisoner[cellId];
    if (!prisonerId) {
      setActionError('Please select a prisoner.');
      return;
    }
    setActionError(null);
    try {
      await addPrisonerToCell(cellId, prisonerId);
      // Reload every cell: the prisoner may have been moved out of another one.
      setCells(await getCells());
      setSelectedPrisoner({ ...selectedPrisoner, [cellId]: '' });
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to add prisoner to cell.'); // e.g. "Cell A-1 is full"
      console.error(err);
    }
  };

  const handleRemovePrisonerFromCell = async (cellId, prisonerId) => {
    if (window.confirm('Are you sure you want to remove this prisoner from the cell?')) {
      setActionError(null);
      try {
        const { GivenCell: updatedCell } = await removePrisonerFromCell(cellId, prisonerId);
        setCells(cells.map(c => c._id === cellId ? updatedCell : c));
      } catch (err) {
        setActionError(err.response?.data?.message || 'Failed to remove prisoner from cell.');
        console.error(err);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setActionError(null);

    try {
      // Add new cell
      setCells([...cells, await addCell(formData)]);
      setIsFormOpen(false);
    } catch (err) {
      // The form stays open with what was typed, e.g. after "Cell A-1 already exists"
      setActionError(err.response?.data?.message || 'Failed to add cell.');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setIsFormOpen(false);
    setActionError(null);
  };

  if (loading) return <div>Loading cells...</div>;
  if (loadError) return <div>Error: {loadError}</div>;

  return (
    <div className="cell-manager">
      <h1>Cell Management</h1>
      <button onClick={handleAddCellClick} className="btn btn-primary">Add Cell</button>
      {!isFormOpen && <ActionError message={actionError} onDismiss={() => setActionError(null)} />}

      {isFormOpen && (
        <div className="form-overlay">
          <form onSubmit={handleSubmit} className="cell-form">
            <h2>Add New Cell</h2>
            <ActionError message={actionError} onDismiss={() => setActionError(null)} />
            <input
              type="text"
              name="cellNo"
              placeholder="Cell Number"
              value={formData.cellNo}
              onChange={handleInputChange}
              required
            />
            <input
              type="number"
              name="capacity"
              placeholder="Capacity"
              value={formData.capacity}
              onChange={handleInputChange}
              required
            />
            <div className="form-buttons">
              <button type="submit" className="btn btn-success" disabled={saving}>{saving ? 'Saving...' : 'Add Cell'}</button>
              <button type="button" onClick={handleCancel} className="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="cell-list">
        {cells.map(cell => (
          <div key={cell._id} className="cell-card">
            <h3>Cell {cell.cellNo}</h3>
            <p>Capacity: {cell.capacity}</p>
            <p>Occupants: {cell.prisoners?.length || 0} / {cell.capacity}</p>
            <div className="cell-prisoners">
              <h4>Occupants:</h4>
              <ul>
                {cell.prisoners?.map(p => (
                  <li key={p._id}>
                    {p.name} ({p.crime})
                    <button onClick={() => handleRemovePrisonerFromCell(cell._id, p._id)} className="btn btn-danger btn-sm">Remove</button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="cell-actions">
              <select
                value={selectedPrisoner[cell._id] ?? ''}
                onChange={(e) => setSelectedPrisoner({ ...selectedPrisoner, [cell._id]: e.target.value })}
              >
                <option value="">Select Prisoner to Add</option>
                {prisoners.filter(p => !cell.prisoners?.some(cp => cp._id === p._id)).map(p => ( // Filter out prisoners already in this cell
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
              <button onClick={() => handleAddPrisonerToCell(cell._id)} className="btn btn-success btn-sm">Add to Cell</button>
              <button onClick={() => handleDeleteCellClick(cell._id)} className="btn btn-danger btn-sm">Delete Cell</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CellManager;