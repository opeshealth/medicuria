"use client";
/** Hospital settings, "Waiting for approval": every proposed change, from all services, in one list. Reads through the settings register
 * (SettingsRegister.tsx); each owning service decides who may approve. */
import {clientIntents,requestIntent} from "../../lib/uuid";
import {ArrowRight,Check,RefreshCw} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {screenPath,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import register from "../../lib/facility-configuration/facility-settings.json";
import {changedAt,changedBy,rowsOf} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import {STRINGS,actionBlocked,actionsFor,transitionBody} from "../../lib/facility-configuration/hierarchy";
import type {Impact} from "../../lib/facility-configuration/hierarchy";
import {Badge,ConfirmDialog,StateMessage} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {plain,post,settingName,useReads,when} from "./SettingsRegister";
import {AREA,fieldWord,fill,isId,person,type Locale} from "./text";
import styles from "./facility-configuration.module.css";

type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields:Record<string,string|number>};
type Change={field:string;old:string;next:string};
export type Waiting={key:string;what:string;who:string;when:string;state:string;changes:Change[];blockers:string[];approve?:()=>Promise<boolean>;reviewHref?:string};
const DECIDED=(register as unknown as Setting[]).filter(s=>s.web.decision&&s.web.read&&!s.clinical);
const WAITING_STATUS=new Set(["DRAFT","SERVICE_DRAFT","REVIEWED","SERVICE_REVIEWED"]);
const blockerWord=(locale:Locale,code:string)=>(STRINGS[locale] as Record<string,string>)["blocker_"+code]||stateWord(locale,code);

/** Every change that waits for a second person: proposals on settings, and changes to departments and services. */
export function useApprovals(locale:Locale){
 const t=AREA[locale];
 const {reads,reload:reloadReads}=useReads(DECIDED.map(s=>s.web.read));
 const [items,setItems]=useState<Item[]|null>(null);
 const [impacts,setImpacts]=useState<Record<string,Impact>>({});
 const [itemsFailed,setItemsFailed]=useState(false);
 const loadItems=useCallback(async()=>{
  try{
   const all=(await call<Item[]>("M29/items?limit=100")).filter(i=>WAITING_STATUS.has(i.status));
   setItems(all);setItemsFailed(false);
   const found=await Promise.all(all.filter(i=>!i.status.endsWith("DRAFT")).map(i=>call<Impact>("M29/items/"+i.id+"/impact").catch(()=>null)));
   setImpacts(Object.fromEntries(found.filter((x):x is Impact=>x!==null).map(x=>[x.itemId,x])));
  }catch(e){const denied=e instanceof OperationsError&&(e.status===401||e.status===403);setItems(denied?[]:null);setItemsFailed(!denied);}
 },[]);
 useEffect(()=>{void loadItems();},[loadItems]);
 const reload=useCallback(()=>{reloadReads();void loadItems();},[reloadReads,loadItems]);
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
    reviewHref:draft||!impact?screenPath(draft?"M29-S02":"M29-S04"):undefined,
    approve:!draft&&impact&&action&&!actionBlocked(action,impact)?async()=>{
     const path="M29/items/"+impact.itemId+"/transitions",intent=requestIntent("POST",path,transitionBody(action,impact,""));
     try{await call(path,{method:"POST",body:transitionBody(action,impact,clientIntents.id(intent))});clientIntents.settle(intent,200);return true;}
     catch(e){if(e instanceof OperationsError)clientIntents.settle(intent,e.status);return false;}
    }:undefined});
  }
  return out;
 },[reads,items,impacts,locale,t]);
 const pendingReads=DECIDED.some(s=>!reads[s.web.read]||reads[s.web.read].state==="loading");
 const failed=itemsFailed||DECIDED.some(s=>reads[s.web.read]?.state==="failed");
 return {rows,loading:(items===null&&!itemsFailed)||pendingReads,failed,reload};
}
export type Approvals=ReturnType<typeof useApprovals>;

/** One list of the changes awaiting approval: who asked, what, when, the current and the new value, and the decision. */
export function AwaitingApproval({locale,approvals}:{locale:Locale;approvals:Approvals}){
 const t=AREA[locale];
 const [asking,setAsking]=useState<Waiting|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 const {rows,loading,failed,reload}=approvals;
 const decide=async()=>{
  if(!asking?.approve)return;
  setBusy(true);
  const ok=await asking.approve();
  setBusy(false);setAsking(null);setNotice({ok,text:ok?t.approved:t.approveFailed});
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
      {row.approve&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setNotice(null);setAsking(row);}}><Check aria-hidden="true"/>{t.approve}</button>}
      {row.reviewHref&&<Link href={row.reviewHref}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:screenLabel(row.reviewHref===screenPath("M29-S02")?"M29-S02":"M29-S04",locale)})}</Link>}
     </div></td>
    </tr>)}</tbody>
   </table></div>}
  <ConfirmDialog open={asking!==null} lang={locale} tone="primary" busy={busy} title={t.approveAsk} confirmLabel={t.approve} cancelLabel={t.cancel}
   message={asking?fill(t.approveBody,{what:asking.what,who:asking.who}):""} onConfirm={()=>void decide()} onCancel={()=>setAsking(null)}/>
 </>;
}
