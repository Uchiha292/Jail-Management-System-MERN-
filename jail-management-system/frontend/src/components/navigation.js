// The sidebar menu for each role: sections of links. `end` marks a link that is
// active only on its exact path, not on the pages below it.

const JAILER_TOOLS = [
  { to: '/prisoner-manager', label: 'Prisoners' },
  { to: '/cell-manager', label: 'Cells' },
  { to: '/visitation-handle', label: 'Visit requests' },
  { to: '/incident-reports', label: 'Incidents' },
];

export const NAVIGATION = {
  visitor: [
    {
      items: [
        { to: '/home', label: 'Home', end: true },
        { to: '/visitation-request', label: 'Request a visit' },
        { to: '/visitation-history', label: 'My visits' },
        { to: '/guidelines', label: 'Visitor guidelines' },
      ],
    },
  ],
  jailer: [
    {
      items: [
        { to: '/jailer/home', label: 'Home', end: true },
        ...JAILER_TOOLS,
        { to: '/transfers/request', label: 'Request a transfer' },
      ],
    },
  ],
  warden: [
    {
      items: [{ to: '/warden/home', label: 'Dashboard', end: true }],
    },
    {
      title: 'Transfers',
      items: [
        { to: '/warden/manage-transfers/pending', label: 'Pending' },
        { to: '/transfers/request', label: 'Request a transfer' },
        { to: '/warden/manage-transfers/history', label: 'History' },
        { to: '/warden/manage-transfers/prisoner', label: 'Prisoner lookup' },
      ],
    },
    {
      title: 'Facility',
      items: JAILER_TOOLS,
    },
    {
      title: 'Reports',
      items: [
        { to: '/warden/report/incident-frequency', label: 'Incident frequency' },
        { to: '/warden/report/prisoner-demographics', label: 'Prisoner demographics' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { to: '/warden/manage-jailers', label: 'Jailers' },
        { to: '/register/warden', label: 'Add warden' },
        { to: '/warden/manage-guidelines', label: 'Guidelines' },
        { to: '/warden/audit-log', label: 'Deleted records' },
      ],
    },
  ],
};

export const ROLE_LABEL = {
  visitor: 'Visitor',
  jailer: 'Jailer',
  warden: 'Warden',
};
