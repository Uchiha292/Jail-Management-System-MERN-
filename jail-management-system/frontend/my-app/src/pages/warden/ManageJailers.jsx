import { useEffect, useState } from 'react';
import { addJailer, changeJailerStatus, getJailers, updateJailer } from '../../api/jailers';
import Alert from '../../components/Alert';
import { Badge, Dialog, Field, LoadingRows, PageHeader } from '../../components/ui';

const message = (err, fallback) => err.response?.data?.message || fallback;

const ManageJailers = () => {
  const [jailers, setJailers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(null);

  // The dialog: null = closed, { jailer: null } = adding, { jailer } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.jailer ?? null;

  const reload = () => getJailers().then(setJailers);

  useEffect(() => {
    reload()
      .catch(() => setLoadError("Couldn't load jailers. Refresh to try again."))
      .finally(() => setLoading(false));
  }, []);

  const openForm = (jailer) => {
    setFormError('');
    setFormData({ name: jailer?.name ?? '', email: jailer?.email ?? '', password: '' });
    setForm({ jailer });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        // A blank password keeps the current one.
        const changes = { name: formData.name, email: formData.email };
        if (formData.password) changes.password = formData.password;
        await updateJailer(editing._id, changes);
        setSuccess(`Saved ${formData.name}.`);
      } else {
        await addJailer(formData);
        setSuccess(`Added ${formData.name}. They can log in with ${formData.email}.`);
      }
      setError('');
      setForm(null);
      await reload();
    } catch (err) {
      setFormError(message(err, "Couldn't save the jailer."));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (jailer) => {
    const action = jailer.isActive ? 'deactivate' : 'activate';
    const warning = jailer.isActive ? ' They will be logged out and unable to log in.' : '';
    if (!window.confirm(`${action === 'deactivate' ? 'Deactivate' : 'Activate'} ${jailer.name}?${warning}`)) return;
    setBusy(jailer._id);
    try {
      const data = await changeJailerStatus(jailer._id, action);
      setSuccess(data.message);
      setError('');
      await reload();
    } catch (err) {
      setError(message(err, `Couldn't ${action} the jailer.`));
      setSuccess('');
    } finally {
      setBusy(null);
    }
  };

  const active = jailers.filter((j) => j.isActive).length;

  return (
    <div className="ui-page">
      <PageHeader title="Jailers" subtitle={loading ? null : `${active} active · ${jailers.length - active} deactivated`}>
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Add jailer</button>
      </PageHeader>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>
      <Alert tone="success" onDismiss={() => setSuccess('')}>{success}</Alert>

      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : loadError ? (
          <Alert tone="error">{loadError}</Alert>
        ) : jailers.length === 0 ? (
          <p className="ui-empty">No jailers yet. Add one so they can log in.</p>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th className="ui-th-actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {jailers.map((j) => (
                  <tr key={j._id}>
                    <td><strong>{j.name}</strong></td>
                    <td>{j.email}</td>
                    <td><Badge>{j.isActive ? 'Active' : 'Deactivated'}</Badge></td>
                    <td>
                      <div className="ui-cell-actions">
                        <button type="button" className="ui-button ui-button--small" onClick={() => openForm(j)}>Edit</button>
                        <button
                          type="button"
                          className={`ui-button ui-button--small${j.isActive ? ' ui-button--danger' : ''}`}
                          disabled={busy === j._id}
                          onClick={() => handleToggle(j)}
                        >
                          {j.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!form} title={editing ? `Edit ${editing.name}` : 'Add a jailer'} onClose={() => setForm(null)}>
        <form onSubmit={handleSubmit}>
          <Alert tone="error" onDismiss={() => setFormError('')}>{formError}</Alert>
          <Field id="jailer-name" label="Full name">
            <input id="jailer-name" className="ui-input" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
          </Field>
          <Field id="jailer-email" label="Email" hint="They log in with this address.">
            <input id="jailer-email" type="email" className="ui-input" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} required />
          </Field>
          <Field id="jailer-password" label={editing ? 'New password' : 'Password'} hint={editing ? 'Leave blank to keep the current password.' : undefined}>
            <input
              id="jailer-password"
              type="password"
              autoComplete="new-password"
              className="ui-input"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required={!editing}
            />
          </Field>
          <div className="ui-actions" style={{ marginTop: 0 }}>
            <button type="submit" className="ui-button ui-button--primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add jailer'}
            </button>
            <button type="button" className="ui-button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export default ManageJailers;
