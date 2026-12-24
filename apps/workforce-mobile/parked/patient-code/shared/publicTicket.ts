import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from '../../../src/api/client';

/*
 * No-login check-in and live ticket (public API, no account needed).
 *   POST /public/check-in                    -> 201 { data: { tracking_token, ticket } }
 *   GET  /public/tickets/{tracking_token}    -> { data: { ticket } }   (404 when expired/closed)
 *   POST /public/tickets/{tracking_token}/cancel -> 204
 * The tracking token lives in SecureStore under opes.public.ticket.
 */
export const PUBLIC_TICKET_KEY = 'opes.public.ticket';

export interface PublicRoom { name: string; door: string; block: string; floor: string }
export interface PublicTicket {
  number: string;
  status: string;
  position: number | null;
  ahead: number | null;
  priority: string | null;
  department: string | null;
  room: PublicRoom | null;
  doctor_on_seat: boolean | null;
}
export interface PublicCheckInBody {
  visit_type: string;
  department_id?: number;
  answers?: Record<string, unknown>;
  first_name?: string;
  phone?: string;
  sex?: 'male' | 'female';
  age_years?: number;
}

const web = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

export async function getTrackingToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return web()?.getItem(PUBLIC_TICKET_KEY) ?? null;
    return await SecureStore.getItemAsync(PUBLIC_TICKET_KEY);
  } catch {
    return null;
  }
}

export async function setTrackingToken(token: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (token) web()?.setItem(PUBLIC_TICKET_KEY, token);
      else web()?.removeItem(PUBLIC_TICKET_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(PUBLIC_TICKET_KEY, token);
    else await SecureStore.deleteItemAsync(PUBLIC_TICKET_KEY);
  } catch {
    /* storage unavailable: the ticket just will not survive a restart */
  }
}

/** Check in without an account; stores the tracking token and returns the ticket. */
export async function publicCheckIn(body: PublicCheckInBody): Promise<PublicTicket> {
  const r = await api.post<{ data: { tracking_token: string; ticket: PublicTicket } }>('/public/check-in', body);
  await setTrackingToken(r.data.tracking_token);
  return r.data.ticket;
}

/** Current public ticket, or null when none is stored or it has expired/closed (token is then forgotten). */
export async function getPublicTicket(): Promise<PublicTicket | null> {
  const token = await getTrackingToken();
  if (!token) return null;
  try {
    const r = await api.get<{ data: { ticket: PublicTicket } }>(`/public/tickets/${encodeURIComponent(token)}`);
    return r.data.ticket;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 410)) {
      await setTrackingToken(null);
      return null;
    }
    throw e;
  }
}

export async function cancelPublicTicket(): Promise<void> {
  const token = await getTrackingToken();
  if (!token) return;
  try {
    await api.post<unknown>(`/public/tickets/${encodeURIComponent(token)}/cancel`);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  await setTrackingToken(null);
}

export type StepState = 'done' | 'current' | 'todo';
const AFTER_VITALS = ['vitals_done', 'in_consultation', 'completed'];
const AT_DOCTOR = ['in_consultation', 'completed'];

/** Visit progress for a public ticket: checked in, vitals, doctor (payment is not known without an account). */
export function publicSteps(status: string): StepState[] {
  const done = [true, AFTER_VITALS.includes(status), AT_DOCTOR.includes(status)];
  const first = done.indexOf(false);
  return done.map((d, i) => (d ? 'done' : i === first ? 'current' : 'todo'));
}
