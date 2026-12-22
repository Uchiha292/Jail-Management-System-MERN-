import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { lookupPrisoners } from '../../api/prisoners';
import { getVisitHistory, requestVisit } from '../../api/visitationRequests';
import Alert from '../../components/Alert';
import { getAuth } from '../../lib/auth';
import { formatDay, todayUtcKey, utcKeyInDays } from '../../lib/dates';

// The furthest ahead a visit can be booked; the server refuses later days.
const MAX_DAYS_AHEAD = 90;

// The end of an ID, to tell apart two prisoners with the same name.
const shortId = (id) => id.slice(-6).toUpperCase();

// Visitors don't see the prisoner list. They find the prisoner by full name
// or prisoner ID, or pick someone they have visited before.
function VisitationRequest() {
  const { user } = getAuth();

  // People this visitor has asked to visit before, most recent first.
  const [previous, setPrevious] = useState([]);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  // null = not searched yet; otherwise the prisoners the last search found.
  const [matches, setMatches] = useState(null);
  const [prisoner, setPrisoner] = useState(null); // { _id, name }

  const [visitDate, setVisitDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null); // { name, date } after success

  useEffect(() => {
    if (!user?.email) return;
    // The 50 latest requests are plenty to find 5 different prisoners.
    getVisitHistory(user.email, { limit: 50 })
      .then(({ data: visits }) => {
        const seen = new Map();
        visits.forEach((v) => {
          if (v.prisonerId?._id && !seen.has(v.prisonerId._id)) seen.set(v.prisonerId._id, v.prisonerId);
        });
        setPrevious([...seen.values()].slice(0, 5));
      })
      .catch(() => {}); // only a shortcut; the search still works without it
  }, [user?.email]);

  const handleSearch = async (e) => {
    e.preventDefault();
    setError('');
    const q = query.trim();
    if (q.length < 2) {
      setError("Enter the prisoner's full name or prisoner ID.");
      return;
    }
    setSearching(true);
    try {
      const found = await lookupPrisoners(q);
      setMatches(found);
      setPrisoner(found.length === 1 ? found[0] : null);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't search right now. Please try again.");
    } finally {
      setSearching(false);
    }
  };

  const choose = (p) => {
    setPrisoner({ _id: p._id, name: p.name });
    setMatches(null);
    setQuery('');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!prisoner) {
      setError('Find the prisoner you want to visit first.');
      return;
    }
    setSaving(true);
    try {
      // The backend identifies the visitor from the login token
      await requestVisit({ prisonerId: prisoner._id, visitDate });
      setSubmitted({ name: prisoner.name, date: visitDate });
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't send your request. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const startOver = () => {
    setSubmitted(null);
    setPrisoner(null);
    setMatches(null);
    setVisitDate('');
  };

  if (submitted) {
    return (
      <div className="ui-page ui-page--narrow">
        <div className="ui-card ui-done">
          <p className="ui-done-icon" aria-hidden="true">✓</p>
          <h1 className="ui-page-title">Request sent</h1>
          <p className="ui-page-subtitle">
            You asked to visit <strong>{submitted.name}</strong> on <strong>{formatDay(`${submitted.date}T00:00:00Z`)}</strong>.
            Staff will approve or deny it, and you can follow its status under My visits.
          </p>
          <div className="ui-actions" style={{ justifyContent: 'center' }}>
            <Link to="/visitation-history" className="ui-button ui-button--primary">View my visits</Link>
            <Link to="/guidelines" className="ui-button">Read the visitor guidelines</Link>
            <button type="button" className="ui-button" onClick={startOver}>Request another visit</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page ui-page--narrow">
      <header className="ui-page-header">
        <div>
          <h1 className="ui-page-title">Request a visit</h1>
          <p className="ui-page-subtitle">Find the prisoner, pick a date, and staff will review your request.</p>
        </div>
      </header>

      <Alert tone="error" onDismiss={() => setError('')}>{error}</Alert>

      <section className="ui-card">
        <h2 className="ui-card-title">1. Who are you visiting?</h2>

        {prisoner ? (
          <div className="ui-selected">
            <div>
              <span className="ui-selected-name">{prisoner.name}</span>
              <span className="ui-hint">Prisoner ID ending {shortId(prisoner._id)}</span>
            </div>
            <button type="button" className="ui-button ui-button--small" onClick={() => setPrisoner(null)}>Change</button>
          </div>
        ) : (
          <>
            {previous.length > 0 && (
              <div className="ui-field">
                <span className="ui-label">Visited before</span>
                <div className="ui-chip-row">
                  {previous.map((p) => (
                    <button key={p._id} type="button" className="ui-chip" onClick={() => choose(p)}>{p.name}</button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSearch} className="ui-field" style={{ marginBottom: 0 }}>
              <label className="ui-label" htmlFor="prisoner-search">Prisoner&apos;s full name or prisoner ID</label>
              <div className="ui-inline-form">
                <input
                  id="prisoner-search"
                  className="ui-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Bilal Ahmed"
                  autoComplete="off"
                />
                <button type="submit" className="ui-button" disabled={searching}>{searching ? 'Searching…' : 'Find'}</button>
              </div>
              <p className="ui-hint">Enter the full name exactly as the prison records it. Spelling counts, capital letters don&apos;t.</p>
            </form>

            {matches && matches.length === 0 && (
              <Alert tone="info">
                No prisoner found with that exact name or ID. Check the spelling, or ask the prisoner&apos;s family for their prisoner ID.
              </Alert>
            )}
            {matches && matches.length > 1 && (
              <div className="ui-field" style={{ marginTop: 16 }}>
                <span className="ui-label">More than one prisoner has this name. Which one?</span>
                <div className="ui-chip-row">
                  {matches.map((p) => (
                    <button key={p._id} type="button" className="ui-chip" onClick={() => choose(p)}>
                      {p.name} · ID ending {shortId(p._id)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <form className="ui-card" onSubmit={handleSubmit}>
        <h2 className="ui-card-title">2. When?</h2>
        <div className="ui-field">
          <label className="ui-label" htmlFor="visit-date">Visit date</label>
          <input
            id="visit-date"
            type="date"
            className="ui-input"
            min={todayUtcKey()}
            max={utcKeyInDays(MAX_DAYS_AHEAD)}
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
            required
          />
          <p className="ui-hint">Visit days follow UTC: you can choose from today in UTC up to {MAX_DAYS_AHEAD} days ahead.</p>
        </div>
        <div className="ui-actions" style={{ marginTop: 0 }}>
          <button type="submit" className="ui-button ui-button--primary" disabled={saving || !prisoner}>
            {saving ? 'Sending…' : 'Send request'}
          </button>
          {!prisoner && <span className="ui-hint" style={{ alignSelf: 'center' }}>Choose a prisoner first.</span>}
        </div>
      </form>
    </div>
  );
}

export default VisitationRequest;
