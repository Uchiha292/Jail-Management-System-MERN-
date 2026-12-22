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
import { useStaffDashboard } from '../../lib/useStaffDashboard';

// The jailer's start page: what needs doing today, each figure linking to its page.
const JailerHomePage = () => {
  const dashboard = useStaffDashboard();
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
