/** Invented records for development without a server. Never real patients. */
import type { AppNotification, LabResult, Medicine, Visit } from './api';

const now = new Date().toISOString();

export const lab: LabResult[] = [
  {
    id: 1, order_number: 'LAB-2026-000012', test: { code: 'FBC', name: 'Full blood count' }, released_at: now, is_critical: false, comment: null,
    parameters: [
      { key: 'hb', label: 'Haemoglobin', type: 'numeric', value: 10.5, display: '10.5', unit: 'g/dL', low: 12, high: 16, range_text: '12 – 16', flag: 'L', interpretation: 'low' },
      { key: 'wbc', label: 'White cells', type: 'numeric', value: 6.2, display: '6.2', unit: '10^9/L', low: 4, high: 11, range_text: '4 – 11', flag: null, interpretation: 'normal' },
    ],
  },
  {
    id: 2, order_number: 'LAB-2026-000012', test: { code: 'MPS', name: 'Malaria smear' }, released_at: now, is_critical: false, comment: null,
    parameters: [{ key: 'mps', label: 'Malaria parasites', type: 'choice', value: 'negative', display: 'negative', unit: null, low: null, high: null, range_text: 'negative', flag: null, interpretation: 'normal' }],
  },
];

export const medicines: Medicine[] = [
  {
    number: 'RX-2026-000031', status: 'dispensed', prescriber: 'Dr A. Mensah', signed_at: now,
    items: [{ name: 'Paracetamol 500 mg', form: 'tablet', directions: '1 tablet three times a day for 5 days', instructions: 'After food', duration_days: 5, days_left: 3, status: 'dispensed' }],
  },
];

export const visits: Visit[] = [
  { id: 'v1', ticket: 'OPH014', date: now, department: 'Eye Clinic', status: 'completed', chief_complaint: 'Red eye', doctor: 'Dr A. Mensah', completed_at: now },
];

export const notifications: AppNotification[] = [
  { id: 'n1', kind: 'next_in_line', title: 'You are next', body: 'Please stay close to Eye Room 1.', speech: null, read_at: null, created_at: now },
  { id: 'n2', kind: 'lab_ready', title: 'Lab results ready', body: 'Your full blood count is ready.', speech: null, read_at: null, created_at: now },
  { id: 'n3', kind: 'payment', title: 'Payment received', body: '5,000 XAF received. Thank you.', speech: null, read_at: now, created_at: now },
];
