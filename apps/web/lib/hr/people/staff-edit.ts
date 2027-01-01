/**
 * "Edit details" and "Delete staff record" of a staff file (owner, 28 December 2026), as pure functions: what the form starts with, which
 * part changed, and what each part sends. Only a part that changed is sent, each with the version that was read; the HR service decides.
 *  - names and identity      POST staff/{id}/details      (only the changed fields; an emptied field keeps its value)
 *  - contacts, next of kin   POST staff/{id}/profile      (the whole contact card, with its own version)
 *  - hire date               POST staff/{id}/hire-date
 *  - licence or registration POST staff/{id}/credentials  (starts PENDING; another person verifies it)
 */
export type Values=Record<string,string>;
export type StaffPart={givenName:string;familyName:string;hireDate:string;hireDateKnown?:boolean;version:number;identity?:Record<string,unknown>|null};
export type ProfilePart=Record<string,unknown>|null|undefined;

export const IDENTITY_KEYS=["given","family","sex","born","nationality","idtype","idcard","marital"] as const;
export const CONTACT_KEYS=["workPhone","personalPhone","workEmail","personalEmail","addressLine","city","region","country","emergencyName","emergencyRelationship","emergencyPhone"] as const;
export const CREDENTIAL_KEYS=["cKind","cTitle","cNumber","cIssuer","cIssued","cExpires"] as const;
export const CREDENTIAL_KINDS=["LICENCE","REGISTRATION","CERTIFICATE","QUALIFICATION","SPECIALITY"] as const;

const str=(v:unknown)=>v===null||v===undefined?"":String(v);
const trim=(v:string|undefined)=>(v??"").trim();

/** What the form shows when it opens. A hire date that is not known yet is shown empty, never as the loading day. */
export function initialValues(s:StaffPart,profile:ProfilePart):Values{
 const i=s.identity??null,p=profile??null,known=s.hireDateKnown!==false;
 const v:Values={given:s.givenName,family:s.familyName,sex:str(i?.sex),born:str(i?.birthDate).slice(0,10),nationality:str(i?.nationality),idtype:str(i?.idDocumentType),idcard:str(i?.idCard),marital:str(i?.maritalStatus),
  hire:known?str(s.hireDate).slice(0,10):"",hireKnown:known?"1":"0"};
 for(const k of CONTACT_KEYS)v[k]=str(p?.[k]);
 for(const k of CREDENTIAL_KEYS)v[k]="";
 return v;
}
export const changedKeys=(base:Values,now:Values,keys:readonly string[])=>keys.filter(k=>trim(now[k])!==trim(base[k]));

/** Names and identity: the changed fields only. Null when nothing changed. An identity card shown masked (•) is never sent back. */
export function detailsBody(base:Values,now:Values,expectedVersion:number):Record<string,unknown>|null{
 const changed=changedKeys(base,now,IDENTITY_KEYS).filter(k=>trim(now[k])!==""&&!(k==="idcard"&&trim(now[k]).includes("•")));
 if(!changed.length)return null;
 const has=(k:string)=>changed.includes(k)?trim(now[k]):null;
 return {expectedVersion,givenName:has("given"),familyName:has("family"),sex:has("sex"),birthDate:has("born"),nationality:has("nationality"),idCard:has("idcard"),maritalStatus:has("marital"),idDocumentType:has("idtype")};
}
/** Identity fields that were emptied: the service keeps their value, and the form says so. */
export const emptied=(base:Values,now:Values)=>changedKeys(base,now,IDENTITY_KEYS).filter(k=>trim(now[k])==="");

