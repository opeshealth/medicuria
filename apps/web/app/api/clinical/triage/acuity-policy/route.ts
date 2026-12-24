/** Reads the hospital's triage levels and proposes a new version. */
import {readAcuityPolicy,proposeAcuityPolicy} from "../../../../../lib/triage-acuity-policy.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request):Promise<Response>{return readAcuityPolicy(request);}
export async function POST(request:Request):Promise<Response>{return proposeAcuityPolicy(request);}
