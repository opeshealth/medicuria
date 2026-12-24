/** Reads the patients of the doctor's ward round. */
import { mx } from '../medicuria/gateway';

/**
 * Ward round: GET clinical/encounters/worklist?assigned=me&stage=ACTIVE|DISCHARGE_PLANNED (clinical-core EncounterWorklistHttpHandler,
 * capability encounter.worklist). The server keeps only visits whose responsible clinician or care team includes the signed-in person;
 * the response carries identifiers, stage and times only (no names, ward, vitals or results: those come from their own routes).
 */
export interface RoundRow {
  patientId: string; encounterId: string; stage: string; revision: number; startedAt: string | null; updatedAt: string;
  admissionAwaitingApproval: boolean; transferAwaitingAcceptance: boolean; responsibleIsMe: boolean; onMyCareTeam: boolean;
}
interface Page { items: RoundRow[]; nextAfter: string | null }

const page = (stage: string) => mx.get<Page>('clinical', 'clinical/encounters/worklist', { assigned: 'me', stage, limit: 200 });

/** Active and discharge-planned visits in my care. `more` is true when the server had more than one page. */
export async function myRound(): Promise<{ rows: RoundRow[]; more: boolean }> {
  const [a, d] = await Promise.all([page('ACTIVE'), page('DISCHARGE_PLANNED')]);
  return { rows: [...(a.items ?? []), ...(d.items ?? [])], more: !!a.nextAfter || !!d.nextAfter };
}
