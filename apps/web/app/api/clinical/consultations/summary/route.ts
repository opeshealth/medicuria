import {readConsultationSummary} from "../../../../../lib/staff-worklists.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 consultations page: the signed-in clinician's diagnoses this month and consultations by day this week (counts only). */
export async function GET(request:Request):Promise<Response>{return readConsultationSummary(request);}
