import { Link } from 'react-router-dom';
import { getGuidelines } from '../../api/guidelines';
import Alert from '../../components/Alert';
import PublicLayout from '../../components/PublicLayout';
import { LoadingRows, PageHeader, Pager } from '../../components/ui';
import { getAuth } from '../../lib/auth';
import { usePagedList } from '../../lib/usePagedList';

// The rules for visiting. Public: logged-out visitors see it under the public
// top bar, logged-in users inside the app frame.
const GuidelinesPage = () => {
  const list = usePagedList(getGuidelines, {}, { limit: 25 });
  const guidelines = list.items;
  const { token, role } = getAuth();
  // Numbering carries on from the page before.
  const start = list.pagination ? (list.pagination.page - 1) * list.pagination.limit + 1 : 1;

  const page = (
    <div className="ui-page ui-page--narrow">
      <PageHeader title="Visitor guidelines" subtitle="Please read these before your visit.">
        {role === 'visitor' && <Link to="/visitation-request" className="ui-button ui-button--primary">Request a visit</Link>}
      </PageHeader>
      <section className="ui-card">
        {list.loading && guidelines.length === 0 ? (
          <LoadingRows />
        ) : list.error ? (
          <Alert tone="error">Couldn&apos;t load the guidelines. Please try again later.</Alert>
        ) : guidelines.length === 0 ? (
          <p className="ui-empty">No guidelines have been published yet.</p>
        ) : (
          <ol className="ui-list" start={start}>
            {guidelines.map((g) => (
              <li key={g._id} className="ui-list-item">
                <h2 className="ui-list-item-title">{g.title}</h2>
                <p className="ui-list-item-text">{g.description}</p>
              </li>
            ))}
          </ol>
        )}
        <Pager pagination={list.pagination} shown={guidelines.length} onPage={list.setPage} disabled={list.loading} />
      </section>
    </div>
  );

  return token ? page : <PublicLayout>{page}</PublicLayout>;
};

export default GuidelinesPage;
