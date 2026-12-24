import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api } from '../../../src/api/client';
import { USE_MOCKS, type AnswerValue } from './api';

/** No-login check-in: a patient never needs an account to join the queue or follow their turn. */
export const PUBLIC_TICKET_KEY = 'opes.public.ticket';

export type PublicRoom = { name: string; door: string | null; block: string | null; floor: string | null };
export type PublicTicket = {
  number: string;
  status: string;
  position: number | null;
  ahead: number | null;
  priority: string;
  department: string | null;
  room: PublicRoom | null;
  doctor_on_seat: boolean | null;
};
export type PublicCheckIn = {
  visit_type: string;
  department_id?: string;
  answers?: Record<string, AnswerValue>;
  first_name?: string;
  phone?: string;
  sex?: 'male' | 'female';
  age_years?: number;
};

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

export async function getTrackingToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return webStore()?.getItem(PUBLIC_TICKET_KEY) ?? null;
    return await SecureStore.getItemAsync(PUBLIC_TICKET_KEY);
  } catch {
    return null;
  }
}

export async function setTrackingToken(token: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (token) webStore()?.setItem(PUBLIC_TICKET_KEY, token);
      else webStore()?.removeItem(PUBLIC_TICKET_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(PUBLIC_TICKET_KEY, token);
    else await SecureStore.deleteItemAsync(PUBLIC_TICKET_KEY);
  } catch {
    // storage unavailable: the ticket still shows for this session
  }
}

let mockAhead = 4;
function mockTicket(urgent = false): PublicTicket {
  return {
    number: 'G-014', status: 'waiting', position: mockAhead + 1, ahead: mockAhead, priority: urgent ? 'emergency' : 'normal',
    department: 'General consultation', room: mockAhead <= 0 ? { name: 'Consultation 3', door: '3', block: 'B', floor: 'Ground' } : null,
    doctor_on_seat: true,
  };
}

/** POST /public/check-in: 201 {data:{tracking_token, ticket}}. */
export async function publicCheckIn(body: PublicCheckIn): Promise<{ tracking_token: string; ticket: PublicTicket }> {
  if (USE_MOCKS) {
    mockAhead = 4;
    const red = body.answers?.red_flags;
    return { tracking_token: 'mock-token', ticket: mockTicket(Array.isArray(red) && red.some((v) => v !== 'none')) };
  }
  const r = await api.post<{ data: { tracking_token: string; ticket: PublicTicket } }>('/public/check-in', body);
  return r.data;
}

/** GET /public/tickets/{token}: 404 when expired or closed. */
export async function getPublicTicket(token: string): Promise<PublicTicket> {
  if (USE_MOCKS) {
    mockAhead = Math.max(0, mockAhead - 1);
    return mockTicket();
  }
  const r = await api.get<{ data: { ticket: PublicTicket } }>(`/public/tickets/${encodeURIComponent(token)}`);
  return r.data.ticket;
}

/** POST /public/tickets/{token}/cancel: 204. */
export async function cancelPublicTicket(token: string): Promise<void> {
  if (USE_MOCKS) return;
  await api.post<null>(`/public/tickets/${encodeURIComponent(token)}/cancel`);
}
