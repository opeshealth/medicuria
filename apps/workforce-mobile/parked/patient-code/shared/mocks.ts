/** Invented ticket for development without a server. Never real patients. */
import type { AccessibilityPrefs, RoomInfo, Ticket } from './types';

export const mockTicket: Ticket = {
  id: 1,
  ticket: 'A-014',
  code: 'Q-0014',
  status: 'waiting',
  priority: 'normal',
  position: 4,
  consult_point: { slug: 'consult-1', name: 'Consult Room 1', room_code: '1' },
  payment: { status: 'paid', cleared: true },
  timestamps: { joined_at: new Date().toISOString(), vitals_recorded_at: new Date().toISOString() },
  eta_minutes: 12,
};

let room: RoomInfo = {
  consult_point: {
    id: 1, name: 'Consult Room 1', door: '1', block: 'A', floor: 'Ground',
    wayfinding: ['Go past the reception desk', 'Turn left at the pharmacy', 'Door 1 is the second on your right'],
  },
  doctor: { name: 'Dr. Ngono', presence: { state: 'on_seat', label: 'At desk' } },
  offer: {
    id: 2, name: 'Consult Room 2', door: '2', block: 'A', floor: 'Ground',
    wayfinding: ['Go past the reception desk', 'Turn right at the laboratory', 'Door 2 is the first on your left'],
    waiting: 1,
    doctor: { name: 'Dr. Mbarga', presence: { state: 'on_seat', label: 'At desk' } },
  },
};

export const mockRoom = (): RoomInfo => room;

export function mockTransfer(consultPointId: number): RoomInfo {
  if (room.offer && room.offer.id === consultPointId) {
    const { waiting: _w, doctor, ...cp } = room.offer;
    room = { consult_point: cp, doctor: doctor ?? room.doctor, offer: null };
  }
  return room;
}

let prefs: AccessibilityPrefs = { text_size: 'standard', high_contrast: false, read_aloud: false, vibrate: true };
export const mockPrefs = (): AccessibilityPrefs => prefs;
export function setMockPrefs(p: AccessibilityPrefs) { prefs = p; }
