import { dashboardContexts, dashboardDevices } from '../../../examples/mcp-workspace/device-dashboard-fixture.mjs';

export type DashboardContext = Readonly<{ id: string; label: string; first: string; density: 'comfortable' | 'compact'; priority: string }>;
export type DashboardDevice = Readonly<{
  id: string; label: string; location: string; runtime: string;
  status: 'Ready' | 'Unreachable' | 'Stale'; lastSeen: string; contexts: readonly string[];
}>;
export const contexts: readonly DashboardContext[] = dashboardContexts;
export const devices: readonly DashboardDevice[] = dashboardDevices;
export const actions = [
  { id: 'check', label: 'Check sample status' },
  { id: 'last', label: 'Read the last known status' },
] as const;
export type DeviceAction = (typeof actions)[number]['id'];
export type DashboardState = Readonly<{ context: DashboardContext; device: DashboardDevice; action: DeviceAction }>;

export function devicesIn(context: DashboardContext) {
  return devices.filter(device => device.contexts.includes(context.id));
}

export function chooseContext(context: DashboardContext, previous?: DashboardDevice): DashboardDevice {
  return devicesIn(context).find(device => device.id === previous?.id)
    ?? devicesIn(context).find(device => device.id === context.first)
    ?? devicesIn(context)[0];
}

export function parseDashboard(contextId: string | null, deviceId: string | null, actionId: string | null): DashboardState {
  const context = contexts.find(item => item.id === contextId) ?? contexts[0];
  const device = devicesIn(context).find(item => item.id === deviceId) ?? chooseContext(context);
  const action = actions.find(item => item.id === actionId)?.id ?? 'check';
  return { context, device, action };
}

export function dashboardUrl(location: URL, state: DashboardState) {
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({ context: state.context.id, device: state.device.id, command: state.action }).toString();
  return url;
}

export function restoreDashboard(location: URL, saved: string | null) {
  const selection = location.searchParams;
  const values = selection.has('context') || selection.has('device') || selection.has('command')
    ? selection : new URLSearchParams(saved ?? '');
  return parseDashboard(values.get('context'), values.get('device'), values.get('command'));
}

export function sampleStatus(device: DashboardDevice, action: DeviceAction) {
  if (action === 'last') return device.label + ' was last seen at ' + device.lastSeen + '. Recorded status: ' + device.status + '.';
  if (device.status === 'Ready') return 'Sample status check passed. ' + device.runtime + ' is ready on ' + device.label + '.';
  if (device.status === 'Stale') return 'This device has a stale reading. Read the last known status.';
  return 'The sample host cannot reach this device. Read the last known status.';
}
