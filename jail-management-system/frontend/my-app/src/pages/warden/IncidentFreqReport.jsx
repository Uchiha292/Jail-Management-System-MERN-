import { useEffect, useState } from 'react';
import { getIncidentFrequencyReport } from '../../api/reports';
import Alert from '../../components/Alert';
import { BarCell, LoadingRows, PageHeader } from '../../components/ui';

// How many incidents each prisoner has been involved in, most first.
const IncidentFreqReport = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getIncidentFrequencyReport()
      .then((report) => setRows([...(report.data ?? [])].sort((a, b) => b.incidentCount - a.incidentCount)))
      .catch(() => setError("Couldn't load the report. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const max = Math.max(0, ...rows.map((r) => r.incidentCount));
  const total = rows.reduce((sum, r) => sum + r.incidentCount, 0);

  return (
    <div className="ui-page">
      <PageHeader
        title="Incident frequency"
        subtitle={loading || error ? 'Incidents per prisoner, most first.' : `${total} incidents across ${rows.length} prisoners, most first.`}
      />
      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <Alert tone="error">{error}</Alert>
        ) : rows.length === 0 ? (
          <p className="ui-empty">No incidents recorded.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Prisoner</th>
                  <th>Incidents</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.prisonerId}>
                    <td>{r.prisonerName}</td>
                    <td style={{ width: '60%' }}><BarCell value={r.incidentCount} max={max} /></td>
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

export default IncidentFreqReport;
