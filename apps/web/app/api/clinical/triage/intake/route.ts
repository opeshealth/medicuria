/** Records an arrival at triage. */
import {writeArrival} from "../../../../../lib/triage-arrival.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request):Promise<Response>{
 return writeArrival(request);
}
