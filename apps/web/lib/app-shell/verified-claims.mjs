/**
 * Signature-checked claims of a token this server received from, or holds a session for at, the pinned issuer. Node server only.
 * Used for presentation (who is signed in, facility, nav status). It grants nothing: services verify their own tokens on every call.
 */
import {createPublicKey,verify} from "node:crypto";

function part(segment){
 const raw=Buffer.from(segment,"base64url");
 if(raw.toString("base64url")!==segment)throw new Error("noncanonical");
 const value=JSON.parse(raw.toString("utf8"));
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("shape");
 return value;
}
/** Returns the claims, or null when the token fails any check. Never throws for bad input. */
export function verifiedClaims(token,{issuer,audience,jwks,now=Date.now()}){
 try{
  if(typeof token!=="string"||token.length<80||token.length>16000)return null;
  const pieces=token.split(".");
  if(pieces.length!==3)return null;
  const header=part(pieces[0]),claims=part(pieces[1]);
  if(header.alg!=="RS256"||typeof header.kid!=="string"||"jku" in header||"jwk" in header||"x5u" in header||"crit" in header)return null;
  const epoch=Math.floor(now/1000);
  const audienceOk=typeof claims.aud==="string"?claims.aud===audience:Array.isArray(claims.aud)&&claims.aud.includes(audience);
  if(claims.iss!==issuer||!audienceOk||!Number.isSafeInteger(claims.exp)||claims.exp<=epoch||
     (claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>epoch+30))||typeof claims.sub!=="string")return null;
  const jwk=Array.isArray(jwks?.keys)?jwks.keys.filter(k=>k&&k.kid===header.kid&&k.kty==="RSA"&&k.use==="sig"):[];
  if(jwk.length!==1)return null;
  const key=createPublicKey({key:{kty:"RSA",n:jwk[0].n,e:jwk[0].e},format:"jwk"});
  const signature=Buffer.from(pieces[2],"base64url");
  if(signature.toString("base64url")!==pieces[2])return null;
  return verify("RSA-SHA256",Buffer.from(pieces[0]+"."+pieces[1],"ascii"),key,signature)?claims:null;
 }catch{return null;}
}
