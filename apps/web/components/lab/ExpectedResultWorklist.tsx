"use client";
/**
 * Results a clinician is still waiting for: every ordered test is followed until its report arrives. The list loads when the page opens
 * and refreshes itself. A hand-over takes effect only when the other clinician accepts it. The laboratory service decides who may read
 * this list; a role without access simply does not see the section.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {CalendarClock,Check,ChevronLeft,ChevronRight,ClipboardCheck,PhoneCall,RefreshCw,RotateCw,Send,X} from "lucide-react";
import {Badge,FacilityDateTimeInput,Field,FormSection,InFrontDialog,Panel,StateMessage,TabList,TabPanel,WithInFrontConfirm,WorklistTable,useConfirmDialog} from "../dashboards/kit";
import {bff,uuid} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {staffName} from "../notes/use-staff-names";
import {useStaffNames} from "./lab-kit";
import {plainCode} from "./lab-text";
import {uuidV4} from "../../lib/uuid";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import css from "./lab-workspace.module.css";

const copy={
 en:{title:"Results I am waiting for",intro:"Each ordered test stays here until its report arrives. A hand-over takes effect when the other clinician accepts it.",views:"Follow-up lists",
  assigned:"Assigned to me",offered:"Offered to me",overdue:"Overdue",refresh:"Refresh list",retry:"Try again",waiting:"Loading…",empty:"Nothing waiting here.",
  unavailable:"The list could not be loaded. Nothing was changed.",stale:"The list could not be refreshed, so it may be out of date.",signin:"Sign in again to see your list.",
  choose:"Review",close:"Close",patient:"Patient",test:"Test",owner:"Clinician responsible",time:"Due",noDue:"No due date",late:"Late",onTime:"On time",state:"State",notSet:"Not set",action:"Action",dueBtn:"Set due date",chaseBtn:"Record follow-up",offerBtn:"Hand over",
  policy:"Approved policy reference and version",policyHint:"As written in the hospital's approved policy.",last:"Last follow-up",pending:"Offered to",
  planSection:"Date the result is due",deadline:"Due date and time",plan:"Record due date",
  offerSection:"Hand over to another clinician",person:"Receiving clinician",pick:"Choose a clinician",send:"Offer hand-over",
  noDirectory:"The list of clinicians could not be read, so a hand-over cannot be offered.",noneAvailable:"No other clinician is registered.",
  accept:"Accept responsibility",acceptConfirm:"Accept responsibility for following this result?",decline:"Decline",
  chaseSection:"Follow up with the laboratory",outcome:"What happened",pickOutcome:"Choose what happened",contacted:"Laboratory contacted",missed:"No answer",escalated:"Escalated",contact:"Record follow-up",
  saved:"Saved.",conflict:"This item changed. Check it again before acting.",unknown:"No answer was received. The list was refreshed: check the item before trying again.",refused:"Not saved. Refresh the list and check your access.",
  next:"Next page",prev:"Previous page"},
 fr:{title:"Résultats que j’attends",intro:"Chaque examen demandé reste ici jusqu’à l’arrivée de son compte rendu. Un transfert prend effet lorsque l’autre clinicien l’accepte.",views:"Listes de suivi",
  assigned:"Sous ma responsabilité",offered:"Proposés à mon attention",overdue:"En retard",refresh:"Actualiser la liste",retry:"Réessayer",waiting:"Chargement…",empty:"Rien en attente ici.",
  unavailable:"La liste n’a pas pu être chargée. Rien n’a été modifié.",stale:"La liste n’a pas pu être actualisée ; elle n’est peut-être plus à jour.",signin:"Reconnectez-vous pour consulter votre liste.",
  choose:"Examiner",close:"Fermer",patient:"Patient",test:"Examen",owner:"Clinicien responsable",time:"Échéance",noDue:"Pas d’échéance",late:"En retard",onTime:"Dans les délais",state:"État",notSet:"Non définie",action:"Action",dueBtn:"Fixer l’échéance",chaseBtn:"Noter un suivi",offerBtn:"Transmettre",
  policy:"Référence et version de la politique approuvée",policyHint:"Telle qu’elle figure dans la politique approuvée de l’hôpital.",last:"Dernier suivi",pending:"Proposé à",
  planSection:"Fixer la date à laquelle le résultat est attendu",deadline:"Date et heure d’échéance",plan:"Enregistrer l’échéance",
  offerSection:"Transférer à un autre clinicien",person:"Clinicien destinataire",pick:"Choisir un clinicien",send:"Proposer le transfert",
  noDirectory:"La liste des cliniciens n’a pas pu être lue ; le transfert ne peut pas être proposé.",noneAvailable:"Aucun autre clinicien n’est inscrit.",
  accept:"Accepter la responsabilité",acceptConfirm:"Accepter la responsabilité du suivi de ce résultat ?",decline:"Refuser",
  chaseSection:"Enregistrer un suivi auprès du laboratoire",outcome:"Ce qui s’est passé",pickOutcome:"Choisir ce qui s’est passé",contacted:"Laboratoire contacté",missed:"Sans réponse",escalated:"Escaladé",contact:"Enregistrer le suivi",
  saved:"Enregistré.",conflict:"Cet élément a changé. Vérifiez-le de nouveau avant d’agir.",unknown:"Aucune réponse reçue. La liste a été actualisée : vérifiez l’élément avant de réessayer.",refused:"Non enregistré. Actualisez la liste et vérifiez vos droits.",
  next:"Page suivante",prev:"Page précédente"},
} as const;
type Language=keyof typeof copy;
const VIEWS=["assigned","offered","overdue"] as const;
type View=(typeof VIEWS)[number];
/** What the opened item is for: one of the three drawn buttons, or the answer to a hand-over offered to the reader. */
type Task="due"|"chase"|"offer"|"answer";
type Row={itemId:string;orderId:string;patientId:string;testCode:string;ownerId:string;offeredTo:string|null;revision:number;dueAt:string|null;policyRef:string|null;relationship:"OWNER"|"OFFERED";timing:"EXPECTED"|"OVERDUE"|"POLICY_REQUIRED";lastChaseOutcome:string|null;lastChasedAt:string|null};
const OUTCOMES=["CONTACTED_LAB","NO_RESPONSE","ESCALATED"] as const;
const POLICY_REF=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,159}$/;
const PAGE=100;
function valid(row:Row){
 return row&&[row.itemId,row.orderId,row.patientId,row.ownerId].every(id=>typeof id==="string"&&uuid.test(id))&&
  (row.offeredTo===null||uuid.test(row.offeredTo))&&typeof row.testCode==="string"&&Number.isSafeInteger(row.revision)&&row.revision>=0&&
  ["OWNER","OFFERED"].includes(row.relationship)&&["EXPECTED","OVERDUE","POLICY_REQUIRED"].includes(row.timing)&&
  (row.dueAt===null?row.policyRef===null&&row.timing==="POLICY_REQUIRED":Number.isFinite(Date.parse(row.dueAt))&&typeof row.policyRef==="string"&&row.timing!=="POLICY_REQUIRED");
}
type Read={rows:Row[]}|{failed:number};
async function read(route:string):Promise<Read>{
 const r=await bff<{items:Row[]}>("lab","GET",route);
 if(!r.ok)return {failed:r.status};
 const found=r.data?.items;
 return Array.isArray(found)&&found.length<=PAGE&&found.every(valid)&&new Set(found.map(row=>row.itemId)).size===found.length?{rows:found}:{failed:0};
}