/** Contacts and next of kin: the whole card (the service replaces it), with the version of the card that was read. Null when nothing changed. */
export function profileBody(base:Values,now:Values,profile:ProfilePart):Record<string,unknown>|null{
 if(!changedKeys(base,now,CONTACT_KEYS).length)return null;
 const p=profile??null,out:Record<string,unknown>={expectedVersion:typeof p?.version==="number"?p.version:0,preferredName:p?.preferredName??null,
  languages:p?.languages??[],consultationPoints:p?.consultationPoints??[]};
 for(const k of CONTACT_KEYS)out[k]=trim(now[k])||null;
 return out;
}
/** The hire date: a date given is a known date; "not known yet" sends no date. Null when nothing changed, or when a known date is still empty. */
export function hireDateBody(base:Values,now:Values,expectedVersion:number):Record<string,unknown>|null{
 const known=now.hireKnown!=="0",was=base.hireKnown!=="0";
 if(known===was&&(!known||trim(now.hire)===trim(base.hire)))return null;
 if(known&&!trim(now.hire))return null;
 return known?{expectedVersion,hireDate:trim(now.hire),known:true}:{expectedVersion,known:false};
}
/** A licence, registration or diploma to add. Null: nothing was typed. `missing`: what the service would refuse. */
export function credentialBody(now:Values):{body:Record<string,unknown>}|{missing:string[]}|null{
 if(!CREDENTIAL_KEYS.some(k=>k!=="cKind"&&trim(now[k])))return null;
 const kind=trim(now.cKind),missing:string[]=[];
 if(!(CREDENTIAL_KINDS as readonly string[]).includes(kind))missing.push("cKind");
 if(!trim(now.cTitle))missing.push("cTitle");
 if(!trim(now.cNumber)&&(kind==="LICENCE"||kind==="REGISTRATION"))missing.push("cNumber");
 if(!trim(now.cIssuer)&&kind!=="SPECIALITY")missing.push("cIssuer");
 if(trim(now.cIssued)&&trim(now.cExpires)&&trim(now.cExpires)<trim(now.cIssued))missing.push("cExpires");
 if(missing.length)return {missing};
 return {body:{kind,title:trim(now.cTitle),number:trim(now.cNumber)||null,issuer:trim(now.cIssuer)||null,issuedOn:trim(now.cIssued)||null,expiresOn:trim(now.cExpires)||null,documentRef:null}};
}
/** Anything to save at all. */
export function anythingToSave(base:Values,now:Values):boolean{
 return !!detailsBody(base,now,0)||!!profileBody(base,now,null)||!!hireDateBody(base,now,0)||credentialBody(now)!==null;
}

/** Why a record cannot be deleted: the groups of `409 staff_has_recorded_work` and of GET staff/{id}/removal, in words. */
export const WORK_GROUPS:Record<string,[string,string]>={
 EMPLOYMENT:["employment history (suspended, left, or a dated change applied)","un historique d’emploi (suspension, départ ou changement daté appliqué)"],
 OPEN_REQUEST:["a change that waits for a decision (decide it first)","un changement en attente de décision (à décider d’abord)"],
 ACTED:["actions recorded under this person’s account","des actions enregistrées sous le compte de cette personne"],
 ATTENDANCE:["attendance or gate records","des pointages ou des passages à l’entrée"],
 ROSTER:["shifts in a roster","des gardes dans un planning"],
 LEAVE:["leave requests","des demandes de congé"],
 PAY:["pay lines, payments, advances or adjustments","des lignes de paie, paiements, avances ou éléments variables"],
 CONTRACT:["an approved contract","un contrat approuvé"],
 DEPARTMENT_ROLE:["a post of head or assistant of a department","un poste de chef de service ou d’adjoint"],
 RECORDS:["entries in the staff registers","des inscriptions dans les registres du personnel"],
 STAFF_CARD:["an active identity card (revoke it first)","une carte d’identité active (à révoquer d’abord)"],
 SIGN_IN:["somebody signed in with this staff ID","quelqu’un s’est connecté avec ce matricule"],
 SIGN_IN_UNKNOWN:["the sign-in service did not say whether this staff ID was ever used; try again later","le service de connexion n’a pas dit si ce matricule a déjà servi ; réessayez plus tard"],
};
export const workWords=(groups:readonly string[],fr:boolean):string[]=>groups.map(g=>WORK_GROUPS[g]?.[fr?1:0]??g);
/** Groups that Exit does not answer: they are put right, then the deletion is asked again. */
export const FIX_FIRST=["OPEN_REQUEST","STAFF_CARD","SIGN_IN_UNKNOWN"];
export const exitInstead=(groups:readonly string[])=>groups.some(g=>!FIX_FIRST.includes(g));
export const reasonProblem=(reason:string):boolean=>reason.trim().length<5||reason.trim().length>500;
