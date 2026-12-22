import { useState } from 'react';
import { addJailer, changeJailerStatus, getJailers, updateJailer } from '../../api/jailers';
import Alert from '../../components/Alert';
import { useToast } from '../../components/Toasts';
import { Badge, Dialog, Field, LoadingRows, PageHeader, Pager } from '../../components/ui';
import { MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '../../lib/passwords';
import { usePagedList } from '../../lib/usePagedList';

const message = (err, fallback) => err.response?.data?.message || fallback;

const ManageJailers = () => {
  // One page of jailers by name; counts covers every account.
  const list = usePagedList(getJailers, {}, { limit: 25 });
  const { items: jailers, setItems: setJailers, reload } = list;
  const counts = list.extra.counts;
  const [busy, setBusy] = useState(null);
  const toast = useToast();

  // The dialog: null = closed, { jailer: null } = adding, { jailer } = editing
  const [form, setForm] = useState(null);
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = form?.jailer ?? null;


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
      // A deactivation still waiting for Undo goes first, so the reload below shows it.
      await toast.flush();
      if (editing) {
        // A blank password keeps the current one.
        const changes = { name: formData.name, email: formData.email };
        if (formData.password) changes.password = formData.password;
        await updateJailer(editing._id, changes);
        toast.show(`Saved ${formData.name}.`);
      } else {
        await addJailer(formData);
        toast.show(`Added ${formData.name}. They can log in with ${formData.email}.`);
      }
      setForm(null);
      await reload();
    } catch (err) {
      setFormError(message(err, "Couldn't save the jailer."));
    } finally {
      setSaving(false);
    }
  };

  const setActive = (id, isActive) =>
    setJailers((current) => current.map((j) => (j._id === id ? { ...j, isActive } : j)));

  // Deactivating logs the jailer out, so it waits for Undo like a delete.
  // Activating is harmless and happens at once.
  const handleToggle = async (jailer) => {
    if (jailer.isActive) {
      setActive(jailer._id, false);
      toast.later({
        message: `Deactivated ${jailer.name}. They can no longer log in.`,
        run: async () => {
          await changeJailerStatus(jailer._id, 'deactivate');
          reload(); // the counts in the header
        },
        undo: () => setActive(jailer._id, true),
        failed: (err) => {
          setActive(jailer._id, true);
          return message(err, "Couldn't deactivate the jailer.");
        },
      });
      return;
    }
    setBusy(jailer._id);
    try {
      await changeJailerStatus(jailer._id, 'activate');
      setActive(jailer._id, true);
      reload(); // the counts in the header
      toast.show(`Activated ${jailer.name}. They can log in again.`);
    } catch (err) {
      toast.show(message(err, "Couldn't activate the jailer."), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };


  return (
    <div className="ui-page">
      <PageHeader title="Jailers" subtitle={counts ? `${counts.active} active · ${counts.deactivated} deactivated` : null}>
        <button type="button" className="ui-button ui-button--primary" onClick={() => openForm(null)}>Add jailer</button>
      </PageHeader>

      <section className="ui-card">
        {list.loading && jailers.length === 0 ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load jailers. Refresh to try again.</Alert>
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
                    <td data-label="Name"><strong>{j.name}</strong></td>
                    <td data-label="Email">{j.email}</td>
                    <td data-label="Status"><Badge>{j.isActive ? 'Active' : 'Deactivated'}</Badge></td>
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
        <Pager pagination={list.pagination} shown={jailers.length} onPage={list.setPage} disabled={list.loading} />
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
          <Field id="jailer-password" label={editing ? 'New password' : 'Password'} hint={editing ? `Leave blank to keep the current password. ${PASSWORD_HINT}` : PASSWORD_HINT}>
            <input
              id="jailer-password"
              type="password"
              autoComplete="new-password"
              className="ui-input"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              minLength={MIN_PASSWORD_LENGTH}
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
