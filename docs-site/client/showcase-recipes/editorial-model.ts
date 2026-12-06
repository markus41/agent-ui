import { editorialChannels, editorialSource } from '../../../examples/mcp-workspace/editorial-views.mjs';

export type EditorialChannelId = 'board' | 'shift';
type Channel = Readonly<{ id: EditorialChannelId; title: string; account: string; limit: number; rule: string; body: string }>;

export const channels: readonly Channel[] = editorialChannels.filter((channel): channel is Channel => channel.id === 'board' || channel.id === 'shift');
export const scheduleOptions = [
  { value: '2026-12-09T16:30:00Z', label: '9 Dec, 16:30 UTC' },
  { value: '2026-12-09T18:00:00Z', label: '9 Dec, 18:00 UTC' },
];

export type EditorialDraft = Readonly<{
  sourceId: string;
  revision: number;
  channelId: EditorialChannelId;
  body: string;
  link: string;
  attachment: boolean;
}>;
export type Scheduled = Readonly<{ draft: EditorialDraft; scheduledAt: string; key: string }>;
export type Published = Scheduled & Readonly<{ receiptId: string }>;

export function makeDraft(channel: Channel): EditorialDraft {
  return { sourceId: editorialSource.id, revision: 1, channelId: channel.id,
    body: channel.body, link: editorialSource.link, attachment: channel.id === 'shift' };
}

export function editorialProblems(draft: EditorialDraft, channel: Channel): string[] {
  const issues: string[] = [];
  if (!draft.body.trim()) issues.push('Enter the publication text.');
  if (Array.from(draft.body).length > channel.limit) issues.push('Shorten the message to ' + channel.limit + ' characters.');
  if (/@everyone\b/iu.test(draft.body) && channel.id === 'board') issues.push('Remove @everyone from the Dispatch Board draft.');
  if (/customer-id:/iu.test(draft.body)) issues.push('Remove the internal customer reference.');
  if (draft.attachment && channel.id === 'board') issues.push('Remove the image. Dispatch Board accepts links only.');
  if (draft.link.trim() !== editorialSource.link) issues.push('Use the West Dock source link supplied by the sample.');
  return issues;
}

export function editorialKey(draft: EditorialDraft): string {
  return [draft.sourceId, draft.channelId, 'r' + draft.revision].join('-');
}

export function prepareSchedule(draft: EditorialDraft, scheduledAt: string, reviewedRevision: number | undefined): Scheduled | undefined {
  const channel = channels.find(item => item.id === draft.channelId);
  if (!channel || draft.revision !== reviewedRevision || editorialProblems(draft, channel).length) return;
  if (!scheduleOptions.some(option => option.value === scheduledAt)) return;
  return { key: editorialKey(draft), draft: { ...draft, link: draft.link.trim() }, scheduledAt };
}
