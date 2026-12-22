import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getCells } from '../../api/cells';
import { addPrisoner, deletePrisoner, getPrisonerPage, getPrisoners, updatePrisoner } from '../../api/prisoners';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { Badge, Dialog, Field, LoadingRows, PageHeader } from '../../components/ui';
import { getAuth } from '../../lib/auth';
import { downloadCsv } from '../../lib/csv';
import { dayKey, formatDay, todayUtcKey } from '../../lib/dates';

const PAGE_SIZE = 25;

const EMPTY = { name: '', age: '', crime: '', years: '', months: '', life: false, admittedOn: '', cellNumber: '' };

const AGE_GROUPS = [
  ['under-25', 'Under 25'],
  ['25-44', '25–44'],
  ['45-plus', '45 and over'],
];
const SORTS = [
  ['name', 'Name'],
  ['age', 'Age'],
  ['cell', 'Cell'],
  ['release', 'Release date'],
  ['newest', 'Newest first'],
];

// The list's filters live in the address (?q=…&cell=…&sort=…&page=2), so a
// reload, the back button or a shared link shows the same list.
const FILTER_KEYS = ['q', 'cell', 'ageGroup', 'sort', 'order'];
const readFilters = (params) =>
  Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) ?? '']).filter(([, value]) => value));

const releaseText = (p) => (p.lifeSentence ? 'Life' : p.releaseDate ? formatDay(p.releaseDate) : 'Unknown');

const CSV_COLUMNS = [
  { label: 'Name', value: (p) => p.name },
  { label: 'Age', value: (p) => p.age },
  { label: 'Crime', value: (p) => p.crime },
  { label: 'Sentence', value: (p) => p.sentenceDuration },
  { label: 'Admitted', value: (p) => (p.admittedOn ? dayKey(p.admittedOn) : '') },
  { label: 'Release', value: (p) => (p.lifeSentence ? 'Life' : p.releaseDate ? dayKey(p.releaseDate) : '') },
  { label: 'Cell', value: (p) => p.cellNumber ?? '' },
];

