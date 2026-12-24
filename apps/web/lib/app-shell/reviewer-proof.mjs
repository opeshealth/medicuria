/**
 * The one-click job sign-in for reviewers only (MEDICURIA_DEMO_LOGIN_FOR=reviewers). Server only.
 *
 * Reviewer proof: an HttpOnly cookie that says "the session with this id was begun by this reviewer with their own password". It is signed with the
 * web server's own client secret, which exists on every installation and never reaches a browser, so it cannot be made up or changed. It is worth
 * nothing without the running session it names: after sign-out, while the screen is locked and when the session has ended it opens nothing.
 * Demo ticket: the web server's signed request to the issuer to open one job account for one sign-in attempt. The issuer refuses a login_hint
 * without it, so its address cannot be called directly (deploy/synthetic/oidc-issuer/Issuer.java, demoTicketOk).
 * Without a usable secret nothing is signed and nothing is accepted: there is no default secret.
 */
import {createHmac,timingSafeEqual} from "node:crypto";
import {isReviewerPersona} from "./reviewer.mjs";

/** Longest life of a proof, the issuer's own longest sign-in (DEFAULT_SESSION_HOURS). The session it names normally ends it earlier. */
export const PROOF_SECONDS=12*3600;
/** Life of a ticket: the redirect from this server to the issuer. */
export const TICKET_SECONDS=120;
const PROOF="medicuria-reviewer-proof-v1",TICKET="medicuria-demo-ticket-v1";
const usable=secret=>typeof secret==="string"&&secret.length>=32;
const mac=(secret,purpose,text)=>createHmac("sha256",secret).update(purpose+"\n"+text,"utf8").digest("base64url");
const same=(a,b)=>{const one=Buffer.from(a),two=Buffer.from(b);return one.length===two.length&&timingSafeEqual(one,two);};
const seconds=now=>Math.floor(now/1000);

/** The cookie value for {sub: the reviewer, sid: the running session, exp}. Throws without a usable secret: the mode does not start. */
export function signReviewerProof(secret,{sub,sid,exp}){
 if(!usable(secret))throw new Error("reviewer_proof_secret_missing");
 const body=Buffer.from(JSON.stringify({sub,sid,exp})).toString("base64url");
 return body+"."+mac(secret,PROOF,body);
}
function read(secret,value,now){
 if(!usable(secret)||typeof value!=="string"||value.length>2000)return null;
 const [body,signature,...rest]=value.split(".");
 if(!body||!signature||rest.length||!same(signature,mac(secret,PROOF,body)))return null;
 try{
  const {sub,sid,exp}=JSON.parse(Buffer.from(body,"base64url").toString("utf8"));
  return typeof sub==="string"&&typeof sid==="string"&&Number.isSafeInteger(exp)&&exp>seconds(now)?{sub,sid,exp}:null;
 }catch{return null;}
}
/** The proof in this cookie when it is ours, still valid and about exactly this running session; otherwise null. */
export function readReviewerProof(secret,value,session,now=Date.now()){
 const proof=read(secret,value,now);
 return proof&&typeof session==="string"&&proof.sid===session?proof:null;
}
/**
 * The proof that belongs to a sign-in that has just finished, or null. claims: the checked claims of the new session token.
 * medicuria_sign_in is written by the issuer: "password" after the staff sign-in pages, "reviewer" for a job account opened with a demo ticket.
 * Only a reviewer's own password starts a proof. A job account, the hospital director's included, only carries on the one already there.
 */
export function nextReviewerProof(secret,claims,session,current,now=Date.now()){
 if(!usable(secret)||!claims||typeof claims.sub!=="string"||typeof session!=="string")return null;
 if(claims.medicuria_sign_in==="password")return isReviewerPersona(claims.medicuria_persona)?{sub:claims.sub,sid:session,exp:seconds(now)+PROOF_SECONDS}:null;
 if(claims.medicuria_sign_in!=="reviewer")return null;
 const before=read(secret,current,now);
 return before?{...before,sid:session}:null;
}
export const proofCookieOptions=({exp},now=Date.now())=>({secure:true,httpOnly:true,path:"/",sameSite:/** @type {const} */("lax"),maxAge:Math.max(0,exp-seconds(now))});

/** The signed request to open one job account; it is bound to this one sign-in attempt by its state and PKCE challenge. */
export function demoTicket(secret,entries,now=Date.now()){
 if(!usable(secret))throw new Error("reviewer_proof_secret_missing");
 const exp=String(seconds(now)+TICKET_SECONDS);
 return exp+"."+mac(secret,TICKET,[exp,entries.login_hint,entries.demo_role??"",entries.client_id,entries.redirect_uri,entries.state,entries.code_challenge].join("\n"));
}
