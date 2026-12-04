import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTransferHistory } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, DownloadCsv, LoadingRows } from '../../components/ui';
import { dayKey, formatDay } from '../../lib/dates';

// Every transfer ever requested, newest first. A prisoner's name opens their own history.
const AllTransferHistory = () => {
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getTransferHistory()
      .then((data) => setTransfers(data.transfers ?? []))
      .catch(() => setError("Couldn't load the transfer history. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Transfer history</h1>
          <p className="ui-page-subtitle">All transfer requests, newest first.</p>
        </div>
        <div className="ui-header-actions">
          <DownloadCsv
            name="transfers"
            rows={transfers}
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

      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <Alert tone="error">{error}</Alert>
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
      </section>
    </div>
  );
};

export default AllTransferHistory;
