/** "Open full profile" and the papers: where a drawn button without a wire of its own leads. No service is called here. */
import { seg } from '../../../medicuria/gateway';
import type { OpenWire, WireRow } from '../types';

const PROFILE = new Set(['reception', 'records', 'cashier', 'billing', 'finance', 'insurance', 'lab', 'radiologist', 'sonographer']);
const CHART = new Set(['doctor', 'pediatrician', 'obstetrician', 'emergency', 'nurse', 'ward_nurse', 'maternity', 'theatre']);

/** The patient a line is about, under the names the services use; empty when the line names nobody yet. */
export function patientOf(row: WireRow | null): string {
  const r = row?.raw as Record<string, unknown> | null | undefined, id = r?.patientId ?? r?.patientRef ?? r?.patient_ref;
  return typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : '';
}
/** The patient's page for this desk: the chart for those who treat, the short profile for the others, nothing for a desk the drawing gives none. */
export function profileWire(desk: string): (OpenWire & { when: (r: WireRow) => boolean }) | null {
  const to = CHART.has(desk) ? { at: 'chart', needs: ['encounter.read'] } : PROFILE.has(desk) ? { at: 'patient-profile', needs: ['patient:read'] } : null;
  return to && { kind: 'open', needs: to.needs, when: (r) => !!patientOf(r), href: (row) => `/(staff)/${to.at}/${seg(patientOf(row))}` };
}
