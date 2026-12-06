export const editorialSource = {
  id: 'west-dock-update',
  title: 'West Dock ramp inspection',
  summary: 'The ramp check now requires a final photo. The next crew should review it before scheduling an unload.',
  link: '../discovery-meetings/?meeting=west-dock-review',
};

export const editorialChannels = [
  { id: 'board', title: 'Dispatch Board', account: 'Harbor Operations', limit: 280,
    rule: 'Links only. Image attachments and @everyone are unavailable.',
    body: 'The west ramp safety check now includes a final photo. Review it before scheduling the next unload.' },
  { id: 'shift', title: 'Shift channel', account: 'Harbor night watch', limit: 640,
    rule: 'One image attachment is allowed. Keep internal customer references out of the post.',
    body: 'Night watch: check the latest west ramp inspection photo before booking the next unload. Add any changes to the shift handoff.' },
];

export const editorialPhoto = { key: 'ramp-photo', name: 'west-ramp.jpg', kind: 'image', sizeBytes: null };
const author = 'Casey Rivera';

export function editorialPreview(channel, body, link, attachment) {
  return {
    destinationKind: 'channel', teamName: channel.account, channelName: channel.title, authorName: author,
    segments: [
      { type: 'text', text: body },
      ...(link ? [{ type: 'break' }, { type: 'text', text: 'Source: ' + (link === editorialSource.link ? editorialSource.title : 'Check the source link') }] : []),
    ],
    attachments: attachment ? [editorialPhoto] : [],
  };
}

function platformView(channel, attachment) {
  const facts = channel.limit + ' characters. ' + channel.rule;
  return {
    name: 'read_editorial_' + channel.id + '_preview',
    resourceId: 'editorial-' + channel.id + '-preview',
    title: channel.title + ' publication preview',
    component: 'ChannelMessagePreview', input: 'none', sample: {},
    description: facts,
    answer() {
      return {
        text: [channel.account + ' / ' + channel.title, author, channel.body, 'Source: ' + editorialSource.title + ' (' + editorialSource.link + ')',
          ...(attachment ? [editorialPhoto.name] : []), facts].join('\n'),
        props: {
          ...editorialPreview(channel, channel.body, editorialSource.link, attachment),
          blockedReason: facts, disabled: true,
        },
      };
    },
  };
}

export const editorialViews = [
  platformView(editorialChannels[0], false),
  platformView(editorialChannels[1], true),
];
