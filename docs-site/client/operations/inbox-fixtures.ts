export { inboxMessages as messages } from '../../../examples/mcp-workspace/workday-fixtures.mjs';
export const recipients = [
  { id: 'mira', name: 'Mira Voss', email: 'mira@harbor.example', handle: '@mira-voss', phone: '+1 202 555 0103' },
  { id: 'rowan', name: 'Rowan Bell', email: 'rowan@harbor.example', handle: '@rowan-bell', phone: '+1 202 555 0104' },
  { id: 'relay', name: 'External relay', email: 'relay@partner.example', handle: '@external-relay', phone: '+1 202 555 0105' },
] as const;

export const channels = [
  { id: 'email', label: 'Email' },
  { id: 'dispatch', label: 'Dispatch direct message' },
  { id: 'sms', label: 'SMS' },
] as const;
