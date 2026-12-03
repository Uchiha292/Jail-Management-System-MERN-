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

  const setStatus = (id, status) =>
    setRequests((current) => current.map(req => req._id === id ? { ...req, status } : req));

  // Only a Pending request can be decided. If someone else decided it first
  // (or its date has passed), the server answers 409 with the request as it
  // now stands: show that status, and the server's reason above the table.
  const decide = async (id, send, status, failMessage) => {
    setActionError(null);
    try {
      await send(id);
      setStatus(id, status);
    } catch (err) {
      const current = err.response?.status === 409 && err.response.data?.request;
      if (current) setStatus(id, current.status);
      setActionError(err.response?.data?.message || failMessage);
      console.error(err);
    }
  };

  const handleApprove = (id) => decide(id, approveVisit, 'Approved', 'Failed to approve request.');
  const handleDeny = (id) => decide(id, denyVisit, 'Denied', 'Failed to deny request.');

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