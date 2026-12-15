import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getGuidelines } from '../../api/guidelines';
import Alert from '../../components/Alert';
import PublicLayout from '../../components/PublicLayout';
import { LoadingRows, PageHeader } from '../../components/ui';
import { getAuth } from '../../lib/auth';

// The rules for visiting. Public: logged-out visitors see it under the public
// top bar, logged-in users inside the app frame.
const GuidelinesPage = () => {
  const [guidelines, setGuidelines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { token, role } = getAuth();

  useEffect(() => {
    getGuidelines()
      .then(setGuidelines)
      .catch(() => setError("Couldn't load the guidelines. Please try again later."))
      .finally(() => setLoading(false));
  }, []);

  const page = (
    <div className="ui-page ui-page--narrow">
      <PageHeader title="Visitor guidelines" subtitle="Please read these before your visit.">
        {role === 'visitor' && <Link to="/visitation-request" className="ui-button ui-button--primary">Request a visit</Link>}
      </PageHeader>
      <section className="ui-card">
        {loading ? (
          <LoadingRows />
        ) : error ? (
          <Alert tone="error">{error}</Alert>
        ) : guidelines.length === 0 ? (
          <p className="ui-empty">No guidelines have been published yet.</p>
        ) : (
          <ol className="ui-list">
            {guidelines.map((g) => (
              <li key={g._id} className="ui-list-item">
                <h2 className="ui-list-item-title">{g.title}</h2>
                <p className="ui-list-item-text">{g.description}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );

  return token ? page : <PublicLayout>{page}</PublicLayout>;
};

export default GuidelinesPage;
