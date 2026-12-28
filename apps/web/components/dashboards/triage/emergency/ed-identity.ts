"use client";
/**
 * Emergency file identity (drawn 10-emergency patient file: "Identity and contacts", "More details", "Link to an existing record") through the
 * registry API (M01): read/{patientId} for the current record and its revision, demographics/{patientId} for a change (the same command the
 * reception's "Correct details" uses), search for the known-patient match. The registry decides permission, revision and governed reasons; one
 * command id per intended change, kept until the registry answers, so a retry never applies twice. Sex is male or female only.
 */
import {bff} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";

export type RegistryDetail={revision:number;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null;language?:string;identityStatus?:string;birthInformation?:string};
export type IdentityPatch={legalName?:string;administrativeSex?:"male"|"female";estimatedAgeYears?:number;dateOfBirth?:string;language?:"en"|"fr"};

export async function readIdentity(patientId:string):Promise<RegistryDetail|"denied"|"unavailable">{
 // A read that never answers ends as failed: the wristband waits for it.
 const late=new Promise<null>(done=>AbortSignal.timeout(30000).addEventListener("abort",()=>done(null),{once:true}));
 const r=await Promise.race([bff<RegistryDetail>("registry","GET","read/"+patientId),late]);
 if(!r)return "unavailable";
 return r.ok?r.data:r.status===401||r.status===403?"denied":"unavailable";
}

const keys=new Map<string,string>();
/** Applies the patch on top of the record as read now; returns null when saved, else a refusal word key. */
export async function saveIdentity(patientId:string,patch:IdentityPatch):Promise<null|"stale"|"forbidden"|"unavailable"|"nothing"> {
 const d=await readIdentity(patientId);
 if(d==="denied")return "forbidden";if(d==="unavailable")return "unavailable";
 const legalName=patch.legalName?.trim()||d.legalName||"";
 const sex=patch.administrativeSex??(d.administrativeSex==="male"||d.administrativeSex==="female"?d.administrativeSex:undefined);
 const dob=patch.dateOfBirth??d.dateOfBirth??null;
 const age=dob?null:patch.estimatedAgeYears??d.estimatedAgeYears??null;
 const language=patch.language??(d.language==="en"?"en":"fr");
 const changed=legalName!==(d.legalName??"")||sex!==(d.administrativeSex??undefined)||dob!==(d.dateOfBirth??null)||age!==(d.estimatedAgeYears??null)||language!==d.language;
 if(!changed)return "nothing";
 const body={expectedRevision:d.revision,correction:false,reasonCode:language!==d.language&&legalName===(d.legalName??"")&&dob===(d.dateOfBirth??null)?"LANGUAGE_UPDATE":"DATA_ENTRY_ERROR",
  legalName,dateOfBirth:dob,estimatedAgeYears:age,birthInformation:dob?"KNOWN":age!=null?"ESTIMATED_AGE":"UNKNOWN",language,...(sex?{administrativeSex:sex}:{})};
 const intent=patientId+JSON.stringify(body);let id=keys.get(intent);if(!id){id=uuidV4();keys.set(intent,id);}
 const r=await bff("registry","POST","demographics/"+patientId,{body:{commandId:id,...body},idempotencyKey:id});
 if(r.ok||r.status!==0)keys.delete(intent);
 if(r.ok)return null;
 return r.status===409||r.status===412?"stale":r.status===403?"forbidden":"unavailable";
}

/** Known-patient candidates for "Link to an existing record" (registry search by name). */
export async function searchRecords(legalName:string):Promise<{patientId:string;legalName:string|null;dateOfBirth:string|null}[]>{
 if(legalName.trim().length<2)return [];
 const r=await bff<{items:{patientId:string;legalName?:string|null;dateOfBirth?:string|null}[]}>("registry","POST","search",{body:{legalName:legalName.trim()}});
 return r.ok&&Array.isArray(r.data.items)?r.data.items.slice(0,20).map(x=>({patientId:x.patientId,legalName:x.legalName??null,dateOfBirth:x.dateOfBirth??null})):[];
}
