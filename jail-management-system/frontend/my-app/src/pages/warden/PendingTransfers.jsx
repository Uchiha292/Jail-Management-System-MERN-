import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getPendingTransfers, approveTransfer, rejectTransfer } from '../../api/transfers';
import '../../styles/PendingTransfers.css';

const PendingTransfers = () => {
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchPendingTransfers = async () => {
      try {
        const data = await getPendingTransfers();
        setTransfers(data.transfers || []);
        setLoading(false);
      } catch {
        setError('An error occurred while fetching pending transfers');
        setLoading(false);
      }
    };

    fetchPendingTransfers();
  }, []);

  // Approving or rejecting takes the transfer off this list. If another warden
  // decided it first, the server answers 409: it is no longer pending either.
  const decide = async (transferId, send, verb) => {
    if (!window.confirm(`Are you sure you want to ${verb} this transfer?`)) return;
    try {
      await send(transferId);
      setTransfers((current) => current.filter(transfer => transfer._id !== transferId));
    } catch (err) {
      if (err.response?.status === 409) {
        setTransfers((current) => current.filter(transfer => transfer._id !== transferId));
        alert(err.response.data?.message);
        return;
      }
      setError(`An error occurred while trying to ${verb} the transfer`);
    }
  };

  const handleApprove = (transferId) => decide(transferId, approveTransfer, 'approve');
  const handleReject = (transferId) => decide(transferId, rejectTransfer, 'reject');

  if (loading) return <p>Loading pending transfers...</p>;
  if (error) return <p className="error-text">{error}</p>;

  return (
    <div className="pending-transfers-container">
      <h2>Pending Transfers</h2>
      {transfers.length === 0 ? (
        <p>No transfers are waiting for a decision. <Link to="/transfers/request">Request a transfer</Link></p>
      ) : (
        <table className="pending-transfers-table">
          <thead>
            <tr>
              <th>Prisoner Name</th>
              <th>From Facility</th>
              <th>To Facility</th>
              <th>Transfer Date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {transfers.map((transfer) => (
              <tr key={transfer._id}>
                <td>{transfer.prisoner?.name ?? 'Deleted prisoner'}</td>
                <td>{transfer.fromFacility}</td>
                <td>{transfer.toFacility}</td>
                <td>{new Date(transfer.transferDate).toLocaleDateString()}</td>
                <td>
                  <button onClick={() => handleApprove(transfer._id)} className="approve-button">Approve</button>
                  <button onClick={() => handleReject(transfer._id)} className="reject-button">Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default PendingTransfers;