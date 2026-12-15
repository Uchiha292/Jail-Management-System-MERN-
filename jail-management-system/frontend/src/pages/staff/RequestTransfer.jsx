import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPrisoners } from '../../api/prisoners';
import { getPendingTransfers, getTransferHistory, requestTransfer } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, LoadingRows } from '../../components/ui';
import PrisonerPicker from '../../components/PrisonerPicker';
import { getAuth } from '../../lib/auth';
import { formatDay, todayKey } from '../../lib/dates';

const EMPTY_FORM = { prisonerId: '', fromFacility: '', toFacility: '', transferDate: '' };

// Jailers and wardens ask for a prisoner to be moved to another facility.
// The request waits as Pending until a warden approves or rejects it.
const RequestTransfer = () => {
  const isWarden = getAuth().role === 'warden';
  const [prisoners, setPrisoners] = useState([]);
  const [pending, setPending] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([getPrisoners(), getPendingTransfers(), getTransferHistory()])
      .then(([allPrisoners, pendingData, historyData]) => {
        setPrisoners(allPrisoners);
        setPending(pendingData.transfers ?? []);
        setHistory(historyData.transfers ?? []);
      })
      .catch(() => setLoadError("Couldn't load prisoners and transfers. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  // A prisoner may have only one pending transfer, so those are not offered.
  const pendingIds = new Set(pending.map((t) => t.prisoner?._id));
  const available = prisoners.filter((p) => !pendingIds.has(p._id));

  // Facility names used before, offered as suggestions so spellings stay consistent.
  const facilities = [...new Set(history.flatMap((t) => [t.fromFacility, t.toFacility]))].filter(Boolean).sort();

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const handlePrisoner = (prisonerId) => {
    // Where the prisoner was last sent is where they are now, if they were ever transferred.
    const lastMove = history.find((t) => t.prisoner?._id === prisonerId && t.status === 'Approved');
    setForm((current) => ({
      ...current,
      prisonerId,
      fromFacility: prisonerId && lastMove ? lastMove.toFacility : current.fromFacility,
    }));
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
      setPending((current) => [transfer, ...current]);
      setSuccess(`Transfer requested for ${transfer.prisoner?.name ?? 'the prisoner'}. A warden will approve or reject it.`);
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't request the transfer. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="ui-page">
        <span className="skeleton skeleton-line" style={{ width: 220, height: '1.6rem', marginBottom: 24 }} />
        <div className="ui-card"><LoadingRows rows={5} /></div>
      </div>
    );
  }

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Request a transfer</h1>
          <p className="ui-page-subtitle">Ask for a prisoner to be moved to another facility. A warden approves or rejects each request.</p>
        </div>
      </header>

      <Alert tone="error">{loadError}</Alert>

      <form className="ui-card" onSubmit={handleSubmit}>
        <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>
        <Alert tone="success" onDismiss={() => setSuccess('')}>{success}</Alert>

        <div className="ui-form-grid">
          <div className="ui-field ui-field--wide">
            <label className="ui-label" htmlFor="transfer-prisoner">Prisoner</label>
            <PrisonerPicker
              id="transfer-prisoner"
              prisoners={available}
              value={form.prisonerId}
              onChange={handlePrisoner}
              required
              disabled={!!loadError}
            />
            {pendingIds.size > 0 && (
              <p className="ui-hint">Prisoners who already have a pending transfer are not listed.</p>
            )}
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
              min={todayKey()}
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
          <button type="submit" className="ui-button ui-button--primary" disabled={saving || !!loadError}>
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
        {pending.length === 0 ? (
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
      </section>
    </div>
  );
};

export default RequestTransfer;
