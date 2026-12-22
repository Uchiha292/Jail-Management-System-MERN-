import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getFacilities, getPendingTransfers, getPrisonerTransferHistory, requestTransfer } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, Pager } from '../../components/ui';
import PrisonerPicker from '../../components/PrisonerPicker';
import { getAuth } from '../../lib/auth';
import { formatDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

const EMPTY_FORM = { prisonerId: '', fromFacility: '', toFacility: '', transferDate: '' };

// Jailers and wardens ask for a prisoner to be moved to another facility.
// The request waits as Pending until a warden approves or rejects it.
const RequestTransfer = () => {
  const isWarden = getAuth().role === 'warden';
  // Transfers waiting for a decision, a page at a time.
  const pendingList = usePagedList(getPendingTransfers);
  const pending = pendingList.items;
  // Facility names used before, offered as suggestions so spellings stay consistent.
  const [facilities, setFacilities] = useState([]);
  // A note about the picked prisoner, e.g. that they already have a pending transfer.
  const [prisonerNote, setPrisonerNote] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [picker, setPicker] = useState(0); // changed to empty the picker after a request
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    getFacilities()
      .then(({ data }) => setFacilities(data))
      .catch(() => {});
  }, []);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Only the latest pick's lookups count.
  const picked = useRef('');
  const handlePrisoner = (prisonerId) => {
    picked.current = prisonerId;
    setPrisonerNote('');
    setForm((current) => ({ ...current, prisonerId }));
    if (!prisonerId) return;
    // A prisoner may have only one pending transfer (the server refuses a
    // second). Where they were last sent is where they are now, if anywhere.
    Promise.all([
      getPrisonerTransferHistory(prisonerId, { status: 'Pending', limit: 1 }),
      getPrisonerTransferHistory(prisonerId, { status: 'Approved', limit: 1 }),
    ])
      .then(([waiting, approved]) => {
        if (picked.current !== prisonerId) return;
        const open = waiting.data[0];
        if (open) setPrisonerNote(`This prisoner already has a transfer waiting for a decision (${open.fromFacility} → ${open.toFacility}).`);
        const lastMove = approved.data[0];
        if (lastMove) setForm((current) => ({ ...current, fromFacility: lastMove.toFacility }));
      })
      .catch(() => {});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.prisonerId) {
      setError('Choose a prisoner from the list.');
      return;
    }
    setSaving(true);
    try {
      const { transfer } = await requestTransfer(form);
      setSuccess(`Transfer requested for ${transfer.prisoner?.name ?? 'the prisoner'}. A warden will approve or reject it.`);
      setForm(EMPTY_FORM);
      setPrisonerNote('');
      setPicker((n) => n + 1);
      pendingList.reload();
      if (![transfer.fromFacility, transfer.toFacility].every((name) => facilities.includes(name))) {
        getFacilities().then(({ data }) => setFacilities(data)).catch(() => {});
      }
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't request the transfer. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Request a transfer</h1>
          <p className="ui-page-subtitle">Ask for a prisoner to be moved to another facility. A warden approves or rejects each request.</p>
        </div>
      </header>

      <form className="ui-card" onSubmit={handleSubmit}>
        <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>
        <Alert tone="success" onDismiss={() => setSuccess('')}>{success}</Alert>

        <div className="ui-form-grid">
          <div className="ui-field ui-field--wide">
            <label className="ui-label" htmlFor="transfer-prisoner">Prisoner</label>
            <PrisonerPicker
              key={picker}
              id="transfer-prisoner"
              value={form.prisonerId}
              onChange={handlePrisoner}
              required
            />
            {prisonerNote && <p className="ui-hint ui-text-danger">{prisonerNote}</p>}
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="transfer-from">From facility</label>
            <input
              id="transfer-from"
              className="ui-input"
              list="known-facilities"
              value={form.fromFacility}
              onChange={(e) => update('fromFacility', e.target.value)}
              placeholder="e.g. Adiala Jail"
              required
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="transfer-to">To facility</label>
            <input
              id="transfer-to"
              className="ui-input"
              list="known-facilities"
              value={form.toFacility}
              onChange={(e) => update('toFacility', e.target.value)}
              placeholder="e.g. Central Jail Lahore"
              required
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="transfer-date">Transfer date</label>
            <input
              id="transfer-date"
              type="date"
              className="ui-input"
              value={form.transferDate}
              onChange={(e) => update('transferDate', e.target.value)}
              required
            />
          </div>
        </div>

        <datalist id="known-facilities">
          {facilities.map((name) => <option key={name} value={name} />)}
        </datalist>

        <div className="ui-actions">
          <button type="submit" className="ui-button ui-button--primary" disabled={saving}>
            {saving ? 'Requesting…' : 'Request transfer'}
          </button>
        </div>
      </form>

      <section className="ui-card">
        <div className="ui-card-header">
          <h2 className="ui-card-title">Waiting for a decision</h2>
          {isWarden && pending.length > 0 && (
            <Link to="/warden/manage-transfers/pending" className="ui-button ui-button--small">Decide transfers</Link>
          )}
        </div>
        {pendingList.loading && pending.length === 0 ? (
          <p className="ui-empty">Loading…</p>
        ) : pendingList.error ? (
          <Alert tone="error">Couldn&apos;t load the transfers waiting for a decision. Refresh to try again.</Alert>
        ) : pending.length === 0 ? (
          <p className="ui-empty">No transfers are waiting for a decision.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Prisoner</th>
                  <th>From → To</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((t) => (
                  <tr key={t._id}>
                    <td data-label="Prisoner">{t.prisoner?.name ?? 'Deleted prisoner'}</td>
                    <td data-label="From → To">{t.fromFacility} → {t.toFacility}</td>
                    <td data-label="Date">{formatDay(t.transferDate)}</td>
                    <td data-label="Status"><Badge>{t.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pagination={pendingList.pagination} shown={pending.length} onPage={pendingList.setPage} disabled={pendingList.loading} />
      </section>
    </div>
  );
};

export default RequestTransfer;
