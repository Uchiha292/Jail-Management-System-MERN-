import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { approveTransfer, getPendingTransfers, rejectTransfer } from '../../api/transfers';
import Alert from '../../components/Alert';
import { LoadingRows, PageHeader } from '../../components/ui';
import { formatDay, relativeDay } from '../../lib/dates';

const PendingTransfers = () => {
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    getPendingTransfers()
      .then((data) => setTransfers(data.transfers ?? []))
      .catch(() => setLoadError("Couldn't load pending transfers. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  // Approving or rejecting takes the transfer off this list. If another warden
  // decided it first, the server answers 409: it is no longer pending either.
  const decide = async (transfer, send, verb) => {
    const name = transfer.prisoner?.name ?? 'this prisoner';
    if (!window.confirm(`${verb === 'approve' ? 'Approve' : 'Reject'} the transfer of ${name} to ${transfer.toFacility}?`)) return;
    setError('');
    setNotice('');
    setBusy(transfer._id);
    const remove = () => setTransfers((current) => current.filter((t) => t._id !== transfer._id));
    try {
      await send(transfer._id);
      remove();
      setNotice(`${verb === 'approve' ? 'Approved' : 'Rejected'} the transfer of ${name}.`);
    } catch (err) {
      if (err.response?.status === 409) {
        remove();
        setNotice(err.response.data?.message);
      } else {
        setError(err.response?.data?.message || `Couldn't ${verb} the transfer.`);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="ui-page">
      <PageHeader title="Pending transfers" subtitle="Transfers requested by staff, waiting for a warden's decision.">
        <Link to="/transfers/request" className="ui-button">Request a transfer</Link>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>
      <Alert tone="success" onDismiss={() => setNotice('')}>{notice}</Alert>

      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : transfers.length === 0 ? (
          <p className="ui-empty">No transfers are waiting for a decision.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Prisoner</th>
                  <th>From → To</th>
                  <th>Transfer date</th>
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => (
                  <tr key={t._id}>
                    <td><strong>{t.prisoner?.name ?? 'Deleted prisoner'}</strong>{t.prisoner?.crime && <div className="ui-cell-muted">{t.prisoner.crime}</div>}</td>
                    <td>{t.fromFacility} → {t.toFacility}</td>
                    <td>{formatDay(t.transferDate)}<div className="ui-cell-muted">{relativeDay(t.transferDate)}</div></td>
                    <td>
                      <div className="ui-cell-actions">
                        <button type="button" className="ui-button ui-button--small ui-button--primary" disabled={busy === t._id} onClick={() => decide(t, approveTransfer, 'approve')}>Approve</button>
                        <button type="button" className="ui-button ui-button--small ui-button--danger" disabled={busy === t._id} onClick={() => decide(t, rejectTransfer, 'reject')}>Reject</button>
                      </div>
                    </td>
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

export default PendingTransfers;
