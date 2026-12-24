/** Opening a patient from the doctor's own queue page: started when they wait, opened again when they are already in consultation. */
import { takeCharge } from '../consult/charge';
import { consultScope } from '../consult/orders';
import { errorText } from '../consult/text';
import { getSession } from '../shell/session';
import { serviceCode } from '../drawn/wire/util';
import { startConsultation } from '../staff/api';

export async function beginOrContinue(entry: { id: string; status: string }): Promise<void> {
  // The hospital refuses a second start: the doctor only comes back to the patient.
  if (entry.status === 'in_consultation') return;
  await startConsultation(entry.id);
  // The doctor who starts answers for the visit, so that the patient is in the doctor's own lists. The consultation has started either way, and signing the end takes the visit again.
  try { const at = await consultScope(entry.id); await takeCharge(at.patientId, at.encounterId, String(getSession().id ?? '')); } catch { /* see above */ }
}

const WHY: Record<string, [string, string]> = {
  in_consultation: ['You already have a patient in consultation. Finish or pause that one first.', 'Vous avez déjà un patient en consultation. Terminez ou mettez en pause d’abord.'],
  started_by_colleague: ['A colleague is already seeing this patient.', 'Un collègue voit déjà ce patient.'],
  state_conflict: ['This patient has already moved to another step. The list is read again.', 'Ce patient est déjà passé à une autre étape. La liste est relue.'],
};
/** Why the consultation did not start. */
export const startWords = (e: unknown, lang: 'en' | 'fr'): string => WHY[serviceCode(e)]?.[lang === 'fr' ? 1 : 0] ?? errorText(e, lang);
