/** Opens an emergency case. Emergency patients may be registered before their identity is known. */
import {writeEmergencyIntake} from "../../../../../lib/triage-emergency-intake.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request):Promise<Response>{
 return writeEmergencyIntake(request);
}
