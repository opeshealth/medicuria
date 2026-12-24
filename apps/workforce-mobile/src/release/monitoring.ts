/** Reports crashes, with everything about patients and staff taken out first. */
import type React from 'react';
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import { getSession } from '../shell/session';

const rawDsn = (Constants.expoConfig?.extra as { sentryDsn?: unknown } | undefined)?.sentryDsn;
// OTA manifests can serialise a missing DSN as {}: only a non-empty string counts.
const dsn = typeof rawDsn === 'string' && rawDsn.length > 0 ? rawDsn : null;
let enabled = false;

const SENSITIVE_HEADERS = ['authorization', 'cookie', 'set-cookie', 'x-api-key'];

/** An address without its query and without record numbers: both can point to one patient. */
const plainAddress = (v: unknown) => (typeof v === 'string' ? v.replace(/[?#].*$/, '').replace(/\/[^/]*\d[^/]*(?=\/|$)/g, (part, at: number, all: string) => (all.slice(0, at).endsWith(':/') || /^\/v\d+$/.test(part) ? part : '/-')) : undefined);

/** Strips anything that could carry PHI or credentials from an outgoing event. */
export function scrub<E extends Sentry.ErrorEvent>(event: E): E {
  if (event.request) {
    if (event.request.url) event.request.url = plainAddress(event.request.url);
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.headers) {
      for (const k of Object.keys(event.request.headers)) {
        if (SENSITIVE_HEADERS.includes(k.toLowerCase())) delete event.request.headers[k];
      }
    }
  }
  // User identity reduced to role only (no id, name, email, phone, IP).
  const role = getSession().role ?? getSession().kind ?? undefined;
  event.user = role ? { segment: role } as Sentry.User : undefined;
  delete event.extra;
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((b) => {
      const data = b.data ? { ...b.data } : undefined;
      if (data) {
        delete data.body;
        delete data.request_body;
        delete data.response_body;
        for (const k of ['url', 'from', 'to']) if (k in data) data[k] = plainAddress(data[k]);
      }
      return { ...b, data };
    });
  }
  return event;
}

/** Starts crash reports, only when an address for them was set in the build. */
export function initMonitoring(): void {
  if (!dsn || enabled) return;
  try {
    Sentry.init({
      dsn,
      enabled: !__DEV__,
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      tracesSampleRate: 0,
      beforeSend: (event) => scrub(event),
      beforeBreadcrumb: (b) => (b.category === 'console' ? null : b),
    });
    Sentry.setTag('role', getSession().role ?? getSession().kind ?? 'anonymous');
    enabled = true;
  } catch {
    enabled = false;
  }
}

export function captureError(error: unknown): void {
  if (!enabled) return;
  try { Sentry.captureException(error); } catch { /* never throw from reporting */ }
}

/** Sentry.wrap when initialised, identity otherwise. */
export function wrapRoot<P extends Record<string, unknown>>(Component: React.ComponentType<P>): React.ComponentType<P> {
  if (!enabled) return Component;
  try { return Sentry.wrap(Component); } catch { return Component; }
}
