/** Public hospital identity (contract medicuria-m29-public-hospital-identity-v1): the only fields a visitor who is not signed in may see. */
export type PublicIdentity={configured:boolean;hospitalName:string|null;city:string|null;address:string|null;phone:string|null;email:string|null;sealMediaType:string|null;sealBase64:string|null;defaultLanguage:"en"|"fr"|null};
export const NONE:PublicIdentity={configured:false,hospitalName:null,city:null,address:null,phone:null,email:null,sealMediaType:null,sealBase64:null,defaultLanguage:null};
const text=(x:unknown,max:number)=>typeof x==="string"&&x.trim()&&x.length<=max?x.trim():null;

/** Keeps only the public fields, with the contract's limits. Used by the public route and its node test. */
export function publicIdentity(d:unknown):PublicIdentity{
 if(!d||typeof d!=="object"||(d as {configured?:unknown}).configured!==true)return NONE;
 const v=d as Record<string,unknown>;
 const png=v.sealMediaType==="image/png"&&typeof v.sealBase64==="string"&&/^[A-Za-z0-9+/=]{1,88000}$/.test(v.sealBase64);
 return {configured:true,hospitalName:text(v.hospitalName,160),city:text(v.city,120),address:text(v.address,300),phone:text(v.phone,60),email:text(v.email,160),
  sealMediaType:png?"image/png":null,sealBase64:png?v.sealBase64 as string:null,
  defaultLanguage:v.defaultLanguage==="en"||v.defaultLanguage==="fr"?v.defaultLanguage:null};
}

