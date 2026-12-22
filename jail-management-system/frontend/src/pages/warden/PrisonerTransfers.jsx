import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getPrisoner } from '../../api/prisoners';
import { getPrisonerTransferHistory } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, LoadingRows, Pager } from '../../components/ui';
import PrisonerPicker from '../../components/PrisonerPicker';
import { formatDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

const LOOKUP_PATH = '/warden/manage-transfers/prisoner';
const NO_PRISONER = () => Promise.resolve({ data: [], pagination: null });

// One prisoner's transfers. The prisoner is picked by searching and kept in
// the address (…/prisoner/<id>), so a lookup can be bookmarked or shared.
const PrisonerTransfers = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();

  // The prisoner the address names, for their name (a bookmark has only the ID).
  const [prisoner, setPrisoner] = useState(null);
  useEffect(() => {
    if (!id || prisoner?._id === id) return undefined;
    let cancelled = false;
    getPrisoner(id)
      .then((found) => !cancelled && setPrisoner(found))
      .catch(() => !cancelled && setPrisoner(null));
    return () => {
      cancelled = true;
    };
  }, [id, prisoner]);

  const history = usePagedList(id ? (paging) => getPrisonerTransferHistory(id, paging) : NO_PRISONER, { id });
  const transfers = history.items;
  const known = prisoner?._id === id ? prisoner : null;

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Prisoner transfer history</h1>
          <p className="ui-page-subtitle">Every transfer requested for one prisoner, newest first.</p>
        </div>
      </header>

      <div className="ui-card">
        <div className="ui-field" style={{ marginBottom: 0 }}>
          <label className="ui-label" htmlFor="history-prisoner">Prisoner</label>
          <PrisonerPicker
            id="history-prisoner"
            value={id}
            initial={known}
            onChange={(pickedId, picked) => {
              if (!pickedId) return;
              setPrisoner(picked);
              navigate(`${LOOKUP_PATH}/${pickedId}`);
            }}
          />
        </div>
      </div>

      {id && (
        <section className="ui-card">
          <h2 className="ui-card-title">{known ? known.name : 'Transfers'}</h2>
          {history.loading && transfers.length === 0 ? (
            <LoadingRows rows={3} />
          ) : history.error ? (
            <Alert tone="error">Couldn&apos;t load this prisoner&apos;s transfers. Refresh to try again.</Alert>
          ) : transfers.length === 0 ? (
            <p className="ui-empty">No transfers have been requested for this prisoner.</p>
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>From → To</th>
                    <th>Transfer date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {transfers.map((t) => (
                    <tr key={t._id}>
                      <td data-label="From → To">{t.fromFacility} → {t.toFacility}</td>
                      <td data-label="Transfer date">{formatDay(t.transferDate)}</td>
                      <td data-label="Status"><Badge>{t.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager pagination={history.pagination} shown={transfers.length} onPage={history.setPage} disabled={history.loading} />
        </section>
      )}
    </div>
  );
};

export default PrisonerTransfers;
