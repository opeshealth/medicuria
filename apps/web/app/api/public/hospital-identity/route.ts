import {NextResponse} from "next/server";
import {readPublicIdentity} from "../../../../lib/patient-portal/read-public-identity";

/**
 * Public hospital identity (no sign-in) for the letterhead of public blank forms. Proxies operations-core
 * GET /api/v1/operations/public/hospital-identity (contract: contracts/openapi/medicuria-m29-public-hospital-identity-v1.yaml).
 * No cookie, header or query of the visitor is forwarded; the facility is chosen by the server. Only the public fields are passed on.
 * Cached for 5 minutes. When the service is not reachable or not configured, the answer is configured:false and nothing is invented.
 */
export const runtime="nodejs";
// Answered at request time: built as a static page it kept the answer of the build machine, where no hospital exists. The read itself is cached.
export const dynamic="force-dynamic";

export async function GET():Promise<Response>{
 const {identity,reached}=await readPublicIdentity();
 return NextResponse.json(identity,{headers:{"Cache-Control":reached?"public, max-age=300":"no-store"}});
}
