// Facility figures and lists shared by the jailer and warden home pages.
// Each piece takes the dashboard state from useDashboardData and the name of
// the source it reads, so a failed source affects only its own cards.
import { Badge, Panel, PanelRow, PanelState, StatCard } from './Dashboard';
import { cellStats, incidentStats, unassignedPrisoners, visitStats } from '../lib/facilityStats';
import { daysFromToday, formatDay, formatEventDay, relativeDay } from '../lib/dates';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const VisitRequestsStat = ({ loading, data, failed }) => {
  const s = visitStats(data.visits);
  const detail = s.pendingCount === 0
    ? 'All caught up'
    : [s.dueSoonCount && `${s.dueSoonCount} due within 2 days`, s.overdueCount && `${s.overdueCount} past their date`]
        .filter(Boolean)
        .join(' · ') || 'Waiting for a decision';
  return (
    <StatCard
      label="Visit requests to review"
      value={s.pendingCount}
      detail={detail}
      to="/visitation-handle"
      tone={s.pendingCount ? 'attention' : 'good'}
      loading={loading}
      failed={failed.visits}
    />
  );
};

export const OccupancyStat = ({ loading, data, failed }) => {
  const s = cellStats(data.cells);
  const level = s.percent >= 100 ? 'full' : s.percent >= 85 ? 'high' : '';
  return (
    <StatCard
      label="Cell occupancy"
      value={`${s.percent}%`}
      detail={
        <>
          {s.occupied} of {s.capacity} places · {plural(s.full.length, 'cell')} full
          <span className="meter" aria-hidden="true">
            <span className={`meter-fill${level ? ` meter-fill--${level}` : ''}`} style={{ width: `${Math.min(s.percent, 100)}%` }} />
          </span>
        </>
      }
      to="/cell-manager"
      tone={level === 'full' ? 'danger' : level === 'high' ? 'attention' : 'default'}
      loading={loading}
      failed={failed.cells}
    />
  );
};

export const PrisonersStat = ({ loading, data, failed }) => {
  const unassigned = unassignedPrisoners(data.prisoners).length;
  return (
    <StatCard
      label="Prisoners"
      value={data.prisoners?.length ?? 0}
      detail={unassigned ? `${unassigned} without a cell` : 'All assigned to cells'}
      to="/prisoner-manager"
      tone={unassigned ? 'attention' : 'default'}
      loading={loading}
      failed={failed.prisoners}
    />
  );
};

export const IncidentsStat = ({ loading, data, failed }) => {
  const s = incidentStats(data.incidents);
  return (
    <StatCard
      label="Incidents in the last 7 days"
      value={s.weekCount}
      detail={s.weekHighCount ? `${s.weekHighCount} high severity` : 'None high severity'}
      to="/incident-reports"
      tone={s.weekHighCount ? 'danger' : 'default'}
      loading={loading}
      failed={failed.incidents}
    />
  );
};

// When a pending visit is due. A past date can no longer be approved, only denied.
const VisitWhen = ({ date }) => {
  const days = daysFromToday(date);
  if (days < 0) return <Badge tone="danger">Date passed</Badge>;
  return <Badge tone={days === 0 ? 'attention' : 'neutral'}>{relativeDay(date)}</Badge>;
};

export const VisitRequestsPanel = ({ loading, data, failed }) => {
  const { pending } = visitStats(data.visits);
  return (
    <Panel title="Visit requests to review" linkTo="/visitation-handle" linkLabel="Review all">
      <PanelState loading={loading} failed={failed.visits} empty={pending.length === 0 && 'No requests waiting. Nice work.'}>
        <ul>
          {pending.slice(0, 5).map((r) => (
            <PanelRow
              key={r._id}
              to="/visitation-handle"
              title={`${r.visitorId?.name ?? 'Unknown visitor'} → ${r.prisonerId?.name ?? 'Unknown prisoner'}`}
              meta={formatDay(r.visitDate)}
              aside={<VisitWhen date={r.visitDate} />}
            />
          ))}
        </ul>
      </PanelState>
    </Panel>
  );
};

export const IncidentsPanel = ({ loading, data, failed }) => {
  const { recent } = incidentStats(data.incidents);
  return (
    <Panel title="Recent incidents" linkTo="/incident-reports">
      <PanelState loading={loading} failed={failed.incidents} empty={recent.length === 0 && 'No incidents recorded.'}>
        <ul>
          {recent.slice(0, 5).map((i) => (
            <PanelRow
              key={i._id}
              to="/incident-reports"
              title={i.prisoner?.name ?? 'Unknown prisoner'}
              meta={`${formatEventDay(i.date)} · ${i.description}`}
              aside={<Badge>{i.severity}</Badge>}
            />
          ))}
        </ul>
      </PanelState>
    </Panel>
  );
};

// Cells with no free place, and prisoners not in any cell: the two things a
// jailer acts on in Cell Management.
export const CellsPanel = ({ loading, data, failed }) => {
  const { full } = cellStats(data.cells);
  const unassigned = unassignedPrisoners(data.prisoners);
  const nothing = full.length === 0 && unassigned.length === 0;
  return (
    <Panel title="Cells needing attention" linkTo="/cell-manager" linkLabel="Manage cells">
      <PanelState
        loading={loading}
        failed={failed.cells || failed.prisoners}
        empty={nothing && 'Every prisoner has a cell, and no cell is full.'}
      >
        <ul>
          {unassigned.slice(0, 3).map((p) => (
            <PanelRow key={p._id} to="/cell-manager" title={p.name} meta="Not assigned to a cell" aside={<Badge tone="attention">No cell</Badge>} />
          ))}
          {full.slice(0, 3).map((c) => (
            <PanelRow
              key={c._id}
              to="/cell-manager"
              title={`Cell ${c.cellNo}`}
              meta={`${c.prisoners?.length ?? 0} of ${c.capacity} places used`}
              aside={<Badge>Full</Badge>}
            />
          ))}
        </ul>
      </PanelState>
    </Panel>
  );
};
