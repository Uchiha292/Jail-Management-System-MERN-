import { useEffect, useState } from 'react';
import { getPrisonerDemographicsReport } from '../../api/reports';
import Alert from '../../components/Alert';
import { BarCell, DownloadCsv, LoadingRows, PageHeader } from '../../components/ui';

// The groups the backend makes (wardenReportController), youngest first.
// MongoDB's $group returns them in no fixed order.
const AGE_ORDER = ['Under 25', '25-44', '45+'];
const byAge = (a, b) => AGE_ORDER.indexOf(a._id) - AGE_ORDER.indexOf(b._id);

// Number of prisoners in each age group.
const PrisonerDemographicsReport = () => {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getPrisonerDemographicsReport()
      .then((data) => setGroups([...data].sort(byAge)))
      .catch(() => setError("Couldn't load the report. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const max = Math.max(0, ...groups.map((g) => g.count));
  const total = groups.reduce((sum, g) => sum + g.count, 0);

  return (
    <div className="ui-page">
      <PageHeader
        title="Prisoner demographics"
        subtitle={loading || error ? 'Prisoners by age group.' : `${total} prisoners by age group.`}
      >
        <DownloadCsv
          name="prisoner-demographics"
          rows={groups}
          columns={[
            { label: 'Age group', value: (g) => g._id },
            { label: 'Prisoners', value: (g) => g.count },
          ]}
        />
      </PageHeader>
      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <Alert tone="error">{error}</Alert>
        ) : groups.length === 0 ? (
          <p className="ui-empty">No prisoners on record.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Age group</th>
                  <th>Prisoners</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g._id}>
                    <td data-label="Age group">{g._id}</td>
                    <td data-label="Prisoners" style={{ width: '60%' }}><BarCell value={g.count} max={max} /></td>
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

export default PrisonerDemographicsReport;
