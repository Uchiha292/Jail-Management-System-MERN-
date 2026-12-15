import { getCells } from '../../api/cells';
import { getIncidents } from '../../api/incidents';
import { getPrisoners } from '../../api/prisoners';
import { getVisitReviewQueue } from '../../api/visitationRequests';
import { DashboardHeader, StatGrid } from '../../components/Dashboard';
import {
  CellsPanel,
  IncidentsPanel,
  IncidentsStat,
  OccupancyStat,
  PrisonersStat,
  VisitRequestsPanel,
  VisitRequestsStat,
} from '../../components/FacilityDashboard';
import { getAuth } from '../../lib/auth';
import { greeting } from '../../lib/dates';
import { useDashboardData } from '../../lib/useDashboardData';

const LOADERS = {
  visits: getVisitReviewQueue,
  cells: getCells,
  prisoners: getPrisoners,
  incidents: getIncidents,
};

// The jailer's start page: what needs doing today, each figure linking to its page.
const JailerHomePage = () => {
  const dashboard = useDashboardData(LOADERS);
  const firstName = getAuth().user?.name?.split(' ')[0];

  return (
    <div className="dashboard">
      <DashboardHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle="Here is what needs your attention today."
      />

      <StatGrid>
        <VisitRequestsStat {...dashboard} />
        <OccupancyStat {...dashboard} />
        <PrisonersStat {...dashboard} />
        <IncidentsStat {...dashboard} />
      </StatGrid>

      <div className="panel-grid">
        <VisitRequestsPanel {...dashboard} />
        <CellsPanel {...dashboard} />
        <IncidentsPanel {...dashboard} />
      </div>
    </div>
  );
};

export default JailerHomePage;
