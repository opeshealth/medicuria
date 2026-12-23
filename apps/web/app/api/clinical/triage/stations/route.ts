/** The triage stations of the facility. */
import {readTriageStations} from "../../../../../lib/triage-stations.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request):Promise<Response>{
 return readTriageStations(request);
}
