"use client";
/** Hospital settings, "Waiting for approval": every proposed change, from all services, in one list: the registered settings (SettingsRegister.tsx),
 * the departments and services, the sign-in and access settings, and the document templates. Buttons are for those who may decide; the others read
 * who decides. Each owning service checks the person again. */
import {clientIntents,requestIntent} from "../../lib/uuid";
import {ArrowRight,Check,RefreshCw,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {screenPath,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import register from "../../lib/facility-configuration/facility-settings.json";
import {changedAt,changedBy,rowsOf} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import {STRINGS,actionBlocked,actionsFor,transitionBody} from "../../lib/facility-configuration/hierarchy";
import type {Impact} from "../../lib/facility-configuration/hierarchy";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {decideSettings,readSettings,type SettingsRead} from "../../lib/identity-and-access/admin-it/settings";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {settingLabel,settingValue} from "../identity-and-access/admin-it/settings-words";
import {readAuthorities,useMayWork} from "../identity-and-access/admin-it/use-work";
import {Badge,ConfirmDialog,StateMessage} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {plain,post,settingName,useReads,when} from "./SettingsRegister";
import {AREA,fieldWord,fill,isId,person,type Locale} from "./text";
import styles from "./facility-configuration.module.css";

type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields:Record<string,string|number>};
type Change={field:string;old:string;next:string};
export type Waiting={key:string;what:string;who:string;when:string;state:string;changes:Change[];blockers:string[];approve?:()=>Promise<boolean>;refuse?:()=>Promise<boolean>;
 /** Approving this step only lets the template be published; it changes nothing in use yet. */publishedLater?:boolean;
 /** Said in place of the buttons: who takes the decision. */decides?:string;
 /** The page that shows the whole change. */reviewScreen?:string};
const DECIDED=(register as unknown as Setting[]).filter(s=>s.web.decision&&s.web.read&&!s.clinical);
const WAITING_STATUS=new Set(["DRAFT","SERVICE_DRAFT","REVIEWED","SERVICE_REVIEWED"]);
const blockerWord=(locale:Locale,code:string)=>(STRINGS[locale] as Record<string,string>)["blocker_"+code]||stateWord(locale,code);

/** One step of a record of the operations service. The command id is kept after a lost answer, so pressing again never decides twice. */
async function transition(module:string,item:Item,action:string):Promise<boolean>{
 const path=module+"/items/"+item.id+"/transitions",body={action,expectedVersion:item.version,fields:{}},intent=requestIntent("POST",path,body);
 try{await call(path,{method:"POST",body:{...body,commandId:clientIntents.id(intent)}});clientIntents.settle(intent,200);return true;}
 catch(e){if(e instanceof OperationsError)clientIntents.settle(intent,e.status);return false;}
}
/** Every change that waits for a second person: proposals on settings, changes to departments and services, sign-in settings and templates. */
export function useApprovals(locale:Locale){
 const t=AREA[locale];
 const may=useMayWork(),me=useCurrentStaff();
 const {reads,reload:reloadReads}=useReads(DECIDED.map(s=>s.web.read));
 const [items,setItems]=useState<Item[]|null>(null);
 const [impacts,setImpacts]=useState<Record<string,Impact>>({});
 const [itemsFailed,setItemsFailed]=useState(false);
 const [signIn,setSignIn]=useState<SettingsRead|null>(null);
 const [templates,setTemplates]=useState<Item[]>([]);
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
   try{setTemplates((await call<Item[]>("M31/items?limit=100")).filter(i=>i.recordType==="TEMPLATE"&&(i.status==="DRAFT"||i.status==="APPROVED")));return true;}
   catch(e){return e instanceof OperationsError&&e.status===403;}
  };
  const read=await Promise.all([settings(),forms()]);
  setOthersFailed(read.includes(false));
 },[]);
 const loadItems=useCallback(async()=>{
  try{
   const all=(await call<Item[]>("M29/items?limit=100")).filter(i=>WAITING_STATUS.has(i.status));
   setItems(all);setItemsFailed(false);
   const found=await Promise.all(all.filter(i=>!i.status.endsWith("DRAFT")).map(i=>call<Impact>("M29/items/"+i.id+"/impact").catch(()=>null)));
   setImpacts(Object.fromEntries(found.filter((x):x is Impact=>x!==null).map(x=>[x.itemId,x])));
  }catch(e){const denied=e instanceof OperationsError&&(e.status===401||e.status===403);setItems(denied?[]:null);setItemsFailed(!denied);}
 },[]);
 useEffect(()=>{void loadItems();void loadOthers();},[loadItems,loadOthers]);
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
    out.push({key:s.key+":"+String(row[d.idField]),what:settingName(s,locale),who:person(changedBy(row),t)||t.notSaid,when:when(changedAt(row))||t.notSaid,state:t.awaitingSecond,blockers:[],
     changes:[{field:"",old:before?plain(before,locale):t.nothingBefore,next:plain(row,locale)}],
     // One key per approval intent: kept after a lost answer (status 0 or 5xx) so pressing Approve again is a replay, not a second decision.
     approve:async()=>{const path=d.path.replace("{id}",encodeURIComponent(String(row[d.idField]))),intent=requestIntent("POST",path,{});
      const status=await post(path,{},clientIntents.id(intent)).catch(()=>0);clientIntents.settle(intent,status);return status>=200&&status<300;}});
   }
  }
  for(const i of items??[]){
   const impact=impacts[i.id],draft=i.status.endsWith("DRAFT"),action=actionsFor(i.status)[0];
   const record=i as unknown as Record<string,unknown>;
   out.push({key:i.id,what:fill(t.cfgChange,{name:String(i.fields.title||stateWord(locale,i.recordType))}),who:person(i.lastActor||i.createdBy,t)||t.notSaid,when:when(changedAt(record))||t.notSaid,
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
   out.push({key:waiting.proposalId,what:t.signInSettings+(waiting.reason?" ("+waiting.reason+")":""),who:person(waiting.proposedBy,t)||t.notSaid,when:when(waiting.proposedAt)||t.notSaid,state:t.awaitingSecond,blockers:[],
    changes:Object.entries(waiting.changes).map(([k,c])=>({field:settingLabel(k,locale),old:settingValue(k,c.from,locale),next:settingValue(k,c.to,locale)})),
    decides:mine?t.otherDecides:undefined,
    approve:mine?undefined:async()=>(await decideSettings(waiting.proposalId,true)).ok,refuse:mine?undefined:async()=>(await decideSettings(waiting.proposalId,false)).ok});
  }
  for(const i of templates){
   const draft=i.status==="DRAFT",holds=may(draft?"templates.send":"templates.ok");
   // The one who wrote or last changed a template neither approves nor refuses it; the same person may publish what they approved.
   const mine=!!me&&[i.lastActor,...(draft?[i.createdBy]:[])].includes(me);
   out.push({key:i.id,what:fill(t.templateChange,{name:String(i.fields.title||t.notSaid)}),who:person(i.createdBy,t)||t.notSaid,when:when(changedAt(i as unknown as Record<string,unknown>))||t.notSaid,
    state:draft?t.awaitingSecond:t.awaitingPublication,blockers:[],changes:[],reviewScreen:"M31-S03",publishedLater:draft,
    decides:!holds?t.directorDecides:draft&&mine?t.otherDecides:undefined,
    approve:holds&&!(draft&&mine)?()=>transition("M31",i,draft?"APPROVE":"PUBLISH"):undefined,
    refuse:!draft&&!mine&&may("templates.no")?()=>transition("M31",i,"REJECT"):undefined});
  }
  return out;
 },[reads,items,impacts,signIn,templates,may,me,locale,t]);
 const pendingReads=DECIDED.some(s=>!reads[s.web.read]||reads[s.web.read].state==="loading");
 const failed=itemsFailed||othersFailed||DECIDED.some(s=>reads[s.web.read]?.state==="failed");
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
 return <>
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
