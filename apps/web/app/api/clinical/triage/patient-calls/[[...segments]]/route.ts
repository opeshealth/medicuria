/** Telephone calls made to a patient: records one call and lists them. */
import {patientCalls} from "../../../../../../lib/patient-calls.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments?:string[]}>};
// V800 calls to patients: POST records one call, GET patients/{id} lists them. Fixed route table in lib/patient-calls.mjs.
const handle=async(request:Request,context:Context):Promise<Response>=>patientCalls(request,(await context.params).segments??[]);
export {handle as GET,handle as POST};
