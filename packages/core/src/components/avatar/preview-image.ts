export const avatarPreviewPath = './avatar-preview.png';
export const avatarPreviewMeta = 'aui-avatar-preview';

export function embeddedAvatarPreview(document: Document): string | undefined {
  const content = document.head.querySelector<HTMLMetaElement>(`meta[name="${avatarPreviewMeta}"]`)?.content;
  return content?.startsWith('data:image/png;base64,iVBORw0KGgo') ? content : undefined;
}
