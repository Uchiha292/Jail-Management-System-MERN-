import axios from 'axios';

const body = (response) => response.data;

// { entries }: the latest deletions, newest first (wardens only).
// `entity` narrows it to one kind of record, e.g. 'Prisoner'.
export const getAuditLog = ({ entity, limit } = {}) =>
  axios.get('/api/audit-log', { params: { entity: entity || undefined, limit } }).then(body);
