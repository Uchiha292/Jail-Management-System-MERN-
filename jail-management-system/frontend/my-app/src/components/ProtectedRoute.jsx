import { Navigate, Outlet } from 'react-router-dom';
import { getAuth, LOGIN_PATH_BY_ROLE } from '../lib/auth';

// Wraps a group of routes that only some roles may open, e.g.
// <Route element={<ProtectedRoute roles={['warden']} />}> ... </Route>
// Not logged in, or logged in with another role: go to the right login page.
const ProtectedRoute = ({ roles }) => {
  const { token, role } = getAuth();

  if (!token || !roles.includes(role)) {
    return <Navigate to={LOGIN_PATH_BY_ROLE[roles[0]] ?? '/login'} replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
