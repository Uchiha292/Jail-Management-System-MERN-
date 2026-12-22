import { getDashboard } from '../api/dashboard';
import { useDashboardData } from './useDashboardData';

const LOADERS = { summary: getDashboard };
const PARTS = ['visits', 'cells', 'prisoners', 'incidents', 'transfers', 'jailers'];

// { loading, data: { visits, cells, ... }, failed: { visits, ... } }. A part
// fails when the request does, or when the server couldn't count it (null).
export function useStaffDashboard() {
  const { loading, data, failed } = useDashboardData(LOADERS);
  const summary = data.summary ?? {};
  return {
    loading,
    data: summary,
    failed: Object.fromEntries(PARTS.map((part) => [part, Boolean(failed.summary) || summary[part] === null])),
  };
}
