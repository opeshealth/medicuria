import {readBoundedForm} from "../../../../lib/bounded-bytes.mjs";
import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../lib/service-token";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../lib/operations-auth";
import {AUDIENCE_ENV} from "../../../../lib/service-token-exchange.mjs";
import {fetchIssuerJwks} from "../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../lib/app-shell/verified-claims.mjs";
import {DIGEST_MAX_BYTES,digestModule,mayDigest} from "../../../../lib/evidence/digest.mjs";

/**
 * SHA-256 of one evidence source document (authority evidence of M16/M27/M32 and two-person evidence on operations records), computed here from the file's bytes so
 * nobody types or invents a fingerprint. The file is read once and never kept or forwarded; the hospital keeps the document itself under
 * the reference recorded with the request. Same session, Origin and CSRF checks as the module proxies, and the caller's verified token
 * must hold that module's evidence request permission (unknown is refused). Pattern shared with /api/insurance/evidence-digest.
 */
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
function fail(error:string,status:number){return NextResponse.json({error},{status,headers});}
/** Checks module, session, origin, form token and right before the file is read, and counts its size while reading. */
export async function POST(request:NextRequest){
 const spec=digestModule(request.nextUrl.searchParams.get("module"));
 if(!spec)return fail("invalid_module",400);
 let config;
 try{config=opsConfig();}catch{return fail("evidence_not_configured",503);}
 const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,spec.service);
 if(!exchanged.ok)return fail(exchanged.error,exchanged.status);
 if(!exchanged.token||exchanged.token.length<80||exchanged.token.length>16000)return fail("identity_denied",401);
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return fail("csrf_denied",403);
 let claims:unknown=null;
 try{claims=verifiedClaims(exchanged.token,{issuer:config.issuer,audience:process.env[AUDIENCE_ENV[spec.service]]||"",jwks:await fetchIssuerJwks(config.issuer)});}
 catch{return fail("evidence_unavailable",503);}
 if(!claims)return fail("identity_denied",401);
 if(!mayDigest(claims,spec))return fail("permission_denied",403);
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="multipart/form-data")return fail("multipart_required",415);
 const declared=Number(request.headers.get("content-length")||"0");
 if(!Number.isFinite(declared)||declared>DIGEST_MAX_BYTES+65536)return fail("file_too_large",413);
 // The declared length can be missing or wrong, so the size is counted while reading.
 const sent=await readBoundedForm(request,DIGEST_MAX_BYTES+65536);
 if(!sent.ok)return fail(sent.status===413?"file_too_large":"invalid_upload",sent.status);
 const file=sent.form.get("file");
 if(!file||typeof file==="string")return fail("file_required",400);
 if(file.size===0)return fail("file_empty",400);
 if(file.size>DIGEST_MAX_BYTES)return fail("file_too_large",413);
 const bytes=new Uint8Array(await file.arrayBuffer());
 const sha256=createHash("sha256").update(bytes).digest("hex");
 return NextResponse.json({sha256,size:bytes.byteLength},{status:200,headers});
}
