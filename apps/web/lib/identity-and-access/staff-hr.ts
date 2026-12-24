/**
 * What the staff account screens need from Human Resources: the staff files (with the sign-in staff ID HR gave), the departments, who is already
 * linked to an account, and the link of a new account to its staff file. HR owns all of it; a second person of HR decides each link (V1540).
 */
import {call as hr,newKey,type Result} from "../hr/client";
import {mayRead} from "../app-shell/viewer-access";
import {loadAllStaff,loadOrg,loadStaffPage,type Org} from "../hr/people/source";
import {decideAccount,decideChange,decideJob,oneByOne,type HrPerson,type OnboardingIdentity,type Request,type StaffAccount} from "./staff-accounts";

export type HrStaff={people:HrPerson[];linked:Set<string>;org:Org};
export async function loadHrStaff():Promise<Result<HrStaff>>{
 if(!mayRead("hrStaff"))return {ok:false,kind:"forbidden",status:403,code:"forbidden",details:[]};
 const [org,staff,directory]=await Promise.all([loadOrg(),loadAllStaff(),hr<{items:{id:string;userRef:string|null}[]}>("GET","staff-directory")]);
 if(!org.ok)return org;
 if(!staff.ok)return staff;
 if(!directory.ok)return directory;
 return {ok:true,status:200,data:{people:staff.data,linked:new Set(directory.data.items.filter(x=>x.userRef).map(x=>x.id)),org:org.data}};
}
/** The staff file that carries this sign-in staff ID, or null. */
export async function staffFileOf(staffId:string):Promise<Result<HrPerson|null>>{
 const r=await loadStaffPage({q:staffId,page:0,size:25});
 return r.ok?{ok:true,status:r.status,data:r.data.items.find(x=>x.staffId?.toUpperCase()===staffId.toUpperCase())??null}:r;
}
/** Identity document and employment reference of a staff file. The service decides who sees them, masks the number and records the reading. */
export const onboardingIdentity=(staffFileId:string)=>hr<OnboardingIdentity>("GET","staff/"+encodeURIComponent(staffFileId)+"/onboarding-identity");
/** The administrator who prepared the account asks HR for the link. Asking again changes nothing. */
export const askHrLink=(staffFileId:string,userRef:string)=>hr<unknown>("POST","staff/"+encodeURIComponent(staffFileId)+"/account-link",{key:newKey(),body:{userRef}});

export type HrLink={id:string;userRef:string;version:number;own:boolean};
export async function linksWaiting():Promise<Result<HrLink[]>>{
 // Known not to be this job's list: answered as the service would, without asking.
 if(!mayRead("hrProfileReviews"))return {ok:false,kind:"forbidden",status:403,code:"forbidden",details:[]};
 const r=await hr<{links?:HrLink[]}>("GET","profile-reviews");
 return r.ok?{ok:true,status:r.status,data:r.data.links??[]}:r;
}
export type LinkOutcome="done"|"none"|"later"|"failed";
/** Decides the link of this very account with the account itself. "none": nothing waits; "later": another person of HR has to do it. */
export async function decideHrLink(account:StaffAccount,links:readonly HrLink[],approve:boolean,note?:string):Promise<LinkOutcome>{
 const link=links.find(x=>x.userRef===account.user_ref);
 if(!link)return "none";
 if(link.own)return "later";
 const r=await hr<unknown>("POST","account-links/"+link.id+"/decision",{key:newKey(),body:{expectedVersion:link.version,approve,note:note||undefined}});
 // The HR service links an approved account by itself (AccountLinkWorker). When it was quicker, or this person may not decide the link, nothing
 // is left for anybody to do: 409 is its "already decided".
 return r.ok||(approve&&r.status===409)?"done":r.status===403?"later":"failed";
}
export type Outcome={key:string;name:string;ok:boolean;code:string;link:LinkOutcome|null};
export const personOf=(a:{given_name:string;family_name:string})=>a.given_name+" "+a.family_name;
/**
 * Decides several requests, one after the other: each is its own audited command and a refusal never stops the rest. After a decision on a whole
 * account the HR link that waits for it is decided too, when this person may; otherwise it stays in the HR waiting list as the next step.
 */
export async function decideRequests(requests:readonly Request[],approve:boolean,note:string,progress?:(done:number)=>void):Promise<Outcome[]>{
 const found=requests.some(r=>!r.job&&!r.change)?await linksWaiting():null;
 const links=found?.ok?found.data:null;
 const done=await oneByOne<Request,unknown>(requests,r=>r.change?decideChange(r.change.change_id,approve,note):r.job?decideJob(r.job.assignment_id,approve,note):decideAccount(r.account.account_id,approve,note),progress);
 const out:Outcome[]=[];
 for(const {item,result} of done)out.push({key:item.key,name:personOf(item.account),ok:result.ok,code:result.ok?"":result.code,
  link:!result.ok||item.job||item.change?null:links?await decideHrLink(item.account,links,approve,note):"later"});
 return out;
}
