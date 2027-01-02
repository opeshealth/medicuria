"use client";
/** Hospital settings, "Waiting for approval": every proposed change, from all services, in one list: the registered settings (SettingsRegister.tsx),
 * the departments and services, the sign-in and access settings, and the document templates. Buttons are for those who may decide; the others read
 * who decides. Each owning service checks the person again. */
import {clientIntents,requestIntent} from "../../lib/uuid";
import {ArrowRight,Check,Printer,RefreshCw,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {screenPath,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import decided from "../../lib/facility-configuration/settings-decided.json";
import ruleNames from "../../lib/facility-configuration/rule-names.json";
import {buyingWaiting,clinicalWaiting,deviceWaiting,evidenceWaiting,governedWaiting,labWaiting,operationsWaiting,portalWaiting,programmesWaiting,registerWaiting,signingWaiting,wardWaiting,type SwitchOff} from "../../lib/facility-configuration/switch-off";
import {changedAt,changedBy,rowsOf} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import {STRINGS,actionBlocked,actionsFor,transitionBody} from "../../lib/facility-configuration/hierarchy";
import type {Impact} from "../../lib/facility-configuration/hierarchy";
import {mayRead,useMayChange} from "../../lib/app-shell/viewer-access";
import {offRequests} from "../../lib/pharmacy/second-person";
import {confidentialWish,onePersonWish,specialtyNames} from "../../lib/specialty/confidential";
import {decideSettings,readSettings,type SettingsRead} from "../../lib/identity-and-access/admin-it/settings";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {settingLabel,settingValue} from "../identity-and-access/admin-it/settings-words";
import {readAuthorities,useMayWork} from "../identity-and-access/admin-it/use-work";
import {Badge,ConfirmDialog,StateMessage} from "../dashboards/kit";
import {printRegister} from "../print/print-register";
import {stateWord} from "../reliability/state-words";
import {plain,settingName,useReads,when,type Read} from "./setting-reads";
import {post} from "./send";
import {AREA,fieldWord,fill,isId,person,type Locale} from "./text";
import styles from "./facility-configuration.module.css";

type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields:Record<string,string|number>};
type Change={field:string;old:string;next:string};
export type Waiting={key:string;what:string;/** The same in one plain sentence, for the overview. */says:string;who:string;when:string;state:string;changes:Change[];blockers:string[];approve?:()=>Promise<boolean>;refuse?:()=>Promise<boolean>;
 /** Approving this step only lets the template be published; it changes nothing in use yet. */publishedLater?:boolean;
 /** Said in place of the buttons: who takes the decision. */decides?:string;
 /** The page that shows the whole change. */reviewScreen?:string};
/** The settings approved on this page (tools/build_facility_settings.py takes them out of the register, so that the page opens without it). */
const DECIDED=decided as unknown as Setting[];
const NONE:string[]=[];
/** A list that did not answer. A part that is not installed here has nothing that waits: that is no failure. */
const unread=(r?:Read)=>r?.state==="failed"&&!r.off;
/** Wishes of the pharmacy to work without a second person (V1582): asked only of a person who may decide them. */
const PHARMACY_RULES="/api/pharmacy/proxy/second-person";
/** A wish to take a specialty off the confidential list (V113): another person sends the same list, or the list in force to refuse it. */
const SPECIALTIES="/api/specialty/proxy/config";
/** Changes of settings that wait in the operations service (V1666), and clinical rules being switched off (V1590). */
const OPERATIONS_WAITING="/api/operations/proxy/facility-settings/proposals",CLINICAL_RULES="/api/hospital-settings/proxy/workflow-rules",LAB_SETTINGS="/api/lab/proxy/lab-settings";
/** Settings of Human Resources, of the kitchen, of the statistics and of the privacy office that two people change. */
const HR_SETTINGS="/api/hr/proxy/facility-settings",KITCHEN_SETTINGS="/api/nutrition/proxy/facility-settings",STATISTICS_SETTINGS="/api/analytics/proxy/facility-settings",PRIVACY_SETTINGS="/api/privacy/proxy/facility-settings",GOVERNED=[HR_SETTINGS,KITCHEN_SETTINGS,STATISTICS_SETTINGS,PRIVACY_SETTINGS];
/** The ward settings (V821), and the rule about readings sent by a device (V1062): each keeps one open proposal. */
const WARD_SETTINGS="/api/beds/proxy/ward-observation-settings",DEVICE_READINGS="/api/clinical/observation-governance/device-verification";
/** The money check of the health programmes that waits to be switched off (V110). */
const PROGRAMME_MONEY="/api/programmes/proxy/facility-settings/proposals";
/** Services that keep their own list of proposals: referrals, insurance, the patient portal, purchasing, signatures and the evidence settings. */
const REFERRAL_SETTINGS="/api/referrals/proxy/register-settings",INSURANCE_SETTINGS="/api/insurance/proxy/register-settings",PORTAL_SETTINGS="/api/patient-portal/proxy/admin/settings",
 BUYING_POLICY="/api/operations/proxy/M21/procurement/policy",SIGNING_SETTINGS="/api/operations/proxy/M31/signing-settings",
 EVIDENCE={m16:"/api/referrals/proxy/evidence/settings",m27:"/api/operations/proxy/M27/authority-evidence/settings",m32:"/api/privacy/proxy/evidence/settings"} as const;
/** Read with the others; an evidence service that is not set up answers 503, and then nothing waits there. */
const OWN_LISTS=[REFERRAL_SETTINGS,INSURANCE_SETTINGS,PORTAL_SETTINGS,BUYING_POLICY,SIGNING_SETTINGS];
const RULE_NAMES=ruleNames as unknown as Record<string,[string,string]>;
const WAITING_STATUS=new Set(["DRAFT","SERVICE_DRAFT","REVIEWED","SERVICE_REVIEWED"]);
const blockerWord=(locale:Locale,code:string)=>(STRINGS[locale] as Record<string,string>)["blocker_"+code]||stateWord(locale,code);

/** One step of a record of the operations service. The command id is kept after a lost answer, so pressing again never decides twice. */
async function transition(module:string,item:Item,action:string):Promise<boolean>{
 const path=module+"/items/"+item.id+"/transitions",body={action,expectedVersion:item.version,fields:{}},intent=requestIntent("POST",path,body);
 try{await call(path,{method:"POST",body:{...body,commandId:clientIntents.id(intent)}});clientIntents.settle(intent,200);return true;}
 catch(e){if(e instanceof OperationsError)clientIntents.settle(intent,e.status);return false;}
}
/** Every change that waits for a second person: proposals on settings, changes to departments and services, sign-in settings and templates.
 * `now`: read them; the page waits with it when it opens on something else. `detail`: also what each change of the departments would do. */
export function useApprovals(locale:Locale,now=true,detail=true){
 const t=AREA[locale];
 const may=useMayWork(),me=useCurrentStaff();
 const pharmacy=useMayChange("pharmacy.config.review");
 const clinicalRules=useMayChange("clinical:workflow_rules"),specialties=useMayChange("m17:approve_config"),hr=useMayChange("m24:rules_manage"),kitchen=useMayChange("m26:settings_manage"),statistics=useMayChange("m28:source_manage"),privacyCases=useMayChange("m32:case_review"),privacyRules=useMayChange("m32:settings_manage"),programmes=useMayChange("programmes:settings:manage"),laboratory=useMayChange("lab:config_propose"),deviceRule=useMayChange("observation:settings_manage");
 const referrals=useMayChange("m16:evidence_configure"),insurance=useMayChange("m20:configure"),portal=useMayChange("m18:portal_settings"),buying=useMayChange("m21:configure"),signing=useMayChange("m31:approve"),mortuary=useMayChange("m27:evidence_configure"),proofs=useMayChange("m32:evidence_configure");
 const {reads,reload:reloadReads}=useReads(now?[...DECIDED.map(s=>s.web.read),OPERATIONS_WAITING,...(clinicalRules?[CLINICAL_RULES,WARD_SETTINGS]:NONE),...(deviceRule?[DEVICE_READINGS]:NONE),...(laboratory?[LAB_SETTINGS]:NONE),...(hr?[HR_SETTINGS]:NONE),...(kitchen?[KITCHEN_SETTINGS]:NONE),...(statistics?[STATISTICS_SETTINGS]:NONE),...(privacyCases||privacyRules?[PRIVACY_SETTINGS]:NONE),...(programmes?[PROGRAMME_MONEY]:NONE),...(pharmacy?[PHARMACY_RULES]:NONE),...(specialties?[SPECIALTIES]:NONE),
  ...(referrals?[REFERRAL_SETTINGS,EVIDENCE.m16]:NONE),...(insurance?[INSURANCE_SETTINGS]:NONE),...(portal?[PORTAL_SETTINGS]:NONE),...(buying?[BUYING_POLICY]:NONE),...(signing?[SIGNING_SETTINGS]:NONE),...(mortuary?[EVIDENCE.m27]:NONE),...(proofs?[EVIDENCE.m32]:NONE)]:NONE);
 const [items,setItems]=useState<Item[]|null>(null);
 const [impacts,setImpacts]=useState<Record<string,Impact>>({});
 const [itemsFailed,setItemsFailed]=useState(false);
 const [signIn,setSignIn]=useState<SettingsRead|null>(null);
 const [templates,setTemplates]=useState<Item[]>([]);
 /** The hospital lets the author approve a template (M31 template_needs_second_person = 0). Unread: another person, as the service asks by default. */
 const [ownTemplates,setOwnTemplates]=useState(false);
 const [othersFailed,setOthersFailed]=useState(false);
 /** The two lists other jobs hold: each is asked only of a person who may read it, and a refusal is not a failed read. */
 const loadOthers=useCallback(async()=>{
  const settings=async()=>{
   if(!(await readAuthorities())?.includes("ONBOARD"))return true;
   const r=await readSettings();
   if(r.ok)setSignIn(r.data);
   return r.ok||r.status===403;
  };
  const forms=async()=>{
   if(!mayRead("adminSteps"))return true;
   try{setTemplates((await call<Item[]>("M31/items?limit=100")).filter(i=>i.recordType==="TEMPLATE"&&(i.status==="DRAFT"||i.status==="APPROVED")));
    const rules=await call<{settings?:{key?:string;value?:unknown}[]}>("M31/facility-settings").catch(()=>null);
    setOwnTemplates(rules?.settings?.find(s=>s.key==="template_needs_second_person")?.value===0);return true;}
   catch(e){return e instanceof OperationsError&&e.status===403;}
  };
  const read=await Promise.all([settings(),forms()]);
  setOthersFailed(read.includes(false));
 },[]);
 const loadItems=useCallback(async()=>{
  try{
   const all=(await call<Item[]>("M29/items?limit=100")).filter(i=>WAITING_STATUS.has(i.status));
   setItems(all);setItemsFailed(false);
  }catch(e){const denied=e instanceof OperationsError&&(e.status===401||e.status===403);setItems(denied?[]:null);setItemsFailed(!denied);}
 },[]);
 useEffect(()=>{if(now){void loadItems();void loadOthers();}},[now,loadItems,loadOthers]);
 // One read for each change that can be published, so only where the changes are decided.
 useEffect(()=>{
  if(!detail||!items)return;
  let left=false;
  void Promise.all(items.filter(i=>!i.status.endsWith("DRAFT")).map(i=>call<Impact>("M29/items/"+i.id+"/impact").catch(()=>null))).then(found=>{
   if(!left)setImpacts(Object.fromEntries(found.filter((x):x is Impact=>x!==null).map(x=>[x.itemId,x])));});
  return ()=>{left=true;};
 },[detail,items]);
 const reload=useCallback(()=>{reloadReads();void loadItems();void loadOthers();},[reloadReads,loadItems,loadOthers]);
 /** One row per waiting proposal, with the value in use beside it when the owning page reports one, so the approver sees what would change. */
 const rows=useMemo(()=>{
  const out:Waiting[]=[];
  for(const s of DECIDED){
   const read=reads[s.web.read],d=s.web.decision!;
   if(read?.state!=="ready")continue;
   const all=rowsOf(read.data);
   // The entry in use for the same document and language, when the page that owns the setting reports one.
   const keys=(s.web.write?.fields??[]).filter(f=>f.type==="select"&&f.required).map(f=>f.name);
   for(const row of all.filter(r=>r[d.statusField]===d.statusValue)){
    const before=keys.length?all.find(r=>r!==row&&r[d.statusField]!==d.statusValue&&keys.every(k=>r[k]===row[k])):undefined;
    out.push({key:s.key+":"+String(row[d.idField]),what:settingName(s,locale),says:fill(t.waitsSecond,{name:settingName(s,locale)}),who:person(changedBy(row),t)||t.notSaid,when:when(changedAt(row))||t.notSaid,state:t.awaitingSecond,blockers:[],
     changes:[{field:"",old:before?plain(before,locale):t.nothingBefore,next:plain(row,locale)}],
     // One key per approval intent: kept after a lost answer (status 0 or 5xx) so pressing Approve again is a replay, not a second decision.
     approve:async()=>{const path=d.path.replace("{id}",encodeURIComponent(String(row[d.idField]))),intent=requestIntent("POST",path,{});
      const status=await post(path,{},clientIntents.id(intent)).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;}});
   }
  }
  const rules=reads[PHARMACY_RULES];
  if(rules?.state==="ready")for(const q of offRequests(rules.data)){
   const name=q.name[locale==="fr"?1:0],mine=!!me&&q.by.toLowerCase()===me.toLowerCase();
   const decide=async(approve:boolean)=>{const path="/api/pharmacy/proxy/second-person/requests/"+encodeURIComponent(q.id.toLowerCase())+"/decision",intent=requestIntent("POST",path,{approve});
    const status=await post(path,{approve},clientIntents.id(intent)).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;};
   out.push({key:"m13.secondPerson:"+q.id,what:name+(q.reason?" ("+q.reason+")":""),says:fill(t.waitsSecond,{name}),who:person(q.by,t)||t.notSaid,when:when(q.at)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:[{field:"",old:locale==="fr"?"Deux personnes":"Two people",next:locale==="fr"?"Une seule personne":"One person"}],
    decides:mine?t.otherDecides:undefined,approve:mine?undefined:()=>decide(true),refuse:()=>decide(false)});
  }
  const kept=reads[SPECIALTIES]?.state==="ready"?confidentialWish(reads[SPECIALTIES].data):null;
  if(kept){
   const name=locale==="fr"?"Spécialités gardées à part (confidentielles)":"Specialties kept apart (confidential)";
   const send=async(codes:string,reason:string)=>{const path="/api/specialty/proxy/cfg-confidential",body={codes,expectedVersion:kept.version,reason},intent=requestIntent("POST",path,body);
    const status=await post(path,body,clientIntents.id(intent)).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;};
   out.push({key:"m17.confidential:"+kept.version,what:name+" ("+kept.reason+")",says:fill(t.waitsSecond,{name}),who:person(kept.by,t)||t.notSaid,when:when(kept.at)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:[{field:"",old:specialtyNames(kept.now,locale),next:specialtyNames(kept.codes,locale)}],
    decides:kept.mine?t.otherDecides:undefined,approve:kept.mine?undefined:()=>send(kept.codes,"Agreed: "+kept.reason.slice(0,280)),refuse:()=>send(kept.now,"Kept as it was")});
  }
  const alone=reads[SPECIALTIES]?.state==="ready"?onePersonWish(reads[SPECIALTIES].data):null;
  if(alone){
   const name=locale==="fr"?"Une seule personne peut activer un programme de spécialité":"One person may switch on a specialty programme";
   const send=async(value:boolean,reason:string)=>{const path="/api/specialty/proxy/cfg-one-person",body={value,expectedVersion:alone.version,reason},intent=requestIntent("POST",path,body);
    const status=await post(path,body,clientIntents.id(intent)).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;};
   out.push({key:"m17.onePerson:"+alone.version,what:name+" ("+alone.reason+")",says:fill(t.waitsSecond,{name}),who:person(alone.by,t)||t.notSaid,when:when(alone.at)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:[{field:"",old:t.off,next:t.on}],
    decides:alone.mine?t.otherDecides:undefined,approve:alone.mine?undefined:()=>send(true,"Agreed: "+alone.reason.slice(0,280)),refuse:()=>send(false,"Kept as it was")});
  }
  const named=(key:string):[string,string]=>RULE_NAMES[key]??[t.notSaid,t.notSaid];
  const asked:SwitchOff[]=[...(reads[OPERATIONS_WAITING]?.state==="ready"?operationsWaiting(reads[OPERATIONS_WAITING].data):[]),
   ...(reads[PROGRAMME_MONEY]?.state==="ready"?programmesWaiting(reads[PROGRAMME_MONEY].data):[]),
   ...(reads[CLINICAL_RULES]?.state==="ready"?clinicalWaiting(reads[CLINICAL_RULES].data,key=>RULE_NAMES[key]??[t.notSaid,t.notSaid]):[]),
   ...(reads[LAB_SETTINGS]?.state==="ready"?labWaiting(reads[LAB_SETTINGS].data,key=>RULE_NAMES[key]??[t.notSaid,t.notSaid]):[]),
   ...(reads[WARD_SETTINGS]?.state==="ready"?wardWaiting(reads[WARD_SETTINGS].data):[]),
   ...(reads[DEVICE_READINGS]?.state==="ready"?deviceWaiting(DEVICE_READINGS,reads[DEVICE_READINGS].data):[]),
   ...GOVERNED.flatMap(url=>reads[url]?.state==="ready"?governedWaiting(url,reads[url].data):[]),
   ...(reads[REFERRAL_SETTINGS]?.state==="ready"?registerWaiting("M16",reads[REFERRAL_SETTINGS].data,named):[]),
   ...(reads[INSURANCE_SETTINGS]?.state==="ready"?registerWaiting("M20",reads[INSURANCE_SETTINGS].data,named):[]),
   ...(reads[PORTAL_SETTINGS]?.state==="ready"?portalWaiting(reads[PORTAL_SETTINGS].data,named):[]),
   ...(reads[BUYING_POLICY]?.state==="ready"?buyingWaiting(reads[BUYING_POLICY].data,named):[]),
   ...(reads[SIGNING_SETTINGS]?.state==="ready"?signingWaiting(reads[SIGNING_SETTINGS].data,named):[]),
   ...(["m16","m27","m32"] as const).flatMap(m=>reads[EVIDENCE[m]]?.state==="ready"?evidenceWaiting(m,EVIDENCE[m],reads[EVIDENCE[m]].data,named):[])];
  for(const q of asked){
   const name=q.name[locale==="fr"?1:0].replace(/ \(1 = [^)]*\)$/,""),mine=q.mine??(!!me&&q.by.toLowerCase()===me.toLowerCase());
   const value=(v:unknown)=>v===true||v===1?t.on:v===false||v===0?t.off:v===null||v===undefined||v===""?t.notSaid:typeof v==="object"?plain({value:v},locale):String(v);
   const decide=async(step:{path:string;body:Record<string,unknown>})=>{const intent=requestIntent("POST",step.path,step.body),id=clientIntents.id(intent);
    // A referral setting is decided for the scope it was read in.
    const scope=step.path.startsWith(REFERRAL_SETTINGS.replace(/s$/,"-decision/"))?reads[REFERRAL_SETTINGS]?.scope:undefined;
    const status=await post(step.path,q.headerOnly?step.body:{...step.body,commandId:id},id,"POST",scope?{"X-Referral-Scope":scope}:{}).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;};
   out.push({key:"setting:"+q.id,what:name+(q.reason?" ("+q.reason+")":""),says:fill(t.waitsSecond,{name}),who:person(q.by,t)||t.notSaid,when:when(q.at)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:q.changes?q.changes.map(c=>({field:c.name[locale==="fr"?1:0],old:c.now===null||c.now===undefined?t.nothingBefore:value(c.now),next:value(c.asked)})):[{field:"",old:value(q.now),next:value(q.asked)}],decides:mine?t.otherDecides:q.elsewhere?q.elsewhere[locale==="fr"?1:0]:q.approve?undefined:t.sameChange,approve:mine||!q.approve?undefined:()=>decide(q.approve!),refuse:mine||!q.refuse?undefined:()=>decide(q.refuse!)});
  }
  for(const i of items??[]){
   const impact=impacts[i.id],draft=i.status.endsWith("DRAFT"),action=actionsFor(i.status)[0];
   const record=i as unknown as Record<string,unknown>;
   const named=String(i.fields.title||stateWord(locale,i.recordType));
   out.push({key:i.id,what:fill(t.cfgChange,{name:named}),says:fill(draft?t.cfgReview:t.cfgPublish,{name:named}),who:person(i.lastActor||i.createdBy,t)||t.notSaid,when:when(changedAt(record))||t.notSaid,
    state:draft?t.awaitingReview:t.awaitingPublication,
    changes:(impact?.changes??[]).map(c=>({field:fieldWord(c.field,locale),old:isId(c.inForce)?"—":c.inForce||t.nothingBefore,next:isId(c.proposed)?"—":c.proposed||t.empty})),
    blockers:impact?impact.publishBlockers.map(b=>blockerWord(locale,b)):[],
    reviewScreen:draft?"M29-S02":!impact||!may("publications.ok")?"M29-S04":undefined,
    decides:may(draft?"services.ok":"publications.ok")?undefined:t.directorDecides,
    approve:!draft&&impact&&action&&!actionBlocked(action,impact)&&may("publications.ok")?async()=>{
     const path="M29/items/"+impact.itemId+"/transitions",intent=requestIntent("POST",path,transitionBody(action,impact,""));
     try{await call(path,{method:"POST",body:transitionBody(action,impact,clientIntents.id(intent))});clientIntents.settle(intent,200);return true;}
     catch(e){if(e instanceof OperationsError)clientIntents.settle(intent,e.status);return false;}
    }:undefined});
  }
  const waiting=signIn?.pending;
  if(signIn&&waiting){
   const mine=signIn.secondPersonRequired&&waiting.proposedBy===me;
   out.push({key:waiting.proposalId,what:t.signInSettings+(waiting.reason?" ("+waiting.reason+")":""),says:fill(t.waitsSecond,{name:t.signInSettings}),who:person(waiting.proposedBy,t)||t.notSaid,when:when(waiting.proposedAt)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:Object.entries(waiting.changes).map(([k,c])=>({field:settingLabel(k,locale),old:settingValue(k,c.from,locale),next:settingValue(k,c.to,locale)})),
    decides:mine?t.otherDecides:undefined,
    approve:mine?undefined:async()=>(await decideSettings(waiting.proposalId,true)).ok,refuse:mine?undefined:async()=>(await decideSettings(waiting.proposalId,false)).ok});
  }
  for(const i of templates){
   const draft=i.status==="DRAFT",holds=may(draft?"templates.send":"templates.ok");
   // The one who wrote or last changed a template neither approves nor refuses it, unless the hospital lets them; the same person may publish what they approved.
   const mine=!ownTemplates&&!!me&&[i.lastActor,...(draft?[i.createdBy]:[])].includes(me);
   out.push({key:i.id,what:fill(t.templateChange,{name:String(i.fields.title||t.notSaid)}),says:fill(draft?t.waitsSecond:t.waitsPublish,{name:fill(t.templateChange,{name:String(i.fields.title||t.notSaid)})}),who:person(i.createdBy,t)||t.notSaid,when:when(changedAt(i as unknown as Record<string,unknown>))||t.notSaid,
    state:draft?t.awaitingSecond:t.awaitingPublication,blockers:[],changes:[],reviewScreen:"M31-S03",publishedLater:draft,
    decides:!holds?t.directorDecides:draft&&mine?t.otherDecides:undefined,
    approve:holds&&!(draft&&mine)?()=>transition("M31",i,draft?"APPROVE":"PUBLISH"):undefined,
    refuse:!draft&&!mine&&may("templates.no")?()=>transition("M31",i,"REJECT"):undefined});
  }
  return out;
 },[reads,items,impacts,signIn,templates,ownTemplates,may,me,locale,t]);
 const pendingReads=DECIDED.some(s=>!reads[s.web.read]||reads[s.web.read].state==="loading");
 const failed=itemsFailed||othersFailed||[OPERATIONS_WAITING,CLINICAL_RULES,LAB_SETTINGS,WARD_SETTINGS,DEVICE_READINGS,PHARMACY_RULES,SPECIALTIES,PROGRAMME_MONEY,...GOVERNED,...OWN_LISTS,...DECIDED.map(s=>s.web.read)].some(url=>unread(reads[url]));
 return {rows,loading:(items===null&&!itemsFailed)||pendingReads,failed,reload};
}
export type Approvals=ReturnType<typeof useApprovals>;

