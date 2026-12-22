import { useEffect, useState } from 'react';
import { getIncidentFrequencyReport, getIncidentsByMonth } from '../../api/reports';
import Alert from '../../components/Alert';
import { BarCell, DownloadAllCsv, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { usePagedList } from '../../lib/usePagedList';

const MONTHS_SHOWN = 12;

// The server's { year, month (1-12), count } rows, for the chart.
const toMonths = (rows) =>
  rows.map((m) => ({ key: `${m.year}-${m.month}`, start: new Date(m.year, m.month - 1, 1), count: m.count }));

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
  // One page of prisoners, most incidents first (the server sorts them).
  const list = usePagedList(getIncidentFrequencyReport, {}, { limit: 25 });
  const rows = list.items;
  const loading = list.loading && rows.length === 0;
  const error = list.error ? "Couldn't load the report. Refresh to try again." : '';
  const [csvError, setCsvError] = useState('');
  // null while loading, or if the counts couldn't be loaded (the chart is left out).
  const [months, setMonths] = useState(null);

  useEffect(() => {
    getIncidentsByMonth()
      .then((report) => setMonths(toMonths(report.data)))
      .catch(() => {});
  }, []);

  // Bars are scaled to the most incidents anyone has: the first row of page 1.
  const [max, setMax] = useState(0);
  useEffect(() => {
    if (list.pagination?.page === 1) setMax(rows[0]?.incidentCount ?? 0);
  }, [list.pagination, rows]);
  const total = list.extra.totalIncidents ?? 0;
  const prisonerCount = list.pagination?.total ?? 0;

  return (
    <div className="ui-page">
      <PageHeader
        title="Incident frequency"
        subtitle={loading || error ? 'Incidents per prisoner, most first.' : `${total} incidents across ${prisonerCount} prisoners, most first.`}
      >
        <DownloadAllCsv
          name="incident-frequency"
          fetchPage={getIncidentFrequencyReport}
          disabled={prisonerCount === 0}
          onError={setCsvError}
          columns={[
            { label: 'Prisoner', value: (r) => r.prisonerName },
            { label: 'Incidents', value: (r) => r.incidentCount },
          ]}
        />
      </PageHeader>
      <Alert tone="error" onDismiss={() => setCsvError('')}>{csvError}</Alert>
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
                    <td data-label="Incidents" style={{ width: '60%' }}><BarCell value={r.incidentCount} max={Math.max(max, r.incidentCount)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pagination={list.pagination} shown={rows.length} onPage={list.setPage} disabled={list.loading} />
      </section>
    </div>
  );
};

export default IncidentFreqReport;
