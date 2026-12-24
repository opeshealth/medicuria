import {readBoundedForm} from "../../../../lib/bounded-bytes.mjs";
import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {moduleAuthorized} from "../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../lib/service-token";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../lib/operations-auth";
import {EVIDENCE_MAX_BYTES} from "../../../../lib/insurance/evidence";

/**
 * SHA-256 of one evidence document chosen by an insurance clerk (payer response, clinical support, authorization decision, claim document,
 * remittance). The digest is computed here on the server from the file's bytes, so nobody types or invents a 64-character value. The file is
 * read once and not kept: the hospital keeps the document itself under the reference the clerk records with the digest.
 * Same session, Origin and CSRF checks as the insurance proxy; the M20 release gate applies.
 */
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
/** Checks module, session, origin and form token before the file is read, and counts its size while reading. */
export async function POST(request:NextRequest){
 if(!moduleAuthorized("M20",process.env))return fail("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return fail("insurance_not_configured",503);}
 const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"insurance");
 if(!exchanged.ok)return fail(exchanged.error,exchanged.status);
 if(!exchanged.token||exchanged.token.length<80||exchanged.token.length>16000)return fail("identity_denied",401);
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return fail("csrf_denied",403);
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="multipart/form-data")return fail("multipart_required",415);
 const declared=Number(request.headers.get("content-length")||"0");
 if(!Number.isFinite(declared)||declared>EVIDENCE_MAX_BYTES+65536)return fail("file_too_large",413);
 // The declared length can be missing or wrong, so the size is counted while reading.
 const sent=await readBoundedForm(request,EVIDENCE_MAX_BYTES+65536);
 if(!sent.ok)return fail(sent.status===413?"file_too_large":"invalid_upload",sent.status);
 const file=sent.form.get("file");
 if(!file||typeof file==="string")return fail("file_required",400);
 if(file.size===0)return fail("file_empty",400);
 if(file.size>EVIDENCE_MAX_BYTES)return fail("file_too_large",413);
 const bytes=new Uint8Array(await file.arrayBuffer());
 const sha256=createHash("sha256").update(bytes).digest("hex");
 return NextResponse.json({sha256,size:bytes.byteLength},{status:200,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
