const URL_BASE = 'https://navigation.invalid/';

/** Accept only host-routable relative targets and credential-free web URLs. */
export function isSafeNavigationTarget(target: string): boolean {
  if (
    target === '' ||
    target !== target.trim() ||
    /[\u0000-\u001f\u007f\\]/.test(target) ||
    target.startsWith('//')
  ) {
    return false;
  }
  if (/%(?![0-9a-f]{2})/i.test(target)) return false;

  try {
    const parsed = new URL(target, URL_BASE);
    const isAbsolute = /^[a-z][a-z\d+.-]*:/i.test(target);
    if (isAbsolute) {
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.username === '' &&
        parsed.password === ''
      );
    }
    return parsed.origin === new URL(URL_BASE).origin;
  } catch {
    return false;
  }
}
