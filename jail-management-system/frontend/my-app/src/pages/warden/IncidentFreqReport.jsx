import { useEffect, useState } from 'react';
import { getIncidents } from '../../api/incidents';
import { getIncidentFrequencyReport } from '../../api/reports';
import Alert from '../../components/Alert';
import { BarCell, DownloadCsv, LoadingRows, PageHeader } from '../../components/ui';

const MONTHS_SHOWN = 12;

// Incidents in each of the last 12 months (in the user's time zone), oldest first.
const countByMonth = (incidents) => {
  const now = new Date();
  const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (MONTHS_SHOWN - 1 - i), 1);
    return { key: `${start.getFullYear()}-${start.getMonth()}`, start, count: 0 };
  });
  const byKey = new Map(months.map((m) => [m.key, m]));
  incidents.forEach((incident) => {
    const d = new Date(incident.date);
    const month = byKey.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (month) month.count += 1;
  });
  return months;
};

// A column per month. Each column is labelled for screen readers.
const MonthChart = ({ months }) => {
  const max = Math.max(1, ...months.map((m) => m.count));
  const total = months.reduce((sum, m) => sum + m.count, 0);
  return (
    <ol className="month-chart" aria-label={`Incidents per month, last ${MONTHS_SHOWN} months: ${total} in all`}>
      {months.map((m) => {
        const long = m.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
        return (
          <li key={m.key} className="month-chart-column" aria-label={`${long}: ${m.count}`} title={`${long}: ${m.count}`}>
            <span className="month-chart-track" aria-hidden="true">
              <span className="month-chart-value">{m.count || ''}</span>
              <span className="month-chart-bar" style={{ '--share': m.count / max }} />
            </span>
            <span className="month-chart-label" aria-hidden="true">
              {m.start.toLocaleDateString(undefined, { month: 'short' })}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

// How many incidents each prisoner has been involved in, most first, and
// how many happened each month.
const IncidentFreqReport = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // null while loading, or if the incidents couldn't be loaded (the chart is left out).
  const [months, setMonths] = useState(null);

  useEffect(() => {
    getIncidentFrequencyReport()
      .then((report) => setRows([...(report.data ?? [])].sort((a, b) => b.incidentCount - a.incidentCount)))
      .catch(() => setError("Couldn't load the report. Refresh to try again."))
      .finally(() => setLoading(false));
    getIncidents()
      .then((incidents) => setMonths(countByMonth(incidents)))
      .catch(() => {});
  }, []);

  const max = Math.max(0, ...rows.map((r) => r.incidentCount));
  const total = rows.reduce((sum, r) => sum + r.incidentCount, 0);

  return (
    <div className="ui-page">
      <PageHeader
        title="Incident frequency"
        subtitle={loading || error ? 'Incidents per prisoner, most first.' : `${total} incidents across ${rows.length} prisoners, most first.`}
      >
        <DownloadCsv
          name="incident-frequency"
          rows={rows}
          columns={[
            { label: 'Prisoner', value: (r) => r.prisonerName },
            { label: 'Incidents', value: (r) => r.incidentCount },
          ]}
        />
      </PageHeader>
      {months && (
        <section className="ui-card">
          <h2 className="ui-card-title">Per month</h2>
          <MonthChart months={months} />
        </section>
      )}
      <section className="ui-card">
        <h2 className="ui-card-title">Per prisoner</h2>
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
                    <td data-label="Prisoner">{r.prisonerName}</td>
                    <td data-label="Incidents" style={{ width: '60%' }}><BarCell value={r.incidentCount} max={max} /></td>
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
