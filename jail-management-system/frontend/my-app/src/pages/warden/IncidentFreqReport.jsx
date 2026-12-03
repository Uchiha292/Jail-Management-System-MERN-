import { useEffect, useState } from 'react';
import { getIncidentFrequencyReport } from '../../api/reports';
import BackButton from '../../components/BackButton';
import '../../styles/IncidentFreqReport.css';

const IncidentFreqReport = () => {
  const [reportData, setReportData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchIncidentFrequency = async () => {
      try {
        const report = await getIncidentFrequencyReport();
        setReportData(report.data);
        setLoading(false);
      } catch {
        setError('An error occurred while fetching the incident frequency report.');
        setLoading(false);
      }
    };
  
    fetchIncidentFrequency();
  }, []);
  

  if (loading) return <p>Loading incident frequency report...</p>;
  if (error) return <p className="error-text">{error}</p>;

  return (
    <div className="incident-frequency-report-container">
      <BackButton />
      <h2>Incident Frequency Report</h2>
      {reportData.length === 0 ? (
        <p>No incidents found.</p>
      ) : (
        <table className="report-table">
          <thead>
            <tr>
              <th>Prisoner Name</th>
              <th>Incident Count</th>
            </tr>
          </thead>
          <tbody>
            {reportData.map((item) => (
              <tr key={item.prisonerId}>
                <td>{item.prisonerName}</td>
                <td>{item.incidentCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default IncidentFreqReport;