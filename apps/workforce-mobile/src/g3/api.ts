/** Calls and types for the patient's own results, medicines and visits. */
import { api } from '../api/client';
import * as mock from './mocks';

import { USE_MOCKS } from '../medicuria/flags';

export type Interpretation = 'normal' | 'low' | 'high' | 'abnormal';

export type LabParameter = {
  key: string;
  label: string;
  type: 'numeric' | 'choice' | 'text';
  value: number | string;
  display: string;
  unit: string | null;
  low: number | null;
  high: number | null;
  range_text: string;
  flag: string | null;
  interpretation: Interpretation;
};

export type LabResult = {
  id: number;
  order_number: string | null;
  test: { code: string; name: string } | null;
  released_at: string | null;
  is_critical: boolean;
  comment: string | null;
  parameters: LabParameter[];
};

export type MedicineLine = {
  name: string;
  form: string | null;
  directions: string;
  instructions: string | null;
  duration_days: number | null;
  days_left: number | null;
  status: string;
};

export type Medicine = { number: string; status: string; prescriber: string | null; signed_at: string | null; items: MedicineLine[] };

export type Visit = {
  id: string;
  ticket: string;
  date: string | null;
  department: string | null;
  status: string;
  chief_complaint: string | null;
  doctor: string | null;
  completed_at: string | null;
};

export type AppNotification = {
  id: string;
  kind: string | null;
  title: string | null;
  body: string | null;
  speech: string | null;
  read_at: string | null;
  created_at: string | null;
};

export type Survey = { id: string; department: { id: string; name: string } | null; expires_at: string };

export type ComplaintCategory = 'waiting_time' | 'staff_attitude' | 'clinical_care' | 'billing' | 'facilities' | 'privacy' | 'medication' | 'other';

type Wrapped<T> = { data: T };

export async function getLab(): Promise<LabResult[]> {
  if (USE_MOCKS) return mock.lab;
  return (await api.get<Wrapped<LabResult[]>>('patient/records/lab')).data;
}

export async function getMedicines(): Promise<Medicine[]> {
  if (USE_MOCKS) return mock.medicines;
  return (await api.get<Wrapped<Medicine[]>>('patient/records/medicines')).data;
}

export async function getVisits(): Promise<Visit[]> {
  if (USE_MOCKS) return mock.visits;
  return (await api.get<Wrapped<Visit[]>>('patient/records/visits')).data;
}

export async function getNotifications(): Promise<AppNotification[]> {
  if (USE_MOCKS) return mock.notifications;
  return (await api.get<Wrapped<AppNotification[]>>('notifications')).data;
}

export async function markRead(ids?: string[]): Promise<number> {
  if (USE_MOCKS) {
    mock.notifications.forEach((n) => {
      if (!ids || ids.includes(n.id)) n.read_at = new Date().toISOString();
    });
    return ids?.length ?? mock.notifications.length;
  }
  return (await api.post<Wrapped<{ marked: number }>>('notifications/read', ids ? { ids } : {})).data.marked;
}

export async function getOpenSurveys(): Promise<Survey[]> {
  if (USE_MOCKS) return [];
  return (await api.get<Wrapped<Survey[]>>('patient/feedback/surveys')).data;
}

export async function submitSurvey(id: string, overall: number, comment: string): Promise<void> {
  if (USE_MOCKS) return;
  await api.post(`patient/feedback/surveys/${id}`, { overall, comment: comment || undefined });
}

export async function raise(input: {
  kind: 'complaint' | 'compliment' | 'suggestion';
  category: ComplaintCategory;
  subject: string;
  description: string;
  anonymous?: boolean;
}): Promise<void> {
  if (USE_MOCKS) return;
  await api.post('patient/complaints', input);
}
