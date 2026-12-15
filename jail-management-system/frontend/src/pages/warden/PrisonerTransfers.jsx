import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getPrisoners } from '../../api/prisoners';
import { getPrisonerTransferHistory } from '../../api/transfers';
import Alert from '../../components/Alert';
import { Badge, LoadingRows } from '../../components/ui';
import PrisonerPicker from '../../components/PrisonerPicker';
import { formatDay } from '../../lib/dates';

const LOOKUP_PATH = '/warden/manage-transfers/prisoner';

// One prisoner's transfers. The prisoner is picked from the list and kept in
// the address (…/prisoner/<id>), so a lookup can be bookmarked or shared.
const PrisonerTransfers = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();

  const [prisoners, setPrisoners] = useState([]);
  const [prisonersError, setPrisonersError] = useState('');
  // The transfers loaded for `forId`; while forId !== id, the new ones are loading.
  const [result, setResult] = useState({ forId: '', transfers: [], error: '' });

  useEffect(() => {
    getPrisoners()
      .then(setPrisoners)
      .catch(() => setPrisonersError("Couldn't load the prisoner list. Refresh to try again."));
  }, []);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getPrisonerTransferHistory(id)
      .then((data) => !cancelled && setResult({ forId: id, transfers: data.transfers ?? [], error: '' }))
      .catch((err) =>
        !cancelled &&
        setResult({ forId: id, transfers: [], error: err.response?.data?.message || "Couldn't load this prisoner's transfers." })
      );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const prisoner = prisoners.find((p) => p._id === id);
  const loading = id && result.forId !== id;

  return (
    <div className="ui-page">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Prisoner transfer history</h1>
          <p className="ui-page-subtitle">Every transfer requested for one prisoner, newest first.</p>
        </div>
      </header>

      <Alert tone="error">{prisonersError}</Alert>

      <div className="ui-card">
        <div className="ui-field" style={{ marginBottom: 0 }}>
          <label className="ui-label" htmlFor="history-prisoner">Prisoner</label>
          <PrisonerPicker
            id="history-prisoner"
            prisoners={prisoners}
            value={id}
            onChange={(picked) => picked && navigate(`${LOOKUP_PATH}/${picked}`)}
          />
        </div>
      </div>

      {id && (
        <section className="ui-card">
          <h2 className="ui-card-title">{prisoner ? prisoner.name : 'Transfers'}</h2>
          {loading ? (
            <LoadingRows rows={3} />
          ) : result.error ? (
            <Alert tone="error">{result.error}</Alert>
          ) : result.transfers.length === 0 ? (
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
                  {result.transfers.map((t) => (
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
        </section>
      )}
    </div>
  );
};

export default PrisonerTransfers;