export function ExpectedResultWorklist({lang}:{lang:Language}){
 const t=copy[lang],directory=useStaffNames();
 const {ask,dialog}=useConfirmDialog(lang);
 const [view,setView]=useState<View>("assigned"),[trail,setTrail]=useState<string[]>([]);
 const [lists,setLists]=useState<Record<View,Row[]>|null>(null),[later,setLater]=useState<Row[]|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"failed"|"signin"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [task,setTask]=useState<Task>("chase");
 const [selected,setSelected]=useState(""),[notice,setNotice]=useState<"saved"|"conflict"|"unknown"|"refused"|null>(null),[saving,setSaving]=useState(false);
 const [due,setDue]=useState(""),[policy,setPolicy]=useState(""),[recipient,setRecipient]=useState(""),[outcome,setOutcome]=useState("");
 const [testNames,setTestNames]=useState<Record<string,string>>({});
 const pending=useRef(false),last=useRef<{key:string;id:string}|null>(null),alive=useRef(true),ticket=useRef(0);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{void bff<{versions:Record<string,unknown>[]}>("lab","GET","config/TEST").then(r=>{
  if(alive.current&&r.ok&&Array.isArray(r.data?.versions))setTestNames(Object.fromEntries(r.data.versions.filter(v=>v.status==="ACTIVE"&&typeof v.testCode==="string"&&typeof v.display==="string"&&v.display).map(v=>[v.testCode as string,v.display as string])));
 });},[]);
 const after=trail[trail.length-1]??"";
 // The three first pages are read together so each tab can show its count; a later page is read for the open tab only.
 const load=useCallback(async()=>{
  const mine=++ticket.current;
  const [first,page]=await Promise.all([Promise.all(VIEWS.map(v=>read("expected-results/"+v))),after?read("expected-results/"+view+"/after/"+after):Promise.resolve(null)]);
  if(!alive.current||mine!==ticket.current)return;
  const failures=[...first,...(page?[page]:[])].flatMap(r=>"failed" in r?[r.failed]:[]);
  if(failures.includes(401)){setState("signin");return;}
  if(failures.length&&failures.every(status=>status===403)){setState("hidden");return;}
  if(failures.length){setStale(true);setState(s=>s==="ready"?"ready":"failed");return;}
  setLists(Object.fromEntries(VIEWS.map((v,i)=>[v,(first[i] as {rows:Row[]}).rows])) as Record<View,Row[]>);
  setLater(page&&"rows" in page?page.rows:null);setStale(false);setState("ready");
 },[view,after]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!saving);
 const items=lists?(after?later??[]:lists[view]):[];
 const patientName=usePatientNames(items.map(i=>i.patientId));
 const nameOf=(code:string)=>testNames[code]??plainCode(code);
 const row=items.find(i=>i.itemId===selected),people=directory.people.filter(p=>p.practitionerId!==row?.ownerId);
 const labelOutcome=(value:string|null)=>value==="CONTACTED_LAB"?t.contacted:value==="NO_RESPONSE"?t.missed:value==="ESCALATED"?t.escalated:"—";
 function select(id:string,next:Task="chase"){setSelected(id);setTask(next);setNotice(null);setDue("");setPolicy("");setRecipient("");setOutcome("");}
 function go(next:View,cursors:string[]){setView(next);setTrail(cursors);setLater(null);select("");}
 /** Sends one step on an awaited result with the revision read. A lost answer is shown as unknown, not as refused, and the same step keeps its id. */
 async function send(action:string,fields:Record<string,string>={}){
  if(!row||pending.current)return;
  // The same action on the same item keeps its command reference, so sending it twice is recorded once.
  const key=JSON.stringify([row.itemId,row.revision,action,fields]);
  if(last.current?.key!==key)last.current={key,id:uuidV4()};
  pending.current=true;setSaving(true);setNotice(null);
  try{
   const r=await bff("lab","POST","expected-results/"+row.itemId+"/"+action,{body:{commandId:last.current.id,revision:row.revision,...fields},idempotencyKey:last.current.id});
   if(!alive.current)return;
   if(r.ok){last.current=null;setNotice("saved");setRecipient("");setOutcome("");setDue("");setPolicy("");}
   else setNotice(r.status===409?"conflict":r.status===0||r.status>=500?"unknown":"refused");
   await load();
  }finally{pending.current=false;if(alive.current)setSaving(false);}
 }
 if(state==="hidden")return null;
 const dueOk=Number.isFinite(Date.parse(due))&&POLICY_REF.test(policy.trim());
 const mayOffer=people.some(p=>p.practitionerId===recipient);
 return <Panel title={t.title} description={t.intro} action={state==="ready"?<button type="button" className={css.quiet} disabled={saving} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button>:undefined}>
  {state==="loading"&&<StateMessage kind="loading" message={t.waiting}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin}/>}
  {state==="failed"&&<div role="alert"><StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className={css.secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button>}/></div>}
  {state==="ready"&&lists&&<fieldset className={css.work} disabled={saving} aria-busy={saving}>
   <TabList tabs={VIEWS.map(v=>({key:v,label:t[v],count:lists[v].length,urgent:v==="overdue"}))} active={view} onChange={next=>go(next,[])} label={t.views} idPrefix="lab-expected"/>
   <div aria-live="polite">{notice&&<p className={css.message} data-kind={notice==="saved"?"saved":"problem"} role="status">{t[notice]}</p>}</div>
   {stale&&<div role="alert"><StateMessage kind="unavailable" message={t.stale} action={<button type="button" className={css.secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button>}/></div>}
   <TabPanel idPrefix="lab-expected" tabKey={view} active>
    <div className={css.rowActions}><PrintRowsButton lang={lang} className={css.secondary} disabled={!items.length} make={()=>({title:t.title,filters:[t[view]],
     warnings:[(trail.length>0||items.length===PAGE)&&(lang==="fr"?"Cette feuille contient une page de la liste : il peut y en avoir d’autres.":"This sheet holds one page of the list: there may be more.")],cols:[t.patient,t.test,t.time,t.state],
     rows:items.map(item=>[{text:patientName(item.patientId),strong:true},nameOf(item.testCode),item.dueAt?showTime(item.dueAt):t.notSet,{text:item.timing==="OVERDUE"?t.late:item.dueAt?t.onTime:t.noDue,alert:item.timing==="OVERDUE"}])})}/></div>
    {!items.length?<StateMessage kind="empty" message={t.empty}/>:<WorklistTable caption={t[view]} rows={items} rowKey={item=>item.itemId} rowTone={item=>item.timing==="OVERDUE"?"warning":undefined} columns={[
     {key:"patient",label:t.patient,render:item=>patientName(item.patientId)},
     {key:"test",label:t.test,render:item=>nameOf(item.testCode)},
     {key:"due",label:t.time,render:item=>item.dueAt?showTime(item.dueAt):t.notSet},
     {key:"state",label:t.state,render:item=><Badge tone={item.timing==="OVERDUE"?"warning":item.dueAt?"info":"warning"}>{item.timing==="OVERDUE"?t.late:item.dueAt?t.onTime:t.noDue}</Badge>},
     // Drawn: three buttons a row, each opening its own form. A due date is recorded once (V452), so its button goes when the date is set. An item
     // offered to the reader has one button, to accept or decline it.
     {key:"action",label:t.action,render:item=><span className={css.rowActions}>{item.relationship==="OFFERED"
      ?<button type="button" className={css.secondary} aria-haspopup="dialog" onClick={()=>select(item.itemId,"answer")}><ClipboardCheck aria-hidden="true"/>{t.choose}</button>
      :<>{!item.dueAt&&<button type="button" className={css.secondary} aria-haspopup="dialog" onClick={()=>select(item.itemId,"due")}><CalendarClock aria-hidden="true"/>{t.dueBtn}</button>}
       <button type="button" className={css.secondary} aria-haspopup="dialog" onClick={()=>select(item.itemId,"chase")}><PhoneCall aria-hidden="true"/>{t.chaseBtn}</button>
       <button type="button" className={css.secondary} aria-haspopup="dialog" onClick={()=>select(item.itemId,"offer")}><Send aria-hidden="true"/>{t.offerBtn}</button></>}</span>},
    ]}/>}
    {(trail.length>0||items.length===PAGE)&&<div className={css.rowActions}>
     {trail.length>0&&<button type="button" className={css.secondary} onClick={()=>go(view,trail.slice(0,-1))}><ChevronLeft aria-hidden="true"/>{t.prev}</button>}
     {items.length===PAGE&&<button type="button" className={css.secondary} onClick={()=>go(view,[...trail,items[items.length-1].itemId])}><ChevronRight aria-hidden="true"/>{t.next}</button>}
    </div>}
   </TabPanel>
   {/* The chosen item opens in front of the worklist (named patient and test), not as a panel below it. */}
   <InFrontDialog open={Boolean(row)} onClose={()=>select("")} lang={lang} busy={saving} saved={notice==="saved"} icon={ClipboardCheck} size="wide"
    title={row?nameOf(row.testCode):t.title} patient={row?{name:patientName(row.patientId)}:undefined}>
   {row&&<WithInFrontConfirm>{inFront=><>
    <div aria-live="polite">{notice&&<p className={css.message} data-kind={notice==="saved"?"saved":"problem"} role="status">{t[notice]}</p>}</div>
    <dl className={css.facts}>
     <div><dt>{t.owner}</dt><dd>{staffName(directory,row.ownerId,lang)}</dd></div>
     <div><dt>{t.time}</dt><dd>{row.dueAt?showTime(row.dueAt):t.noDue}</dd></div>
     {row.offeredTo&&<div><dt>{t.pending}</dt><dd>{staffName(directory,row.offeredTo,lang)}</dd></div>}
     {row.policyRef&&<div><dt>{t.policy}</dt><dd>{row.policyRef}</dd></div>}
     {row.lastChasedAt&&<div><dt>{t.last}</dt><dd>{labelOutcome(row.lastChaseOutcome)} · {showTime(row.lastChasedAt)}</dd></div>}
    </dl>
    {row.relationship==="OFFERED"?<div className={css.rowActions}>
     <button type="button" className={css.primary} onClick={()=>void (inFront??ask)({title:t.accept,message:`${t.acceptConfirm} ${patientName(row.patientId)} · ${nameOf(row.testCode)}`,confirmLabel:t.accept,tone:"primary"}).then(ok=>{if(ok)void send("accept");})}><Check aria-hidden="true"/>{t.accept}</button>
     <button type="button" className={css.secondary} onClick={()=>void send("decline")}><X aria-hidden="true"/>{t.decline}</button>
    </div>:<>
     {task==="due"&&!row.dueAt&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(dueOk)void send("plan",{dueAt:new Date(due).toISOString(),policyRef:policy.trim()});}}>
      <FormSection legend={t.planSection} columns={2}>
       <FacilityDateTimeInput id="lab-expected-due" label={t.deadline} lang={lang} mode="iso" required value={due} onChange={setDue}/>
       <Field label={t.policy} lang={lang} required hint={t.policyHint}><input id="lab-expected-policy" maxLength={160} value={policy} autoComplete="off" spellCheck={false} onChange={e=>setPolicy(e.target.value)}/></Field>
       <div className="form-actions"><button type="submit" className={css.primary} disabled={!dueOk}><Check aria-hidden="true"/>{t.plan}</button></div>
      </FormSection>
     </form>}
     {task==="chase"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(OUTCOMES.some(v=>v===outcome))void send("chase",{outcome});}}>
      <FormSection legend={t.chaseSection}>
       <Field label={t.outcome} lang={lang} required><select id="lab-expected-outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="">{t.pickOutcome}</option>{OUTCOMES.map(o=><option key={o} value={o}>{labelOutcome(o)}</option>)}</select></Field>
       <div className="form-actions"><button type="submit" className={css.primary} disabled={!outcome}><PhoneCall aria-hidden="true"/>{t.contact}</button></div>
      </FormSection>
     </form>}
     {task==="offer"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(mayOffer)void send("offer",{recipientId:recipient});}}>
      <FormSection legend={t.offerSection} note={directory.state==="unavailable"?t.noDirectory:directory.state==="ok"&&!people.length?t.noneAvailable:undefined}>
       <Field label={t.person} lang={lang} required><select id="lab-expected-person" value={recipient} disabled={directory.state!=="ok"||!people.length} onChange={e=>setRecipient(e.target.value)}><option value="">{t.pick}</option>{people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName}</option>)}</select></Field>
       <div className="form-actions"><button type="submit" className={css.primary} disabled={!mayOffer}><Send aria-hidden="true"/>{t.send}</button></div>
      </FormSection>
     </form>}
    </>}
   </>}</WithInFrontConfirm>}
   </InFrontDialog>
  </fieldset>}
  {dialog}
 </Panel>;
}
