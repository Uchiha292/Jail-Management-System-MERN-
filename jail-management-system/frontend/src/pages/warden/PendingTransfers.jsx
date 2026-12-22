import { Link } from 'react-router-dom';
import { approveTransfer, getPendingTransfers, rejectTransfer } from '../../api/transfers';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { LoadingRows, PageHeader, Pager } from '../../components/ui';
import { formatDay, relativeDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

const PendingTransfers = () => {
  const list = usePagedList(getPendingTransfers, {}, { limit: 25 });
  const { items: transfers, setItems: setTransfers, reload } = list;
  const toast = useToast();

  // Approving or rejecting takes the transfer off this list at once; the
  // decision is sent unless undone. If another warden decided it first, the
  // server answers 409: it is no longer pending either, so it stays off.
  const decide = (transfer, send, verb) => {
    const name = transfer.prisoner?.name ?? 'this prisoner';
    const index = transfers.findIndex((t) => t._id === transfer._id);
    const putBack = () => setTransfers((current) => [...current.slice(0, index), transfer, ...current.slice(index)]);
    setTransfers((current) => current.filter((t) => t._id !== transfer._id));
    toast.later({
      message: `${verb === 'approve' ? 'Approved' : 'Rejected'} the transfer of ${name} to ${transfer.toFacility}.`,
      run: async () => {
        const result = await send(transfer._id);
        // Visits are not possible from the transfer day on: the server denies
        // pending ones and cancels approved ones.
        const visits = (n, kind, done) => `${n} ${kind} visit${n === 1 ? '' : 's'} ${n === 1 ? 'was' : 'were'} ${done}`;
        const parts = [];
        if (result?.visitsDenied > 0) parts.push(visits(result.visitsDenied, 'pending', 'denied'));
        if (result?.visitsCancelled > 0) parts.push(visits(result.visitsCancelled, 'approved', 'cancelled'));
        if (parts.length) toast.show(`${parts.join(' and ')}: ${name} leaves on the transfer day.`);
        reload(); // brings the next transfer up from the following page
      },
      undo: putBack,
      failed: (err) => {
        if (err.response?.status === 409) {
          toast.show(err.response.data?.message || 'Another warden already decided this transfer.');
          reload();
          return false;
        }
        putBack();
        return err.response?.data?.message || `Couldn't ${verb} the transfer.`;
      },
    });
  };

  return (
    <div className="ui-page">
      <PageHeader title="Pending transfers" subtitle="Transfers requested by staff, waiting for a warden's decision.">
        <Link to="/transfers/request" className="ui-button">Request a transfer</Link>
      </PageHeader>

      <section className="ui-card">
        {list.loading && transfers.length === 0 ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load pending transfers. Refresh to try again.</Alert>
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
                    <td data-label="Prisoner"><strong>{t.prisoner?.name ?? 'Deleted prisoner'}</strong>{t.prisoner?.crime && <div className="ui-cell-muted">{t.prisoner.crime}</div>}</td>
                    <td data-label="From → To">{t.fromFacility} → {t.toFacility}</td>
                    <td data-label="Transfer date">{formatDay(t.transferDate)}<div className="ui-cell-muted">{relativeDay(t.transferDate)}</div></td>
                    <td>
                      <div className="ui-cell-actions">
                        <button type="button" className="ui-button ui-button--small ui-button--primary" onClick={() => decide(t, approveTransfer, 'approve')}>Approve</button>
                        <button type="button" className="ui-button ui-button--small ui-button--danger" onClick={() => decide(t, rejectTransfer, 'reject')}>Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pagination={list.pagination} shown={transfers.length} onPage={list.setPage} disabled={list.loading} />
      </section>
    </div>
  );
};

export default PendingTransfers;
