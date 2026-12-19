import {deviceVerification} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** "Device readings must be verified": the facility setting (default off), read and changed with a reason. */
export async function GET(request:Request):Promise<Response>{return deviceVerification(request);}
export async function POST(request:Request):Promise<Response>{return deviceVerification(request);}
