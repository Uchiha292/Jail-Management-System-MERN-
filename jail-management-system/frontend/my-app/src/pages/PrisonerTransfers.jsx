import { useState } from 'react';
import axios from 'axios';
import BackButton from '../components/BackButton'; 
import '../styles/PrisonerTransfers.css'; 

const PrisonerTransfers = () => {
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [prisonerId, setPrisonerId] = useState('');
  const [searchedId, setSearchedId] = useState(''); // the ID the results belong to

  const fetchTransfers = async (id) => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`http://localhost:5000/api/transfer/history/${encodeURIComponent(id)}`);
      setTransfers(response.data.transfers || []);
      setSearchedId(id);
    } catch (err) {
      setTransfers([]);
      setSearchedId('');
      setError(err.response?.data?.message || 'An error occurred while fetching transfer history.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = () => {
    const id = prisonerId.trim();
    if (id === '') {
      setError('Please enter a prisoner ID.');
      return;
    }
    fetchTransfers(id);
  };

  const handleChange = (e) => {
    setPrisonerId(e.target.value);
    setError('');
  };

  return (
    <div className="transfer-history-container">
      <BackButton />
      <h2>{searchedId ? `Transfer History for Prisoner ${searchedId}` : "Search a Prisoner's Transfer History"}</h2>
      
      {/* Search Bar */}
      <div className="search-bar-container">
        <input
          type="text"
          placeholder="Enter Prisoner ID"
          value={prisonerId}
          onChange={handleChange}
          className="search-bar"
        />
        <button onClick={handleSearch} className="search-btn" disabled={loading}>Search</button>
      </div>

      {/* Errors and loading show under the search box so it stays usable */}
      {error && <p className="error-text">{error}</p>}
      {loading ? (
        <p>Loading transfer history...</p>
      ) : !searchedId ? (
        !error && <p>Enter a prisoner ID to see their transfers.</p>
      ) : transfers.length === 0 ? (
        <p>No transfer history found.</p>
      ) : (
        <table className="transfer-history-table">
          <thead>
            <tr>
              <th>Prisoner Name</th>
              <th>From Facility</th>
              <th>To Facility</th>
              <th>Transfer Date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {transfers.map((transfer) => (
              <tr key={transfer._id}>
                <td>{transfer.prisoner?.name ?? 'Deleted prisoner'}</td>
                <td>{transfer.fromFacility}</td>
                <td>{transfer.toFacility}</td>
                <td>{new Date(transfer.transferDate).toLocaleDateString()}</td>
                <td>{transfer.approved ? 'Approved' : 'Pending'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default PrisonerTransfers;