import {readConsultationHistory,readConsultationProgress,readConsultationSummary} from "../../../../../lib/staff-worklists.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 consultations page: the signed-in clinician's diagnoses this month and consultations by day this week (counts only). */
/** With view=progress: how far each own consultation in progress has got, the whole list in one read. */
/** With view=history: the clinician's own past consultations, one row per patient, a page at a time. */
export async function GET(request:Request):Promise<Response>{
 const view=new URL(request.url).searchParams.get("view");
 return view==="history"?readConsultationHistory(request):view==="progress"?readConsultationProgress(request):readConsultationSummary(request);
}
