import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTransferHistory } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge } from '../../components/Dashboard';
import { formatDay } from '../../lib/dates';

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
        <Link to="/transfers/request" className="ui-button ui-button--primary">Request a transfer</Link>
      </header>

      <section className="ui-card">
        {loading ? (
          <p className="ui-empty">Loading…</p>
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
                    <td>
                      {t.prisoner ? (
                        <Link to={`/warden/manage-transfers/prisoner/${t.prisoner._id}`}>{t.prisoner.name}</Link>
                      ) : (
                        'Deleted prisoner'
                      )}
                    </td>
                    <td>{t.fromFacility} → {t.toFacility}</td>
                    <td>{formatDay(t.transferDate)}</td>
                    <td><Badge>{t.status}</Badge></td>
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
