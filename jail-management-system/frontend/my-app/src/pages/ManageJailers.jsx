import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import BackButton from '../components/BackButton';
import '../styles/ManageJailers.css';

// Turns an axios error into a readable message.
const errorText = (err) => err.response?.data?.message || err.message || 'Unknown error occurred';

const ManageJailers = () => {
  // States for Add Jailer form
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('');

  // States for Update Jailer form (filled in by the "Edit" button)
  const [jailerId, setJailerId] = useState('');
  const [updateName, setUpdateName] = useState('');
  const [updateEmail, setUpdateEmail] = useState('');
  const [updatePassword, setUpdatePassword] = useState('');

  const [jailers, setJailers] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const showMessage = (text) => {
    setMessage(text);
    setError('');
  };
  const showError = (text) => {
    setError(text);
    setMessage('');
  };

  // Fetch all jailers
  const fetchJailers = useCallback(async () => {
    try {
      const response = await axios.get('http://localhost:5000/api/jailer');
      setJailers(response.data);
    } catch (err) {
      setError(`Error fetching jailers: ${errorText(err)}`);
      setMessage('');
    }
  }, []);

  useEffect(() => {
    fetchJailers();
  }, [fetchJailers]);

  // Function to add new jailer
  const handleAddJailer = async (e) => {
    e.preventDefault();
    try {
      const response = await axios.post('http://localhost:5000/api/jailer/add', {
        name: addName,
        email: addEmail,
        password: addPassword,
      });
      showMessage(response.data.message);
      setAddName('');
      setAddEmail('');
      setAddPassword('');
      fetchJailers(); // Re-fetch jailers after adding
    } catch (err) {
      showError(`Error adding jailer: ${errorText(err)}`);
    }
  };

  const handleEditClick = (jailer) => {
    setJailerId(jailer._id);
    setUpdateName(jailer.name);
    setUpdateEmail(jailer.email);
    setUpdatePassword('');
  };

  const handleCancelEdit = () => {
    setJailerId('');
    setUpdateName('');
    setUpdateEmail('');
    setUpdatePassword('');
  };

  // Function to update jailer. Only non-empty fields are sent, so leaving the
  // password blank keeps the current one.
  const handleUpdateJailer = async (e) => {
    e.preventDefault();
    const updates = {};
    if (updateName) updates.name = updateName;
    if (updateEmail) updates.email = updateEmail;
    if (updatePassword) updates.password = updatePassword;

    try {
      const response = await axios.put(`http://localhost:5000/api/jailer/${jailerId}`, updates);
      showMessage(response.data.message);
      handleCancelEdit();
      fetchJailers(); // Re-fetch jailers after update
    } catch (err) {
      showError(`Error updating jailer: ${errorText(err)}`);
    }
  };

  // Function to toggle activation
  const handleToggleActive = async (jailer) => {
    const action = jailer.isActive ? 'deactivate' : 'activate';
    if (!window.confirm(`Are you sure you want to ${action} this jailer?`)) return;

    try {
      const response = await axios.patch(`http://localhost:5000/api/jailer/${jailer._id}/${action}`);
      showMessage(response.data.message);
      fetchJailers();
    } catch (err) {
      showError(`Error toggling jailer status: ${errorText(err)}`);
    }
  };

  return (
    <div className="manage-jailers-container">
      <BackButton />
      <h2>Manage Jailers</h2>

      {message && <p className="success-message">{message}</p>}
      {error && <p className="error-message">{error}</p>}

      {/* Add Jailer Form */}
      <form onSubmit={handleAddJailer} className="jailer-form">
        <h3>Add Jailer</h3>
        <input
          type="text"
          placeholder="Name"
          value={addName}
          onChange={(e) => setAddName(e.target.value)}
          required
        />
        <input
          type="email"
          placeholder="Email"
          value={addEmail}
          onChange={(e) => setAddEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password"
          value={addPassword}
          onChange={(e) => setAddPassword(e.target.value)}
          required
        />
        <button type="submit">Add Jailer</button>
      </form>

      {/* Update Jailer Form: shown after clicking "Edit" on a jailer below */}
      {jailerId && (
        <form onSubmit={handleUpdateJailer} className="jailer-form">
          <h3>Update Jailer</h3>
          <input
            type="text"
            placeholder="New Name"
            value={updateName}
            onChange={(e) => setUpdateName(e.target.value)}
            required
          />
          <input
            type="email"
            placeholder="New Email"
            value={updateEmail}
            onChange={(e) => setUpdateEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="New Password (leave blank to keep current)"
            value={updatePassword}
            onChange={(e) => setUpdatePassword(e.target.value)}
          />
          <button type="submit">Update Jailer</button>
          <button type="button" onClick={handleCancelEdit}>Cancel</button>
        </form>
      )}

      {/* List of Jailers */}
      <h3>All Jailers</h3>
      <ul className="jailer-list">
        {jailers.map((jailer) => (
          <li key={jailer._id}>
            <span>{jailer.name} ({jailer.email}) - {jailer.isActive ? 'Active' : 'Inactive'}</span>
            <button onClick={() => handleEditClick(jailer)}>Edit</button>
            <button onClick={() => handleToggleActive(jailer)}>
              {jailer.isActive ? 'Deactivate' : 'Activate'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ManageJailers;
