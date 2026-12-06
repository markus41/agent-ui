export type SurfaceMessageLimits = {
  readonly maxMessageBytes: number;
  readonly maxMessageDepth: number;
  readonly maxMessageValues: number;
};

export type SurfaceMessageProblem = {
  readonly path: string;
  readonly message: string;
};

const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const executableMarkup = /<\s*(?:script|iframe|object|embed|svg|math|base|meta|link|style)\b|\bon[a-z]+\s*=|(?:java|vb)script\s*:|data\s*:\s*(?:text\/html|image\/svg\+xml)/iu;
const urlKey = /(?:url|uri|href|src)$/iu;

function escapePointer(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeUrl(value: string, key: string): boolean {
  if (
    value === '' ||
    value !== value.trim() ||
    /[\u0000-\u001f\u007f\\]/u.test(value) ||
    value.startsWith('//') ||
    /%(?![0-9a-f]{2})/iu.test(value)
  ) {
    return value === '';
  }

  try {
    const base = new URL('https://a2ui.invalid/');
    const parsed = new URL(value, base);
    const absolute = /^[a-z][a-z\d+.-]*:/iu.test(value);
    if (!absolute) return parsed.origin === base.origin;
    if (parsed.username !== '' || parsed.password !== '') return false;
    if (/image(?:url|uri|src)$/iu.test(key)) return parsed.protocol === 'https:';
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function actionProblem(
  value: unknown,
  path: string,
  allowedActions: ReadonlySet<string>,
): SurfaceMessageProblem | undefined {
  if (!isRecord(value)) return { path, message: 'action must be a declarative object' };
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== 'event' || !isRecord(value.event)) {
    return { path, message: 'Effect actions may select only an allowlisted event callback' };
  }
  const eventKeys = Object.keys(value.event);
  if (eventKeys.some((key) => !['name', 'context', 'wantResponse', 'responsePath', 'userMessage'].includes(key))) {
    return { path, message: 'action contains unsupported executable fields' };
  }
  if (typeof value.event.name !== 'string' || !allowedActions.has(value.event.name)) {
    return { path: `${path}/event/name`, message: 'action is not in the host allowlist' };
  }
  return undefined;
}

function isFunctionDescriptor(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  if (typeof value['@call'] === 'string') {
    return keys.every(key => ['@call', 'args', 'catalogId'].includes(key));
  }
  return typeof value.call === 'string'
    && keys.every(key => ['call', 'args', 'catalogId', 'returnType'].includes(key));
}

function inspectScalar(value: unknown, path: string, key: string, problems: SurfaceMessageProblem[]): boolean {
  if (typeof value === 'string') {
    if (executableMarkup.test(value)) {
      problems.push({ path, message: 'executable markup is not allowed' });
    }
    if (urlKey.test(key) && !isSafeUrl(value, key)) {
      problems.push({ path, message: 'URL must be relative or credential-free HTTP(S)' });
    }
    return true;
  }
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) problems.push({ path, message: 'number must be finite' });
    return true;
  }
  return false;
}

export function inspectSurfaceMessage(
  input: unknown,
  limits: SurfaceMessageLimits,
  allowedActions: ReadonlySet<string>,
  surfaceId: string,
  mode: 'surface' | 'rpc' = 'surface',
): readonly SurfaceMessageProblem[] {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(input);
  } catch {
    return [{ path: '/', message: 'message must be finite JSON' }];
  }
  if (serialized === undefined) return [{ path: '/', message: 'message must be a JSON value' }];
  if (utf8ByteLength(serialized) > limits.maxMessageBytes) {
    return [{ path: '/', message: `message exceeds ${limits.maxMessageBytes} UTF-8 bytes` }];
  }

  const problems: SurfaceMessageProblem[] = [];
  let values = 0;
  const visit = (value: unknown, path: string, depth: number, key = ''): void => {
    values += 1;
    if (values > limits.maxMessageValues) {
      if (!problems.some((problem) => problem.message.includes('JSON values'))) {
        problems.push({ path, message: `message exceeds ${limits.maxMessageValues} JSON values` });
      }
      return;
    }
    if (depth > limits.maxMessageDepth) {
      problems.push({ path, message: `message exceeds JSON depth ${limits.maxMessageDepth}` });
      return;
    }
    if (inspectScalar(value, path, key, problems)) return;
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, `${path}/${index}`, depth + 1));
      return;
    }
    visitObject(value, path, depth);
  };
  const visitObject = (value: unknown, path: string, depth: number): void => {
    if (!isRecord(value)) {
      problems.push({ path, message: 'message contains a non-JSON value' });
      return;
    }
    if (mode === 'surface' && isFunctionDescriptor(value)) {
      problems.push({ path, message: 'Effect surfaces do not expose executable host functions' });
      return;
    }
    for (const [entryKey, entry] of Object.entries(value)) {
      const childPath = `${path}/${escapePointer(entryKey)}`;
      if (forbiddenKeys.has(entryKey)) {
        problems.push({ path: childPath, message: 'unsafe object key' });
        continue;
      }
      if (mode === 'surface' && entryKey === 'action') {
        const problem = actionProblem(entry, childPath, allowedActions);
        if (problem !== undefined) problems.push(problem);
      }
      visit(entry, childPath, depth + 1, entryKey);
    }
  };
  visit(input, '', 0);

  if (isRecord(input)) {
    for (const operation of ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface']) {
      const value = input[operation];
      if (isRecord(value) && typeof value.surfaceId === 'string' && value.surfaceId !== surfaceId) {
        problems.push({ path: `/${operation}/surfaceId`, message: 'message targets another surface' });
      }
    }
  }

  return problems.sort(
    (left, right) => left.path.localeCompare(right.path) || left.message.localeCompare(right.message),
  );
}
