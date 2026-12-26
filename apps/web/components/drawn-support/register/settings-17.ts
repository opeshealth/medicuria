/**
 * Drawing 17 settings page: each drawn row read and changed in the service that owns it, always as a two-person proposal.
 * - "Chase a payer after" (due): M20 payer_chase_days (insurance registers, V539).
 * - "A second person approves claims" (two): M20 claim_second_person_required (V1300), off for a hospital that never decided.
 * - "Urgent referral answered within" (ans): M16 urgent_referral_answer_hours (referral registers, V502).
 * - "Vehicle check needed before dispatch" (chk): M25 vehicle_check_before_dispatch (operations facility settings, V1270).
 * - "A second person resolves an escalated delay" (esc): M25 escalated_delay_second_person (operations facility settings), off by default.
 * - "A referral needs the patient's consent proof" (cons): M16 referral_consent_required (referral registers, V567), off by default.
 * A value is a number: a toggle is 1 (on) or 0 (off). Nothing is invented: a service that does not answer leaves the row unread.
 */
import {api as insurance} from "../../../lib/insurance/client";
import {api as referrals} from "../../../lib/referrals/client";
import {browserReferralIntents} from "../../../lib/referrals/intents";
import {call as ops} from "../../../lib/facility-configuration/api";
import {uuidV4} from "../../../lib/uuid";
import {mayRead} from "../../../lib/app-shell/viewer-access";

export type DrawnProposal={proposalId:string;value:number|null;reason:string|null;proposedBy:string;status:string};
export type DrawnSettingView={value:number;canEdit:boolean;proposals:DrawnProposal[];version?:number};
export type Answer={ok:true}|{ok:false;error:string};
export type DrawnSettingIO={
 read:()=>Promise<DrawnSettingView|null>;
 propose:(value:number,reason:string,view:DrawnSettingView)=>Promise<Answer>;
 decide:(id:string,approve:boolean,note:string|null)=>Promise<Answer>;
};
type RegProposal={proposalId:string;key?:string;value:unknown;number?:number|null;reason:string|null;proposedBy:string;status:string};
type RegView={value:boolean;canEdit:boolean;settings?:{key:string;value:unknown}[];proposals?:RegProposal[]};

/** The register settings of insurance or referrals, for one key: a yes/no or a number. */
function regIO(read:()=>Promise<RegView|null>,write:(route:string,body:object)=>Promise<Answer>,key:string,kind:"bool"|"number"):DrawnSettingIO{
 const num=(x:RegProposal)=>kind==="number"?(typeof x.number==="number"?x.number:null):typeof x.value!=="boolean"?null:Number(x.value);
 return {
  read:async()=>{
   const v=await read();if(!v)return null;
   const s=v.settings?.find(x=>x.key===key);
   const value=kind==="number"?(typeof s?.value==="number"?s.value:NaN):(typeof s?.value==="boolean"?Number(s.value):NaN);
   if(Number.isNaN(value))return null;
   return {value,canEdit:!!v.canEdit,proposals:(v.proposals??[]).filter(p=>(p.key??"register_single_person_allowed")===key).map(p=>({proposalId:p.proposalId,value:num(p),reason:p.reason,proposedBy:p.proposedBy,status:p.status}))};
  },
  propose:(value,reason)=>write("register-setting-propose",kind==="number"?{key,number:value,reason}:{key,value:value===1,reason}),
  decide:(id,approve,note)=>write("register-setting-decision/"+id,{approve,note}),
 };
}
const insRead=async()=>{const r=await insurance<RegView>("GET","register-settings");return r.ok?r.data:null;};
const insWrite=async(route:string,body:object):Promise<Answer>=>{const r=await insurance<unknown>("POST",route,{body});return r.ok?{ok:true}:{ok:false,error:r.error};};
let refScope="";
// The insurance officer works without the referral or transport rights: those reads are not sent for them.
const refRead=async()=>{if(!mayRead("referrals"))return null;const r=await referrals<RegView>("GET","register-settings");if(r.ok&&r.commandScope)refScope=r.commandScope;return r.ok?r.data:null;};
const refWrite=async(route:string,body:object):Promise<Answer>=>{
 try{
  const ledger=browserReferralIntents(refScope);const intent=await ledger.begin(route,body);
  const r=await referrals<unknown>("POST",route,{body,command:{key:intent.key,scope:refScope}});
  if(r.ok||(r.status>=400&&r.status<500))await ledger.finish(intent.key);
  return r.ok?{ok:true}:{ok:false,error:r.error};
 }catch(e){return {ok:false,error:e instanceof Error?e.message:"referral_storage_unavailable"};}
};
type OpsView={settings:{key:string;value:unknown;version:number}[];canEdit:boolean;proposals?:{proposalId:string;key:string;value:unknown;reason:string|null;proposedBy:string;status:string}[]};
/** Reads, proposes and decides one setting of an operations module. A setting that cannot be read gives null, so the page never shows a guessed value. */
function opsIO(module:string,key:string):DrawnSettingIO{
 return {
  read:async()=>{
   if(module==="M25"&&!mayRead("transport"))return null;
   try{const v=await ops<OpsView>(module+"/facility-settings");const s=v.settings.find(x=>x.key===key);if(!s||typeof s.value!=="number")return null;
    return {value:s.value,version:s.version,canEdit:!!v.canEdit,proposals:(v.proposals??[]).filter(p=>p.key===key).map(p=>({proposalId:p.proposalId,value:typeof p.value==="number"?p.value:null,reason:p.reason,proposedBy:String(p.proposedBy),status:p.status}))};
   }catch{return null;}
  },
  propose:async(value,reason,view)=>{try{await ops(module+"/facility-settings/"+key,{method:"POST",body:{value,expectedVersion:view.version??0,reason,commandId:uuidV4()}});return {ok:true};}catch(e){return {ok:false,error:e instanceof Error?e.message:"operations_unavailable"};}},
  decide:async(id,approve,note)=>{try{await ops(module+"/facility-settings/proposals/"+id+"/decision",{method:"POST",body:{approve,note,commandId:uuidV4()}});return {ok:true};}catch(e){return {ok:false,error:e instanceof Error?e.message:"operations_unavailable"};}},
 };
}
export const SETTINGS_17:Record<string,DrawnSettingIO>={
 due:regIO(insRead,insWrite,"payer_chase_days","number"),
 two:regIO(insRead,insWrite,"claim_second_person_required","bool"),
 ans:regIO(refRead,refWrite,"urgent_referral_answer_hours","number"),
 cons:regIO(refRead,refWrite,"referral_consent_required","bool"),
 chk:opsIO("M25","vehicle_check_before_dispatch"),
 esc:opsIO("M25","escalated_delay_second_person"),
};
