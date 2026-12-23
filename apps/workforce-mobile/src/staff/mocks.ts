/** Invented queue for development without a server. Never real patients. */
import type { DoctorPresenceBody, QueueItem, TriageRoom } from './types';

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const mockPresence: DoctorPresenceBody = {
  data: {
    presence: { state: 'on_seat', label: 'At desk', seat: 'seated', since: ago(30) },
    rooms: [{ id: 3, name: 'Consult 3', door: 'C3', block: 'B', floor: 1, wayfinding: 'Block B, floor 1' }],
  },
};

const cp3 = { slug: 'consult-3', name: 'Consult 3', room_code: 'C3' };

export const mockQueueItems: QueueItem[] = [
  {
    id: 'q-101', ticket: 'A-014', status: 'waiting_doctor', consult_point: cp3,
    patient: { id: 1, full_name: 'Ngono Alice' },
    acuity: { colour: 'red', label: 'Red' },
    vitals: { temperature: 39.4, heart_rate: 128, systolic: 90, diastolic: 60, spo2: 91, respiratory_rate: 28 },
    pre_consult: { answers: { 'Main complaint': 'Chest pain since this morning' } },
    timestamps: { joined_at: ago(4) },
  },
  {
    id: 'q-102', ticket: 'A-015', status: 'waiting_doctor', consult_point: cp3,
    patient: { id: 2, full_name: 'Etoa Paul' },
    acuity: { colour: 'yellow', label: 'Yellow' },
    vitals: { temperature: 37.8, heart_rate: 92, spo2: 97 },
    pre_consult: { answers: { 'Main complaint': 'Cough for one week' } },
    timestamps: { joined_at: ago(22) },
  },
  {
    id: 'q-103', ticket: 'A-016', status: 'awaiting_vitals', consult_point: cp3,
    patient: { id: 3, full_name: 'Fotso Marie' },
    acuity: { colour: 'green', label: 'Green' }, vitals: null, pre_consult: null,
    timestamps: { joined_at: ago(41) },
  },
];

export const mockRooms: TriageRoom[] = [
  { id: 3, name: 'Consult 3', door: 'C3', block: 'B', floor: 1, waiting: 3, open: true, doctor: { name: 'Dr Mbarga' }, presence: { state: 'on_seat', label: 'At desk' } },
  { id: 4, name: 'Consult 4', door: 'C4', block: 'B', floor: 1, waiting: 0, open: true, doctor: { name: 'Dr Abena' }, presence: { state: 'on_seat', label: 'At desk' } },
  { id: 5, name: 'Consult 5', door: 'C5', block: 'B', floor: 2, waiting: 0, open: true, doctor: { name: 'Dr Kamga' }, presence: { state: 'stepped_out', label: 'Stepped out' } },
];
