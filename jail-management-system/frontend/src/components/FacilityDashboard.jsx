// Facility figures and lists shared by the jailer and warden home pages.
// Each piece takes the state from useStaffDashboard (lib/useStaffDashboard.js): the server's counts
// (GET /api/dashboard) by part, and which parts failed to load, so a failed
// part affects only its own cards.
import { Badge, Panel, PanelRow, PanelState, StatCard } from './Dashboard';
import { daysFromToday, formatDay, formatEventDay, relativeDay } from '../lib/dates';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const VisitRequestsStat = ({ loading, data, failed }) => {
  const s = data.visits ?? { pendingCount: 0, dueSoonCount: 0, overdueCount: 0 };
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
  const s = data.cells ?? { percent: 0, occupied: 0, capacity: 0, fullCount: 0 };
  const level = s.percent >= 100 ? 'full' : s.percent >= 85 ? 'high' : '';
  return (
    <StatCard
      label="Cell occupancy"
      value={`${s.percent}%`}
      detail={
        <>
          {s.occupied} of {s.capacity} places · {plural(s.fullCount, 'cell')} full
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
  const unassigned = data.prisoners?.unassignedCount ?? 0;
  return (
    <StatCard
      label="Prisoners"
      value={data.prisoners?.total ?? 0}
      detail={unassigned ? `${unassigned} without a cell` : 'All assigned to cells'}
      to="/prisoner-manager"
      tone={unassigned ? 'attention' : 'default'}
      loading={loading}
      failed={failed.prisoners}
    />
  );
};

export const IncidentsStat = ({ loading, data, failed }) => {
  const s = data.incidents ?? { weekCount: 0, weekHighCount: 0 };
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
  const pending = data.visits?.pending ?? [];
  return (
    <Panel title="Visit requests to review" linkTo="/visitation-handle" linkLabel="Review all">
      <PanelState loading={loading} failed={failed.visits} empty={pending.length === 0 && 'No requests waiting. Nice work.'}>
        <ul>
          {pending.map((r) => (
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
  const recent = data.incidents?.recent ?? [];
  return (
    <Panel title="Recent incidents" linkTo="/incident-reports">
      <PanelState loading={loading} failed={failed.incidents} empty={recent.length === 0 && 'No incidents recorded.'}>
        <ul>
          {recent.map((i) => (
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
  const full = data.cells?.full ?? [];
  const unassigned = data.prisoners?.unassigned ?? [];
  const nothing = full.length === 0 && unassigned.length === 0;
  return (
    <Panel title="Cells needing attention" linkTo="/cell-manager" linkLabel="Manage cells">
      <PanelState
        loading={loading}
        failed={failed.cells || failed.prisoners}
        empty={nothing && 'Every prisoner has a cell, and no cell is full.'}
      >
        <ul>
          {unassigned.map((p) => (
            <PanelRow key={p._id} to="/cell-manager" title={p.name} meta="Not assigned to a cell" aside={<Badge tone="attention">No cell</Badge>} />
          ))}
          {full.map((c) => (
            <PanelRow
              key={c._id}
              to="/cell-manager"
              title={`Cell ${c.cellNo}`}
              meta={`${c.prisonerCount} of ${c.capacity} places used`}
              aside={<Badge>Full</Badge>}
            />
          ))}
        </ul>
      </PanelState>
    </Panel>
  );
};
