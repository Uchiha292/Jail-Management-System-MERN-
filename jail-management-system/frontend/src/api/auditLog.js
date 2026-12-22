import axios from 'axios';

const body = (response) => response.data;

// One page of the audit log, newest first (wardens only): { data, pagination }.
// `entity` narrows it to one kind of record (e.g. 'Prisoner'), `action` to
// one action (e.g. 'delete'). A deletion that can be undone has restorable: true.
export const getAuditLog = ({ entity, action, page, limit } = {}) =>
  axios.get('/api/audit-log', { params: { entity: entity || undefined, action: action || undefined, page, limit } }).then(body);

// Brings back the record a deletion entry names: { message, record }.
export const restoreDeletion = (entryId) => axios.post(`/api/audit-log/${entryId}/restore`).then(body);
