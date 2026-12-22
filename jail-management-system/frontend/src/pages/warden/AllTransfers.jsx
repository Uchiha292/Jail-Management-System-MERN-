import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getTransferHistory } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, DownloadAllCsv, LoadingRows, Pager } from '../../components/ui';
import { dayKey, formatDay } from '../../lib/dates';
import { usePagedList } from '../../lib/usePagedList';

// Every transfer ever requested, newest first. A prisoner's name opens their own history.
const AllTransferHistory = () => {
  const list = usePagedList(getTransferHistory, {}, { limit: 25 });
  const transfers = list.items;
  const [csvError, setCsvError] = useState('');

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Transfer history</h1>
          <p className="ui-page-subtitle">All transfer requests, newest first.</p>
        </div>
        <div className="ui-header-actions">
          <DownloadAllCsv
            name="transfers"
            fetchPage={getTransferHistory}
            disabled={!list.pagination?.total}
            onError={setCsvError}
            columns={[
              { label: 'Prisoner', value: (t) => t.prisoner?.name ?? 'Deleted prisoner' },
              { label: 'From', value: (t) => t.fromFacility },
              { label: 'To', value: (t) => t.toFacility },
              { label: 'Transfer date', value: (t) => dayKey(t.transferDate) },
              { label: 'Status', value: (t) => t.status },
            ]}
          />
          <Link to="/transfers/request" className="ui-button ui-button--primary">Request a transfer</Link>
        </div>
      </header>

      <Alert tone="error" onDismiss={() => setCsvError('')}>{csvError}</Alert>

      <section className="ui-card">
        {list.loading && transfers.length === 0 ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load the transfer history. Refresh to try again.</Alert>
        ) : transfers.length === 0 ? (
          <p className="ui-empty">No transfers have been requested yet.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Prisoner</th>
                  <th>From → To</th>
                  <th>Transfer date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => (
                  <tr key={t._id}>
                    <td data-label="Prisoner">
                      {t.prisoner ? (
                        <Link to={`/warden/manage-transfers/prisoner/${t.prisoner._id}`}>{t.prisoner.name}</Link>
                      ) : (
                        'Deleted prisoner'
                      )}
                    </td>
                    <td data-label="From → To">{t.fromFacility} → {t.toFacility}</td>
                    <td data-label="Transfer date">{formatDay(t.transferDate)}</td>
                    <td data-label="Status"><Badge>{t.status}</Badge></td>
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

export default AllTransferHistory;