const PrisonerManager = () => {
  // Deleting a prisoner's record is for wardens (the server refuses jailers).
  const canDelete = getAuth().role === 'warden';
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filterKey = JSON.stringify(filters); // changes only when a filter does

  const [result, setResult] = useState(null); // { prisoners, total, page, pages }
  const [cells, setCells] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const toast = useToast();

  // What is typed in the search box; sent to the address (and the server) after a pause.
  const [search, setSearch] = useState(filters.q ?? '');

  // The dialog: null = closed, { prisoner: null } = adding, { prisoner } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.prisoner ?? null;

  // Changes the address: one filter (back to page 1), or the page.
  const setParam = useCallback(
    (key, value) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(key, value);
          else next.delete(key);
          if (key !== 'page') next.delete('page');
          return next;
        },
        { replace: key === 'q' } // typing should not fill the back button's history
      ),
    [setParams]
  );

  useEffect(() => {
    const typed = search.trim();
    if (typed === (filters.q ?? '')) return undefined;
    const timer = setTimeout(() => setParam('q', typed), 300);
    return () => clearTimeout(timer);
  }, [search, filters.q, setParam]);

  // Only the answer to the latest request is shown, if several overlap.
  const latest = useRef(0);
  const load = useCallback(() => {
    const request = ++latest.current;
    return getPrisonerPage(JSON.parse(filterKey), page, PAGE_SIZE)
      .then((data) => {
        if (request !== latest.current) return;
        // Past the last page (e.g. after deleting its only prisoner): go to the last one.
        if (data.page > data.pages) setParam('page', data.pages > 1 ? String(data.pages) : '');
        setResult(data);
        setLoadError('');
      })
      .catch(() => {
        if (request === latest.current) setLoadError("Couldn't load prisoners. Refresh to try again.");
      })
      .finally(() => {
        if (request === latest.current) setLoading(false);
      });
  }, [filterKey, page, setParam]);

  useEffect(() => {
    load();
  }, [load]);

  const reloadCells = () => getCells().then(setCells).catch(() => {});
  useEffect(() => {
    reloadCells();
  }, []);

  const openForm = (prisoner) => {
    setFormError('');
    setFormData(
      prisoner
        ? {
            name: prisoner.name,
            age: prisoner.age,
            crime: prisoner.crime,
            years: prisoner.sentenceMonths ? String(Math.floor(prisoner.sentenceMonths / 12)) : '',
            months: prisoner.sentenceMonths ? String(prisoner.sentenceMonths % 12) : '',
            life: !!prisoner.lifeSentence,
            admittedOn: prisoner.admittedOn ? dayKey(prisoner.admittedOn) : '',
            cellNumber: prisoner.cellNumber ?? '',
          }
        : { ...EMPTY, admittedOn: todayUtcKey() }
    );
    setForm({ prisoner });
  };

  const update = (e) => {
    const { name, type, checked, value } = e.target;
    setFormData({ ...formData, [name]: type === 'checkbox' ? checked : value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const sentenceMonths = Number(formData.years || 0) * 12 + Number(formData.months || 0);
    if (!formData.life && sentenceMonths < 1) {
      setFormError('Enter the sentence in years and months, or tick "Life sentence".');
      return;
    }
    const { years, months, life, ...fields } = formData; // eslint-disable-line no-unused-vars
    const payload = { ...fields, ...(life ? { lifeSentence: true } : { sentenceMonths }) };

    setSaving(true);
    setFormError('');
    try {
      if (editing) await updatePrisoner(editing._id, payload);
      else await addPrisoner(payload);
      setForm(null);
      // The prisoner may now sort onto another page, and occupancy changed.
      load();
      reloadCells();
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
    const putBack = () => load();
    setResult((current) => ({
      ...current,
      total: current.total - 1,
      prisoners: current.prisoners.filter((p) => p._id !== prisoner._id),
    }));
    toast.later({
      message: `Deleted ${prisoner.name}'s record. You can restore it from the Audit log.`,
      run: async () => {
        await deletePrisoner(prisoner._id);
        load(); // brings the next prisoner up from the following page
        reloadCells(); // their cell has a free place now
      },
      undo: putBack,
      failed: (err) => {
        putBack();
        return err.response?.data?.message || "Couldn't delete the prisoner.";
      },
    });
  };

  // Every prisoner matching the filters, not only this page.
  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      downloadCsv('prisoners', await getPrisoners(filters), CSV_COLUMNS);
    } catch {
      setError("Couldn't download the list. Try again.");
    } finally {
      setExporting(false);
    }
  };

  // A cell can be chosen if it has room, or if it is the prisoner's current one.
  const cellOptions = cells.map((c) => {
    const used = c.prisoners?.length ?? 0;
    const current = c.cellNo === (editing?.cellNumber ?? null);
    return { cellNo: c.cellNo, label: `${c.cellNo} (${used}/${c.capacity})`, disabled: used >= c.capacity && !current };
  });

  const filtered = Object.keys(filters).some((key) => key !== 'sort' && key !== 'order');
  const prisoners = result?.prisoners ?? [];
  const total = result?.total ?? 0;
  const first = (page - 1) * PAGE_SIZE + 1;
  const sort = filters.sort ?? 'name';

  return (
    <div className="ui-page ui-page--wide">
      <PageHeader
        title="Prisoners"
        subtitle={loading ? null : filtered ? `${total} match${total === 1 ? 'es' : ''} the filters` : `${total} on record`}
      >
        <button type="button" className="ui-button" disabled={total === 0 || exporting} onClick={handleExport}>
          {exporting ? 'Preparing…' : filtered ? 'Download these as CSV' : 'Download CSV'}
        </button>
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Add prisoner</button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card" aria-busy={loading}>
        <div className="ui-toolbar">
          <input
            type="search"
            className="ui-input ui-search"
            placeholder="Search name, crime or cell"
            aria-label="Search prisoners"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="ui-filters">
            <select className="ui-input" aria-label="Cell" value={filters.cell ?? ''} onChange={(e) => setParam('cell', e.target.value)}>
              <option value="">All cells</option>
              <option value="none">No cell</option>
              {cells.map((c) => <option key={c._id} value={c.cellNo}>Cell {c.cellNo}</option>)}
            </select>
            <select className="ui-input" aria-label="Age group" value={filters.ageGroup ?? ''} onChange={(e) => setParam('ageGroup', e.target.value)}>
              <option value="">All ages</option>
              {AGE_GROUPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select className="ui-input" aria-label="Sort by" value={sort} onChange={(e) => setParam('sort', e.target.value === 'name' ? '' : e.target.value)}>
              {SORTS.map(([value, label]) => <option key={value} value={value}>Sort: {label}</option>)}
            </select>
            {sort !== 'newest' && (
              <button
                type="button"
                className="ui-button"
                onClick={() => setParam('order', filters.order === 'desc' ? '' : 'desc')}
                aria-label={filters.order === 'desc' ? 'Descending; switch to ascending' : 'Ascending; switch to descending'}
                title={filters.order === 'desc' ? 'Descending' : 'Ascending'}
              >
                {filters.order === 'desc' ? '↓' : '↑'}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : prisoners.length === 0 ? (
          <p className="ui-empty">{filtered ? 'No prisoner matches these filters.' : 'No prisoners yet. Add the first one.'}</p>
        ) : (
          <>
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Age</th>
                    <th>Crime</th>
                    <th>Sentence</th>
                    <th>Release</th>
                    <th>Cell</th>
                    <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {prisoners.map((p) => (
                    <tr key={p._id}>
                      <td data-label="Name"><strong>{p.name}</strong></td>
                      <td data-label="Age">{p.age}</td>
                      <td data-label="Crime">{p.crime}</td>
                      <td data-label="Sentence">{p.sentenceDuration}</td>
                      <td data-label="Release" className={p.releaseDate || p.lifeSentence ? undefined : 'ui-cell-muted'}>{releaseText(p)}</td>
                      <td data-label="Cell">{p.cellNumber || <Badge tone="attention">No cell</Badge>}</td>
                      <td>
                        <div className="ui-cell-actions">
                          <button type="button" className="ui-button ui-button--small" onClick={() => openForm(p)}>Edit</button>
                          {canDelete && (
                            <button type="button" className="ui-button ui-button--small ui-button--danger" onClick={() => handleDelete(p)}>Delete</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.pages > 1 && (
              <nav className="ui-pager" aria-label="Pages">
                <span className="ui-cell-muted">
                  {first}–{first + prisoners.length - 1} of {total}
                </span>
                <div className="ui-pager-buttons">
                  <button type="button" className="ui-button" disabled={page <= 1} onClick={() => setParam('page', page > 2 ? String(page - 1) : '')}>
                    Previous
                  </button>
                  <span className="ui-cell-muted" style={{ alignSelf: 'center' }}>Page {page} of {result.pages}</span>
                  <button type="button" className="ui-button" disabled={page >= result.pages} onClick={() => setParam('page', String(page + 1))}>
                    Next
                  </button>
                </div>
              </nav>
            )}
          </>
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
              <input id="prisoner-age" name="age" type="number" min="0" step="1" className="ui-input" value={formData.age} onChange={update} required />
            </Field>
            <Field id="prisoner-admitted" label="Admitted on" hint="The release date counts from this day.">
              <input id="prisoner-admitted" name="admittedOn" type="date" max={todayUtcKey()} className="ui-input" value={formData.admittedOn} onChange={update} required />
            </Field>
            <Field id="prisoner-crime" label="Crime" wide>
              <input id="prisoner-crime" name="crime" className="ui-input" value={formData.crime} onChange={update} required />
            </Field>
            <Field
              id="prisoner-years"
              label="Sentence: years"
              hint={editing && !editing.sentenceMonths && !editing.lifeSentence ? `Recorded as “${editing.sentenceDuration}”. Enter it again in years and months.` : null}
            >
              <input id="prisoner-years" name="years" type="number" min="0" step="1" className="ui-input" value={formData.years} onChange={update} disabled={formData.life} />
            </Field>
            <Field id="prisoner-months" label="and months">
              <input id="prisoner-months" name="months" type="number" min="0" max="11" step="1" className="ui-input" value={formData.months} onChange={update} disabled={formData.life} />
            </Field>
            <div className="ui-field ui-field--wide">
              <label className="ui-check">
                <input type="checkbox" name="life" checked={formData.life} onChange={update} />
                Life sentence (no release date)
              </label>
            </div>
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
