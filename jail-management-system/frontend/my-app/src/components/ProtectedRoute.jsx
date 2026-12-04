import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getAuth, LOGIN_PATH } from '../lib/auth';

// Wraps a group of routes that only some roles may open, e.g.
// <Route element={<ProtectedRoute roles={['warden']} />}> ... </Route>
// Not logged in, or logged in with another role: go to the login page, which
// comes back here after logging in (or to the user's home if this page isn't theirs).
const ProtectedRoute = ({ roles }) => {
  const { token, role } = getAuth();
  const location = useLocation();

  if (!token || !roles.includes(role)) {
    return <Navigate to={LOGIN_PATH} replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
