/** Pages that appear on most desks: my work, tasks, handover, patients, incidents, messages, stock requests, help. Homes belong to the desk groups. */
import { SPEC } from '../spec';
import { Attendance } from '../pages/shared/Attendance';
import { Colours } from '../pages/shared/Colours';
import { GateCode } from '../pages/shared/GateCode';
import { CARE_SCREENS } from './shared/care';
import { poster } from './shared/colours';
import { route, SELF } from './shared/common';
import { OFFICE_SCREENS } from './shared/office';
import { PATIENT_SCREENS } from './shared/patients';
import { attendanceActions, WORK_SCREENS } from './shared/work';
import type { HomeMap, ScreenMap, ScreenWire } from './types';

/** One desk's own version of a page ("reception:w-handover") keeps only the buttons that desk's drawing has, and the extra steps ("English|French"). */
function drawnOnly(key: string, w: ScreenWire): ScreenWire {
  const page = SPEC.screens[key];
  if (!key.includes(':') || !page) return w;
  const keep = <T,>(m: Record<string, T> | undefined, drawn: { label: string }[]) => m && Object.fromEntries(Object.entries(m).filter(([k]) => k.includes('|') || drawn.some((b) => b.label.split('|')[0] === k)));
  return { ...w, actions: keep(w.actions, page.buttons), rowActions: keep(w.rowActions, page.rowButtons) };
}
const all: ScreenMap = {
  ...WORK_SCREENS, ...CARE_SCREENS, ...PATIENT_SCREENS, ...OFFICE_SCREENS,
  'w-attendance': { needs: SELF, page: Attendance, actions: attendanceActions },
  'w-gate-code': { page: GateCode, actions: { 'New code': route('/(staff)/gate-attendance', ['m24:self_gate_scan']) } },
  'w-colours': { page: Colours, actions: { 'Preview and print poster': poster } },
};
export const SCREENS: ScreenMap = Object.fromEntries(Object.entries(all).map(([k, w]) => [k, drawnOnly(k, w)]));
export const HOME: HomeMap = {};
