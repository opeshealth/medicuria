/**
 * The staff ID the signed-in person signs in with (same answer), or null. My profile shows it while the staff file is not linked to the account.
 * @param {any} body
 * @returns {string|null}
 */
export function parseOwnStaffId(body){
 const id=body&&typeof body==="object"?body.staffId:null;
 return typeof id==="string"&&/^[A-Z]{2,6}-\d{6}-\d$/.test(id)?id:null;
}
/**
 * Sign-in history rows (staff-signin GET /internal/sign-ins, V430), checked before they reach a browser: at most 30, each with an ISO time,
 * a success flag, a short device label and an address or null. Returns null when the answer is not that shape (the caller fails closed).
 * @param {unknown} body
 * @returns {{at:string,succeeded:boolean,device:string,address:string|null}[]|null}
 */
export function parseSignIns(body){
 if(!body||typeof body!=="object"||!Array.isArray(body.items))return null;
 const out=[];
 for(const x of body.items.slice(0,30)){
  if(!x||typeof x!=="object")return null;
  if(typeof x.at!=="string"||Number.isNaN(Date.parse(x.at))||typeof x.succeeded!=="boolean"||typeof x.device!=="string"||x.device.length>60)return null;
  if(x.address!==null&&(typeof x.address!=="string"||!/^[0-9A-Fa-f:.]{2,45}$/.test(x.address)))return null;
  out.push({at:x.at,succeeded:x.succeeded,device:x.device,address:x.address});
 }
 return out;
}
