import { getCells } from '../../api/cells';
import { getIncidents } from '../../api/incidents';
import { getJailers } from '../../api/jailers';
import { getPrisoners } from '../../api/prisoners';
import { getPendingTransfers } from '../../api/transfers';
import { getVisitReviewQueue } from '../../api/visitationRequests';
import { Badge, DashboardHeader, Panel, PanelRow, PanelState, StatCard, StatGrid } from '../../components/Dashboard';
import {
  IncidentsPanel,
  IncidentsStat,
  OccupancyStat,
  VisitRequestsPanel,
  VisitRequestsStat,
} from '../../components/FacilityDashboard';
import { getAuth } from '../../lib/auth';
import { formatDay, greeting, relativeDay } from '../../lib/dates';
import { useDashboardData } from '../../lib/useDashboardData';

const LOADERS = {
  transfers: () => getPendingTransfers().then((data) => data.transfers ?? []),
  jailers: getJailers,
  visits: getVisitReviewQueue,
  cells: getCells,
  prisoners: getPrisoners,
  incidents: getIncidents,
};

// The warden's start page: decisions waiting on the warden first (transfers),
// then the state of the facility.
const WardenHomePage = () => {
  const dashboard = useDashboardData(LOADERS);
  const { loading, data, failed } = dashboard;
  const firstName = getAuth().user?.name?.split(' ')[0];

  const transfers = data.transfers ?? [];
  const jailers = data.jailers ?? [];
  const activeJailers = jailers.filter((j) => j.isActive !== false).length;

  return (
    <div className="dashboard">
      <DashboardHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle="An overview of the facility and the decisions waiting on you."
      />

      <StatGrid>
        <StatCard
          label="Transfers to decide"
          value={transfers.length}
          detail={transfers.length ? 'Waiting for your approval' : 'All caught up'}
          to="/warden/manage-transfers/pending"
          tone={transfers.length ? 'attention' : 'good'}
          loading={loading}
          failed={failed.transfers}
        />
        <VisitRequestsStat {...dashboard} />
        <OccupancyStat {...dashboard} />
        <IncidentsStat {...dashboard} />
        <StatCard
          label="Active jailers"
          value={activeJailers}
          detail={jailers.length > activeJailers ? `${jailers.length - activeJailers} deactivated` : 'All accounts active'}
          to="/warden/manage-jailers"
          loading={loading}
          failed={failed.jailers}
        />
      </StatGrid>

      <div className="panel-grid">
        <Panel title="Transfers to decide" linkTo="/warden/manage-transfers/pending" linkLabel="Decide all">
          <PanelState loading={loading} failed={failed.transfers} empty={transfers.length === 0 && 'No transfers waiting for a decision.'}>
            <ul>
              {transfers.slice(0, 5).map((t) => (
                <PanelRow
                  key={t._id}
                  to="/warden/manage-transfers/pending"
                  title={t.prisoner?.name ?? 'Deleted prisoner'}
                  meta={`${t.fromFacility} → ${t.toFacility} · ${formatDay(t.transferDate)}`}
                  aside={<Badge tone="neutral">{relativeDay(t.transferDate)}</Badge>}
                />
              ))}
            </ul>
          </PanelState>
        </Panel>
        <VisitRequestsPanel {...dashboard} />
        <IncidentsPanel {...dashboard} />
      </div>
    </div>
  );
};

export default WardenHomePage;
