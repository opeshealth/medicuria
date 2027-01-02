"use client";
/** Review page for changes to departments and services: shows what a change affects before it is approved and published. Calls the facility service
 * through lib/facility-configuration/api. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {Check,RefreshCw} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {moduleLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {REVIEWABLE,STRINGS,actionBlocked,actionsFor,transitionBody} from "../../lib/facility-configuration/hierarchy";
import type {Impact,Strings} from "../../lib/facility-configuration/hierarchy";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {Badge,ConfirmDialog,Panel,StateMessage,TabList,TabPanel} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {M29ScreenFrame,type LoadState} from "./M29ScreenFrame";
import {AREA,fieldWord,fill,isId,type Locale} from "./text";
import {OPEN_RECORD} from "../identity-and-access/admin-it/OlderForms";
import {DetailPanel} from "../ui/DetailPanel";
import styles from "./facility-configuration.module.css";

type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,string|number>};
type Tab="waiting"|"published"|"withdrawn";
const TABS:Record<Tab,string[]>={waiting:["REVIEWED","SERVICE_REVIEWED"],published:["PUBLISHED","SERVICE_PUBLISHED"],withdrawn:["SUPERSEDED"]};
const WORDS={
 en:{lead:"Reviewed changes to departments and services: what they affect, and the decision to publish, withdraw or roll back.",tabs:"Changes by state",
  waiting:"Awaiting publication",published:"Published",withdrawn:"Withdrawn",noneWaiting:"Nothing is waiting for publication.",nonePublished:"Nothing is published yet.",noneWithdrawn:"Nothing has been withdrawn.",
  detailLoading:"Loading what this change affects…",detailFailed:"What this change affects could not be loaded.",area:"Work area",
  confirmBody:"{action}: {name}. The decision is recorded with your name and applies at once.",notDone:"Not done. Nothing was changed; try again.",notAllowed:"Your role cannot take this decision."},
 fr:{lead:"Modifications révisées des services et prestations : ce qu'elles touchent, et la décision de publier, retirer ou revenir en arrière.",tabs:"Modifications par état",
  waiting:"En attente de publication",published:"Publié",withdrawn:"Retiré",noneWaiting:"Rien n'attend de publication.",nonePublished:"Rien n'est encore publié.",noneWithdrawn:"Rien n'a été retiré.",
  detailLoading:"Chargement de ce que cette modification touche…",detailFailed:"Ce que cette modification touche n'a pas pu être chargé.",area:"Domaine",
  confirmBody:"{action} : {name}. La décision est enregistrée avec votre nom et s'applique aussitôt.",notDone:"Non effectué. Rien n'a été modifié ; réessayez.",notAllowed:"Votre rôle ne permet pas de prendre cette décision."}
} satisfies Record<Locale,Record<string,string>>;
const stamp=(v:string|null|undefined)=>!v?"":Number.isNaN(Date.parse(v))?v:showTime(v);
const label=(t:Strings,prefix:"action_"|"blocker_",code:string,locale:Locale)=>(t as Record<string,string>)[prefix+code]||stateWord(locale,code);
const shown=(v:string)=>!v||isId(v)?"—":v;

/** Changes to departments and services after review: what each one affects, and its publication decision. */
export function M29ImpactScreen({name,nameFr}:{name:string;nameFr:string}){
 const [locale,setLocale]=useShellLanguage();
 useFacilityProfile();
 const t=STRINGS[locale],a=AREA[locale],w=WORDS[locale];
 const [state,setState]=useState<LoadState>("loading");
 const [items,setItems]=useState<Item[]>([]);
 const [tab,setTab]=useState<Tab>("waiting");
 const [selected,setSelected]=useState<string|null>(null);
 const [impact,setImpact]=useState<Impact|null>(null);
 const [impactFailed,setImpactFailed]=useState(false);
 const [pending,setPending]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 const loadItems=useCallback(async()=>{
  try{setItems(await call<Item[]>("M29/items?limit=100"));setState("authorized");}
  catch(e){const status=e instanceof OperationsError?e.status:0;setState(status===401?stayOpen("authorized","signin"):status===403?"forbidden":"unavailable");}
 },[]);
 const loadImpact=useCallback(async(id:string)=>{
  setImpact(null);setImpactFailed(false);
  try{setImpact(await call<Impact>("M29/items/"+id+"/impact"));}
  catch(e){if(e instanceof OperationsError&&e.status===401)setState(stayOpen("authorized","signin"));else setImpactFailed(true);}
 },[]);
 useEffect(()=>{void loadItems();},[loadItems]);
 useEffect(()=>{if(selected)void loadImpact(selected);else setImpact(null);},[selected,loadImpact]);
 const queue=items.filter(i=>REVIEWABLE.has(i.status));
 const inTab=(key:Tab)=>queue.filter(i=>TABS[key].includes(i.status));
 const chosen=queue.find(i=>i.id===selected);
 // The drawn register asks for one change: its tab is shown and it opens in front of the list.
 useEffect(()=>{
  const open=(e:Event)=>{
   const item=items.find(i=>i.id===(e as CustomEvent<string>).detail),of=item&&(Object.keys(TABS) as Tab[]).find(k=>TABS[k].includes(item.status));
   if(!item||!of)return;
   e.preventDefault();setTab(of);setNotice(null);setSelected(item.id);
  };
  window.addEventListener(OPEN_RECORD,open);return ()=>window.removeEventListener(OPEN_RECORD,open);
 },[items]);
 const title=(i:Item)=>String(i.fields.title||stateWord(locale,i.recordType));
 const decide=async()=>{
  if(!impact||!pending)return;
  setBusy(true);setNotice(null);
  try{
   // One command id per intent (item, action, version): a retry after a lost answer replays the transition instead of reporting "not done".
   const path="M29/items/"+impact.itemId+"/transitions",intent=requestIntent("POST",path,transitionBody(pending,impact,""));
   try{await call(path,{method:"POST",body:transitionBody(pending,impact,clientIntents.id(intent))});clientIntents.settle(intent,200);}
   catch(e){if(e instanceof OperationsError)clientIntents.settle(intent,e.status);throw e;}
   setNotice({ok:true,text:t.done});
   await loadItems();await loadImpact(impact.itemId);
  }catch(e){setNotice({ok:false,text:e instanceof OperationsError&&(e.status===401||e.status===403)?w.notAllowed:w.notDone});}
  finally{setBusy(false);setPending(null);}
 };
 const tabs=(["waiting","published","withdrawn"] as Tab[]).map(key=>({key,label:w[key],count:inTab(key).length}));
 const empty={waiting:w.noneWaiting,published:w.nonePublished,withdrawn:w.noneWithdrawn};
 const table=(caption:string,head:string[],rows:(string|number)[][])=><div className={styles.tableWrap} role="region" aria-label={caption} tabIndex={0}><table className={styles.table}>
  <thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,n)=><td key={n} data-label={head[n]}>{cell}</td>)}</tr>)}</tbody></table></div>;
 return <M29ScreenFrame screenId="M29-S04" title={locale==="fr"?nameFr:name} lead={w.lead} locale={locale} setLocale={setLocale} state={state}
  onRefresh={()=>{void loadItems();if(selected)void loadImpact(selected);}}>
  <div className={styles.columns}>
   <Panel title={t.queue}>
    <TabList tabs={tabs} active={tab} onChange={key=>{setTab(key);setSelected(null);setNotice(null);}} label={w.tabs} idPrefix="m29-publication"/>
    <TabPanel idPrefix="m29-publication" tabKey={tab} active>
     {inTab(tab).length===0?<StateMessage kind="empty" message={empty[tab]}/>:<ul className={styles.list}>{inTab(tab).map(i=><li key={i.id}>
      <button type="button" className={styles.pick} aria-haspopup="dialog" onClick={()=>{setNotice(null);setSelected(i.id);}}>
       <strong>{title(i)}</strong><Badge tone={tab==="waiting"?"info":tab==="published"?"good":undefined}>{stateWord(locale,i.status)}</Badge>
       <small>{stateWord(locale,i.recordType)} · {t.version} {i.version}</small></button></li>)}</ul>}
    </TabPanel>
   </Panel>
  </div>
  {/* The chosen change opens in front of the queue, not below it. */}
  <DetailPanel open={selected!==null} onClose={()=>{setSelected(null);setNotice(null);}} title={chosen?title(chosen):t.changes} closeLabel={locale==="fr"?"Fermer":"Close"} wide>
    <p className={styles.status} role="status" aria-live="polite">{notice?.ok?notice.text:""}</p>
    {notice&&!notice.ok&&<StateMessage kind="error" message={notice.text}/>}
    {selected&&impactFailed&&<StateMessage kind="error" message={w.detailFailed} action={<button type="button" className="button-secondary" onClick={()=>void loadImpact(selected)}><RefreshCw aria-hidden="true"/>{a.retry}</button>}/>}
    {selected&&!impact&&!impactFailed&&<StateMessage kind="loading" message={w.detailLoading}/>}
    {impact&&<>
     <dl className={styles.values}>
      <div><dt>{a.code}</dt><dd>{impact.key}</dd></div>
      <div><dt>{t.effectiveProposed}</dt><dd>{stamp(impact.proposedEffectiveAt)||t.immediately}</dd></div>
      <div><dt>{t.approval}</dt><dd>{!impact.approval?t.approvalNotNeeded:impact.approval.present?t.approvalPresent+" "+stamp(impact.approval.validUntil):t.approvalMissing}</dd></div>
     </dl>
     <h3>{t.changes}</h3>
     {impact.changes.length===0?<StateMessage kind="empty" message={t.noChanges}/>:
      table(t.changes,[t.field,t.inForce,t.proposed],impact.changes.map(c=>[fieldWord(c.field,locale),shown(c.inForce),shown(c.proposed)]))}
     <h3>{t.dependents}</h3>
     {impact.dependents.length===0?<StateMessage kind="empty" message={t.noDependents}/>:
      table(t.dependents,[w.area,t.type,t.status,t.relation,t.count],impact.dependents.map(d=>[/^M\d{2}$/.test(d.module)?moduleLabel(d.module,locale):stateWord(locale,d.module),stateWord(locale,d.recordType),stateWord(locale,d.status),stateWord(locale,d.relation),d.count]))}
     <h3>{t.descendants}</h3><p>{impact.descendantKeys.length?impact.descendantKeys.join(", "):t.none}</p>
     {impact.publishBlockers.length>0&&<><h3>{t.blockers}</h3><ul className={styles.plain}>{impact.publishBlockers.map(b=><li key={b}>{label(t,"blocker_",b,locale)}</li>)}</ul></>}
     <h3>{t.history}</h3>
     {impact.history.length===0?<StateMessage kind="empty" message={t.none}/>:
      table(t.history,[t.kind,t.effective,t.published,t.superseded],impact.history.map(p=>[stateWord(locale,p.kind),stamp(p.effectiveAt),stamp(p.publishedAt),stamp(p.supersededAt)||"—"]))}
     <div className={styles.toolbar}>{actionsFor(impact.status).map(action=>
      <button key={action} type="button" disabled={busy||actionBlocked(action,impact)} onClick={()=>setPending(action)}><Check aria-hidden="true"/>{label(t,"action_",action,locale)}</button>)}</div>
    </>}
  </DetailPanel>
  <ConfirmDialog open={pending!==null} lang={locale} tone={pending==="PUBLISH"||pending==="PUBLISH_SERVICE"?"primary":"danger"} busy={busy} title={t.confirmTitle} confirmLabel={t.confirm} cancelLabel={t.cancel}
   message={pending&&impact?fill(w.confirmBody,{action:label(t,"action_",pending,locale),name:chosen?title(chosen):impact.key}):""} onConfirm={()=>void decide()} onCancel={()=>setPending(null)}/>
 </M29ScreenFrame>;
}
