/** M01 patient attribute helpers. The browser never picks scope; codes come from the governed list and nothing here validates or formats an identifier. */
export type AttributeKind="IDENTIFIER"|"CONTACT"|"ADDRESS"|"ALIAS"|"OCCUPATION";
export const ATTRIBUTE_KINDS:readonly AttributeKind[]=["IDENTIFIER","CONTACT","ADDRESS","ALIAS","OCCUPATION"];
export type GovernedCode={codeId:string;codeKind:"IDENTIFIER_SYSTEM"|"CONTACT_USE";code:string;labelEn:string;labelFr:string;issuerRequired:boolean;status:"PROPOSED"|"ACTIVE";/** Standard code in use since installation: no approved row of its own. */installed?:boolean};
export type AttributeItem={attributeId:string;kind:AttributeKind;code:string|null;fields:Record<string,string>;createdAt:string};
/** A linked record of this hospital (V1360). attributeId names the link, null for a brother or sister. */
export type FamilyRecord={relation:"PARENT"|"CHILD"|"SIBLING";patientId:string;attributeId:string|null};
export type AttributeForm={kind:AttributeKind;code:string;issuer:string;value:string;line1:string;line2:string;locality:string;region:string;postalCode:string;country:string};
export const EMPTY_FORM:AttributeForm={kind:"IDENTIFIER",code:"",issuer:"",value:"",line1:"",line2:"",locality:"",region:"",postalCode:"",country:""};
export function activeCodes(codes:readonly GovernedCode[],kind:AttributeKind):GovernedCode[]{
 const want=kind==="IDENTIFIER"?"IDENTIFIER_SYSTEM":kind==="CONTACT"?"CONTACT_USE":null;
 return want?codes.filter(c=>c.status==="ACTIVE"&&c.codeKind===want):[];
}
/** Closed request body for one attribute, or null when required input is missing. Only ACTIVE governed codes are accepted. */
export function attributeBody(f:AttributeForm,codes:readonly GovernedCode[],commandId:string):Record<string,string>|null{
 const t=(s:string)=>s.trim();
 const base={commandId,kind:f.kind};
 if(f.kind==="ADDRESS"){
  if(!t(f.line1)&&!t(f.locality))return null;
  const out:Record<string,string>={...base};
  for(const k of ["line1","line2","locality","region","postalCode","country"] as const)if(t(f[k]))out[k]=t(f[k]);
  return out;
 }
 if(!t(f.value))return null;
 if(f.kind==="ALIAS"||f.kind==="OCCUPATION")return {...base,value:t(f.value)};
 const code=activeCodes(codes,f.kind).find(c=>c.code===f.code);
 if(!code)return null;
 if(f.kind==="CONTACT")return {...base,code:code.code,value:t(f.value)};
 if(code.issuerRequired&&!t(f.issuer))return null;
 return t(f.issuer)?{...base,code:code.code,issuer:t(f.issuer),value:t(f.value)}:{...base,code:code.code,value:t(f.value)};
}
export function describe(item:AttributeItem):string{
 if(item.kind==="ADDRESS")return ["line1","line2","locality","region","postalCode","country"].map(k=>item.fields[k]).filter(Boolean).join(", ");
 return item.fields.issuer?item.fields.value+" ("+item.fields.issuer+")":item.fields.value||"";
}
export function searchBody(name:string,dob:string):{legalName:string;dateOfBirth:string}|null{
 const n=name.trim();
 if(n.length<3||n.length>200||!/\s/.test(n)||!/^\d{4}-\d{2}-\d{2}$/.test(dob)||Number.isNaN(Date.parse(dob)))return null;
 return {legalName:n,dateOfBirth:dob};
}
