export const DEFAULT_LOCALE = 'en-US';
export const DEFAULT_TIME_ZONE = 'UTC';

export type TextDirection = 'ltr' | 'rtl';
export type MessageValue = string | number;

export type MessageRequest = {
  readonly id: string;
  readonly defaultMessage: string;
  readonly values: Readonly<Record<string, MessageValue>>;
  readonly locale: string;
};

export type MessageProvider = (request: MessageRequest) => string;

export type LocaleContext = {
  readonly locale: string;
  readonly timeZone: string;
  readonly direction: TextDirection;
  readonly messages: MessageProvider;
};

export type LocaleContextInput = {
  readonly locale?: string;
  readonly timeZone?: string;
  readonly messages?: MessageProvider;
};

export type LocaleContextRoot = Document | ShadowRoot | Element;

const RTL_SCRIPTS = new Set([
  'Adlm', 'Arab', 'Hebr', 'Mand', 'Mend', 'Merc', 'Mero', 'Nkoo', 'Rohg', 'Samr', 'Syrc', 'Thaa',
]);

/** Return a canonical BCP 47 locale, or undefined for an invalid/unbounded wire value. */
export function canonicalLocale(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return undefined;
  try {
    return Intl.getCanonicalLocales(value)[0];
  } catch {
    return undefined;
  }
}

/** Return the runtime's canonical IANA time-zone name, or undefined when invalid. */
export function canonicalTimeZone(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return undefined;
  try {
    return new Intl.DateTimeFormat(DEFAULT_LOCALE, { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export function directionForLocale(locale: string): TextDirection {
  try {
    const parsed = new Intl.Locale(locale);
    const textInfo = (parsed as Intl.Locale & { readonly textInfo?: { readonly direction?: string } }).textInfo;
    if (textInfo?.direction === 'rtl') return 'rtl';
    if (textInfo?.direction === 'ltr') return 'ltr';
    return RTL_SCRIPTS.has(parsed.maximize().script ?? '') ? 'rtl' : 'ltr';
  } catch {
    return 'ltr';
  }
}

function interpolate(message: string, values: Readonly<Record<string, MessageValue>>): string {
  return message.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}

export const defaultMessageProvider: MessageProvider = ({ defaultMessage, values }) =>
  interpolate(defaultMessage, values);

export function createLocaleContext(input: LocaleContextInput = {}): LocaleContext {
  const locale = canonicalLocale(input.locale) ?? DEFAULT_LOCALE;
  const timeZone = canonicalTimeZone(input.timeZone) ?? DEFAULT_TIME_ZONE;
  return {
    locale,
    timeZone,
    direction: directionForLocale(locale),
    messages: input.messages ?? defaultMessageProvider,
  };
}

export const DEFAULT_LOCALE_CONTEXT = createLocaleContext();

const providers = new WeakMap<LocaleContextRoot, LocaleContext>();
const subscriptions = new Set<{
  readonly target: Node;
  readonly listener: (context: LocaleContext) => void;
}>();

function findProvider(target: Node | null | undefined): LocaleContextRoot | undefined {
  let current: Node | null | undefined = target;
  const visited = new Set<Node>();
  while (current && !visited.has(current)) {
    visited.add(current);
    if (providers.has(current as LocaleContextRoot)) return current as LocaleContextRoot;
    if (current.parentNode) {
      current = current.parentNode;
    } else {
      current = 'host' in current && current.host instanceof Node ? current.host : null;
    }
  }
  return undefined;
}

/** Resolve the nearest provided context; the fallback is always en-US/UTC, never machine ambient. */
export function getLocaleContext(target?: Node | null): LocaleContext {
  const root = findProvider(target);
  return root ? providers.get(root)! : DEFAULT_LOCALE_CONTEXT;
}

/**
 * Provide formatting and future copy localization to a document, shadow root, or subtree.
 * This is additive: existing components need no new required attributes or properties.
 */
export function setLocaleContext(root: LocaleContextRoot, input: LocaleContextInput): LocaleContext {
  const previous = providers.get(root);
  const locale = input.locale ?? previous?.locale;
  const timeZone = input.timeZone ?? previous?.timeZone;
  const messages = input.messages ?? previous?.messages;
  const context = createLocaleContext({
    ...(locale ? { locale } : {}),
    ...(timeZone ? { timeZone } : {}),
    ...(messages ? { messages } : {}),
  });
  providers.set(root, context);
  for (const subscription of subscriptions) {
    if (findProvider(subscription.target) === root) subscription.listener(context);
  }
  return context;
}

export function clearLocaleContext(root: LocaleContextRoot): void {
  if (!providers.delete(root)) return;
  for (const subscription of subscriptions) {
    subscription.listener(getLocaleContext(subscription.target));
  }
}

export function subscribeLocaleContext(
  target: Node,
  listener: (context: LocaleContext) => void,
): () => void {
  const subscription = { target, listener };
  subscriptions.add(subscription);
  return () => subscriptions.delete(subscription);
}

export function formatMessage(
  context: LocaleContext,
  id: string,
  defaultMessage: string,
  values: Readonly<Record<string, MessageValue>> = {},
): string {
  try {
    const rendered = context.messages({ id, defaultMessage, values, locale: context.locale });
    return typeof rendered === 'string' ? rendered : interpolate(defaultMessage, values);
  } catch {
    return interpolate(defaultMessage, values);
  }
}

export function formatNumber(
  value: number,
  context: LocaleContext = DEFAULT_LOCALE_CONTEXT,
  options: Intl.NumberFormatOptions = {},
): string {
  if (!Number.isFinite(value)) return '';
  return new Intl.NumberFormat(context.locale, options).format(value);
}

export type DateValue = Date | string | number;

function dateFrom(value: DateValue): { readonly date: Date; readonly calendarOnly: boolean } | undefined {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? { date: value, calendarOnly: false } : undefined;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // A calendar-only value has no instant to shift. Formatting it in UTC preserves the authored
    // day even for the full IANA offset range; date-time values still use the host time zone.
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) ? { date, calendarOnly: true } : undefined;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? { date, calendarOnly: false } : undefined;
}

export function formatDate(
  value: DateValue,
  context: LocaleContext = DEFAULT_LOCALE_CONTEXT,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
): string {
  const parsed = dateFrom(value);
  if (!parsed) return '';
  return new Intl.DateTimeFormat(context.locale, {
    ...options,
    timeZone: parsed.calendarOnly ? 'UTC' : context.timeZone,
  }).format(parsed.date);
}
