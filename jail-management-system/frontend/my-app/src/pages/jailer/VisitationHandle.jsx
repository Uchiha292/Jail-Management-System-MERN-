// pages/VisitationHandle.jsx
import { useState, useEffect } from 'react';
import { getVisitReviewQueue, approveVisit, denyVisit } from '../../api/visitationRequests';
import ActionError from '../../components/ActionError';
import '../../styles/VisitationHandle.css';

const VisitationHandle = () => {
  const [requests, setRequests] = useState([]);
  // Loading the list: only a failure here replaces the page.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // A failed approve/deny is shown above the table, which stays usable.
  const [actionError, setActionError] = useState(null);

  // Fetch visitation requests on component mount
  useEffect(() => {
    const fetchRequests = async () => {
      try {
        // Returns requests with visitor and prisoner details populated
        setRequests(await getVisitReviewQueue());
      } catch (err) {
        setLoadError('Failed to fetch visitation requests.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchRequests();
  }, []);

  const handleApprove = async (id) => {
    setActionError(null);
    try {
      await approveVisit(id);
      setRequests(requests.map(req => req._id === id ? { ...req, status: 'Approved' } : req));
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to approve request.');
      console.error(err);
    }
  };

  const handleDeny = async (id) => {
    setActionError(null);
    try {
      await denyVisit(id);
      setRequests(requests.map(req => req._id === id ? { ...req, status: 'Denied' } : req));
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to deny request.');
      console.error(err);
    }
  };

  if (loading) return <div>Loading visitation requests...</div>;
  if (loadError) return <div>Error: {loadError}</div>;

  return (
    <div className="visitation-handle">
      <h1>Visitation Management</h1>
      <ActionError message={actionError} onDismiss={() => setActionError(null)} />
      <table className="visitation-table">
        <thead>
          <tr>
            <th>Visitor Name</th>
            <th>Prisoner Name</th>
            <th>Visit Date</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {requests.map(request => (
            <tr key={request._id}>
              <td>{request.visitorId?.name || 'N/A'}</td> {/* Assuming visitorId populates name */}
              <td>{request.prisonerId?.name || 'N/A'}</td> {/* Assuming prisonerId populates name */}
              <td>{new Date(request.visitDate).toLocaleDateString()}</td>
              <td>{request.status}</td>
              <td>
                {request.status === 'Pending' && (
                  <>
                    <button onClick={() => handleApprove(request._id)} className="btn btn-success">Approve</button>
                    <button onClick={() => handleDeny(request._id)} className="btn btn-danger">Deny</button>
                  </>
                )}
                {request.status !== 'Pending' && <span>-</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default VisitationHandle;