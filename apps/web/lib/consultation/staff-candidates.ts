// Who the administrator may give a consultation room to (M29-S01). Pure, so it is unit tested without a browser.
// A person's account id is the id the clinical service sees when they work (the token's subject), so it is also their register id.
import type {StaffAccount} from "../identity-and-access/staff-accounts.ts";
import type {Practitioner} from "./admin.ts";

/** profession: what the register entry will say; empty only for a registered person whose entry carries none. */
export type Candidate={id:string;name:string;label:string;profession:string;registered:boolean};
/** The profession written in the register for each clinical job of the installed catalogue (deploy/synthetic/init/job-access.catalog).
 * It is a description only: a licence, a privilege and every right are recorded and checked elsewhere. */
export const PROFESSIONS:Readonly<Record<string,string>>={
 JOB_ANAESTHETIST:"ANAESTHETIST",JOB_BLOOD_BANK_SCIENTIST:"BLOOD_BANK_SCIENTIST",JOB_DIETITIAN:"DIETITIAN",JOB_DOCTOR:"DOCTOR",
 JOB_LABORATORY_MANAGER:"LABORATORY_MANAGER",JOB_LABORATORY_SCIENTIST:"LABORATORY_SCIENTIST",JOB_MEDICAL_DIRECTOR:"PHYSICIAN",JOB_NURSE:"NURSE",
 JOB_PHARMACIST:"PHARMACIST",JOB_RADIOGRAPHER:"RADIOGRAPHER",JOB_RADIOLOGIST:"RADIOLOGIST",JOB_SPECIALIST_DOCTOR:"SPECIALIST_DOCTOR",JOB_SURGEON:"SURGEON",
 JOB_THEATRE_NURSE:"THEATRE_NURSE",JOB_TRIAGE_NURSE:"TRIAGE_NURSE",JOB_WARD_MANAGER:"NURSE_MANAGER"};
type Account=Pick<StaffAccount,"user_ref"|"staff_id"|"given_name"|"family_name"|"account_status"|"jobs">;

/** The register, and every approved account with an approved clinical job that is not in it yet; by name. */
export function staffCandidates(register:readonly Practitioner[],accounts:readonly Account[],lang:"en"|"fr"):Candidate[]{
 const known=new Set(register.map(p=>p.practitionerId.toLowerCase())),byId=new Map<string,{account:Account;job:Account["jobs"][number]}>();
 for(const account of accounts){
  const job=account.account_status==="ACTIVE"?account.jobs.find(j=>j.status==="ACTIVE"&&PROFESSIONS[j.code]):undefined;
  if(job)byId.set(account.user_ref.toLowerCase(),{account,job});
 }
 const label=(name:string,id:string)=>{const x=byId.get(id);return x?[name,lang==="fr"?x.job.name_fr:x.job.name_en,x.account.staff_id].filter(Boolean).join(" · "):name;};
 const out:Candidate[]=register.map(p=>({id:p.practitionerId,name:p.displayName,label:label(p.displayName,p.practitionerId.toLowerCase()),profession:p.professionCode??"",registered:true}));
 for(const [id,{account,job}] of byId){
  if(known.has(id))continue;
  const name=[account.given_name,account.family_name].map(x=>x.trim()).filter(Boolean).join(" ");
  if(name)out.push({id,name,label:label(name,id),profession:PROFESSIONS[job.code],registered:false});
 }
 return out.sort((a,b)=>a.label.localeCompare(b.label,lang));
}
export type RegisterEntry={practitionerId:string;displayName:string;professionCode:string};
/**
 * Gives one person their place: the register entry first when there is none, then the room. Each step answers null when done or the refusal.
 * "conflict" means the person is in the register already (an answer was lost, or a colleague was first), so the room is still given.
 */
export async function assignPerson(p:Candidate,register:(entry:RegisterEntry)=>Promise<string|null>,assign:()=>Promise<string|null>):Promise<string|null>{
 if(!p.registered){
  const refused=await register({practitionerId:p.id,displayName:p.name,professionCode:p.profession});
  if(refused&&refused!=="conflict")return refused;
 }
 return assign();
}
