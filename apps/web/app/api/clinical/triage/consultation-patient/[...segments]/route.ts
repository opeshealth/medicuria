import {consultationPatient} from "../../../../../../lib/consultation-patient-bff.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
/** The doctor's view of the whole registered patient: read only, audited by clinical-core. */
export async function GET(request:Request,context:Context):Promise<Response>{return consultationPatient(request,(await context.params).segments);}
