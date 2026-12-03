import {facilitySettings} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Operational alert and scan settings of the facility. */
export async function GET(request:Request):Promise<Response>{return facilitySettings(request);}
export async function POST(request:Request):Promise<Response>{return facilitySettings(request);}