/** One list of the changes awaiting approval: who asked, what, when, the current and the new value, and the decision. */
export function AwaitingApproval({locale,approvals}:{locale:Locale;approvals:Approvals}){
 const t=AREA[locale];
 const [asking,setAsking]=useState<{row:Waiting;refuse:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 const {rows,loading,failed,reload}=approvals;
 const decide=async()=>{
  const step=asking?.refuse?asking.row.refuse:asking?.row.approve;
  if(!asking||!step)return;
  setBusy(true);
  const ok=await step();
  setBusy(false);setAsking(null);setNotice({ok,text:asking.refuse?(ok?t.refused:t.refuseFailed):ok?t.approved:t.approveFailed});
  if(ok)reload();
 };
 const retry=<button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 const print=()=>printRegister({title:t.approvals,filters:failed?[t.approvalsFailed]:[],table:{columns:[t.aWhat,t.aWho,t.aWhen,t.aValues,t.aState],rows:rows.map(r=>[r.what,r.who,r.when,r.changes.map(c=>(c.field?c.field+": ":"")+c.old+" → "+c.next).join(" ; ")||"—",r.blockers.length?t.blocked+": "+r.blockers.join(" ; "):r.state])}},locale);
 return <>
  {rows.length>0&&<div className={styles.toolbar}><button type="button" className="button-secondary" aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{locale==="fr"?"Imprimer la liste":"Print list"}</button></div>}
  {failed&&<StateMessage kind="error" message={t.approvalsFailed} action={retry}/>}
  {notice&&!notice.ok&&<StateMessage kind="error" message={notice.text}/>}
  <p className={styles.status} role="status" aria-live="polite">{notice?.ok?notice.text:""}</p>
  {loading&&rows.length===0?<StateMessage kind="loading" message={t.approvalsLoading}/>:
   rows.length===0?(!failed&&<StateMessage kind="empty" message={t.noneWaiting}/>):
   <div className={styles.tableWrap} role="region" aria-label={t.approvals} tabIndex={0}><table className={styles.table}>
    <thead><tr><th scope="col">{t.aWhat}</th><th scope="col">{t.aWho}</th><th scope="col">{t.aWhen}</th><th scope="col">{t.aValues}</th><th scope="col">{t.aState}</th><th scope="col"><span className="visually-hidden">{t.approve}</span></th></tr></thead>
    <tbody>{rows.map(row=><tr key={row.key}>
     <th scope="row" data-label={t.aWhat}>{row.what}</th>
     <td data-label={t.aWho}>{row.who}</td>
     <td data-label={t.aWhen}>{row.when}</td>
     <td data-label={t.aValues}>{row.changes.length===0?"—":<ul className={styles.change}>{row.changes.map((c,i)=><li key={i}>{c.field&&<strong>{c.field}: </strong>}{c.old} → {c.next}</li>)}</ul>}</td>
     <td data-label={t.aState}><Badge tone={row.blockers.length?"warning":"info"}>{row.blockers.length?t.blocked:row.state}</Badge>
      {row.blockers.length>0&&<ul className={styles.plain}>{row.blockers.map(b=><li key={b}>{b}</li>)}</ul>}</td>
     <td data-label={t.approve}><div className={styles.rowActions}>
      {row.approve&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setNotice(null);setAsking({row,refuse:false});}}><Check aria-hidden="true"/>{t.approve}</button>}
      {row.refuse&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setNotice(null);setAsking({row,refuse:true});}}><X aria-hidden="true"/>{t.refuse}</button>}
      {row.decides&&<span className={styles.note}>{row.decides}</span>}
      {row.reviewScreen&&<Link href={screenPath(row.reviewScreen)}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:screenLabel(row.reviewScreen,locale)})}</Link>}
     </div></td>
    </tr>)}</tbody>
   </table></div>}
  <ConfirmDialog open={asking!==null} lang={locale} tone="primary" busy={busy} title={asking?.refuse?t.refuseAsk:t.approveAsk} confirmLabel={asking?.refuse?t.refuse:t.approve} cancelLabel={t.cancel}
   message={asking?fill(asking.refuse?t.refuseBody:asking.row.publishedLater?t.approveLaterBody:t.approveBody,{what:asking.row.what,who:asking.row.who}):""} onConfirm={()=>void decide()} onCancel={()=>setAsking(null)}/>
 </>;
}
