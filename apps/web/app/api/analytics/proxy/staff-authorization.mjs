import {assertVerifiedStaffIdentityRuntime} from "../../../../lib/staff-identity-runtime.mjs";

const JWT=/^[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/;
const deny=()=>{throw new Error("m28_staff_authorization_denied");};

/** Bridge the existing P03 server-side reauthorization to the M28 resource server. */
export function createM28StaffAuthorization({authorize,configuration}){
 const {expectedTenantId,expectedFacilityId,publicOrigin}=configuration;
 const origin=new URL(publicOrigin).origin;
 return Object.freeze({
  publicOrigin:origin,
  async bearerFor(request){
   const current=await authorize(request);
   if(!current||current.tenantId!==expectedTenantId||current.facilityId!==expectedFacilityId||
      !Number.isSafeInteger(current.sessionExpiresAt)||current.sessionExpiresAt<=Date.now()||
      !Array.isArray(current.capabilities)||typeof current.bearer!=="string"||current.bearer.length>16384)deny();
   const match=JWT.exec(current.bearer);
   if(!match)deny();
   // P03 holds the originally verified bearer in its opaque store. Compare its scope
   // with the freshly authorized workforce scope before Spring verifies the bearer again.
   const claims=JSON.parse(Buffer.from(match[1],"base64url").toString("utf-8"));
   const grants=claims?.medicuria_permissions;
   if(claims?.sub!==current.actorId||claims.medicuria_cell!==current.tenantId||
      claims.medicuria_facility!==current.facilityId||!Array.isArray(grants)||
      grants.length===0||grants.length>512||new Set(grants).size!==grants.length||
      grants.some(grant=>typeof grant!=="string"||!grant.startsWith("m28:")||!current.capabilities.includes(grant)))deny();
   return current.bearer;
  }
 });
}

let installed=null;

/** Deployment startup binds the existing verified P03 runtime. Requests never initialize it. */
export function bindVerifiedM28StaffRuntime(runtime){
 assertVerifiedStaffIdentityRuntime(runtime);
 if(installed?.runtime===runtime)return;
 if(installed!==null)deny();
 installed={runtime,staff:createM28StaffAuthorization(runtime)};
}

export function getM28StaffAuthorization(){
 return installed?.staff??null;
}
