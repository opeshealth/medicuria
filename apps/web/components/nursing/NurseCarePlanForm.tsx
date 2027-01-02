"use client";
/**
 * The nurse's care-plan form, as drawn in 3-nurse.html (Patient record > Care plan, and Clinical
 * documents > New care plan): Problem, Goal, What nurses do, Review on, then the plan's own actions.
 *
 * Wired to the existing M10 care-plan commands through /api/nursing/proxy, the same endpoints the
 * NursingWorkbench care-plan screens use (no new backend):
 *  - Create draft: POST encounters/{stay}/care-plans {patientId, content}. The service stores the
 *    first revision as PROPOSED, so a created draft already waits in the second nurse's review queue
 *    (there is no separate "send" step in the contract).
 *  - Save draft changes: POST care-plans/{id}/draft-revision (while the plan is a draft).
 *  - Approve and publish: POST care-plans/{id}/publish for a first publication, or
 *    POST care-plans/{id}/revisions/{n}/decision APPROVE for a proposed revision. The service enforces
 *    maker-checker: the author can never approve their own plan; their refusal is shown in words.
 *  - Send back: the same decision route with REJECT and a reason code, for a proposed revision.
 *  - Revise: POST care-plans/{id}/revisions proposes a new revision of a published plan.
 *  - Close plan: POST care-plans/{id}/close (COMPLETE for a published plan, CANCEL for a draft or a
 *    plan whose revision is waiting), with a reason code.
 * One command id per intent (lib/nursing/task-direction commandIds), kept until the service answers:
 * a retry after a lost answer replays instead of writing twice. Content is only what the nurse types.
 */
import {DateInput} from "../ui/DateInput";
import {useCallback,useEffect,useRef,useState} from "react";
import {Check,FilePen,NotebookText,Pencil,Plus,Save,Send,Undo2,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {serverMessage,stateLabel,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {commandIds,isId,refusal} from "../../lib/nursing/task-direction";
import {NURSING_REASONS} from "../../lib/nursing/reason-codes";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {listClass} from "./NurseKit";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";
import {linesTooLong,tooLong} from "../../lib/clinical/kept-text.mjs";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const obj=(v:unknown):Json=>v&&typeof v==="object"&&!Array.isArray(v)?v as Json:{};
const lines=(text:string)=>text.split("\n").map(x=>x.trim()).filter(Boolean);

export const CARE_PLAN_TEXT={
 en:{title:"Care plan",newPlan:"New care plan",problem:"Problem",goal:"Goal",whatNursesDo:"What nurses do",reviewOn:"Review on",
  problemH:"Problem",goalH:"Goal",actionsH:"Actions",reviewH:"Review",stateH:"State",actionH:"Action",
  createDraft:"Create draft",saveDraft:"Save draft changes",approvePublish:"Approve and publish",sendBack:"Send back",
  revise:"Revise",sendRevision:"Send revision for review",closePlan:"Close plan",cancel:"Cancel",open:"Open",
  chooseReason:"Choose a reason",reason:"Reason",draftWaits:"A draft waits for a second nurse: Approve and publish is for them, not for the author of the plan.",
  anotherNurse:"Another nurse must approve",saved:"Saved.",refused:"Not saved: ",loading:"Loading…",failed:"The care plans could not be loaded. This does not mean there are none.",
  none:"No care plan yet.",retry:"Try again",eProblem:"Write the problem",eContent:"Write a goal or what nurses do",saving:"Saving…",
  states:{DRAFT:"Draft",REVISED:"To review",ACTIVE:"Published",COMPLETED:"Completed",CANCELLED:"Cancelled"}},
 fr:{title:"Plan de soins",newPlan:"Nouveau plan de soins",problem:"Problème",goal:"Objectif",whatNursesDo:"Actions infirmières",reviewOn:"Revoir le",
  problemH:"Problème",goalH:"Objectif",actionsH:"Actions",reviewH:"Révision",stateH:"État",actionH:"Action",
  createDraft:"Créer le brouillon",saveDraft:"Enregistrer les modifications",approvePublish:"Approuver et publier",sendBack:"Renvoyer",
  revise:"Réviser",sendRevision:"Envoyer la révision pour relecture",closePlan:"Clore le plan",cancel:"Annuler",open:"Ouvrir",
  chooseReason:"Choisir un motif",reason:"Motif",draftWaits:"Un brouillon attend une seconde infirmière : « Approuver et publier » est pour elle, pas pour l’auteur du plan.",
  anotherNurse:"Une autre infirmière doit approuver",saved:"Enregistré.",refused:"Non enregistré : ",loading:"Chargement…",failed:"Les plans de soins n’ont pas pu être chargés. Cela ne veut pas dire qu’il n’y en a aucun.",
  none:"Aucun plan de soins pour l’instant.",retry:"Réessayer",eProblem:"Écrivez le problème",eContent:"Écrivez un objectif ou les actions infirmières",saving:"Enregistrement…",
  states:{DRAFT:"Brouillon",REVISED:"À relire",ACTIVE:"Publié",COMPLETED:"Terminé",CANCELLED:"Annulé"}},
} as const;

/** Why the plan cannot be saved as typed, or "". The service keeps 200 characters of problem, 20 goals and 40 actions of 500 characters each. */
const planTooLong=(f:{problem:string;goal:string;activities:string},L:Lang)=>{const t=CARE_PLAN_TEXT[L];
 return tooLong(L,t.problem,f.problem.trim(),200)||linesTooLong(L,t.goal,f.goal,20,500)||linesTooLong(L,t.whatNursesDo,f.activities,40,500);};
/** The M10 care-plan content from the drawn fields. One goal / one action per line. */
export function carePlanContent(f:{problem:string;goal:string;activities:string;reviewOn:string}):Json{
 const goals=lines(f.goal),activities=lines(f.activities);
 return {title:f.problem.trim(),
  ...(goals.length?{goals:goals.map(description=>({description}))}:{}),
  ...(activities.length?{activities:activities.map(description=>({description}))}:{}),
  ...(f.reviewOn?{reviewDate:f.reviewOn}:{})};
}

type PlanDoc={/** The hospital asks for a second person (setting m10.carePlan.secondPerson). */secondPerson:boolean;planId:string;status:string;version:number;latestRevision:number;approvedRevision:number|null;revisions:Json[]};

/**
 * Care plans of one stay: draft, publish, revise and close. When the hospital asks for a second person, a revision waits for that decision. Every
 * step carries the plan's version.
 */
export function NurseCarePlanForm({patientId,encounterId,onChanged}:{patientId:string;encounterId:string;onChanged?:()=>void}){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=CARE_PLAN_TEXT[L];
 const pid=patientId.toLowerCase(),enc=encounterId.toLowerCase();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [plans,setPlans]=useState<Json[]|null>(null),[failed,setFailed]=useState(false),[tick,setTick]=useState(0);
 const [selected,setSelected]=useState(""),[doc,setDoc]=useState<PlanDoc|null>(null),[docFailed,setDocFailed]=useState(false);
 const [showForm,setShowForm]=useState(false);
 const [f,setF]=useState({problem:"",goal:"",activities:"",reviewOn:""});
 const [reason,setReason]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[bad,setBad]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>{setBad("");setF(x=>({...x,[k]:v}));};
 const loadPlans=useCallback(async()=>{
  const r=await nursingCall("GET","encounters/"+enc+"/care-plans");
  if(!r.ok||!Array.isArray(r.data.carePlans)){setFailed(true);setPlans(null);return;}
  const listed=(r.data.carePlans as Json[]).filter(x=>x&&typeof x==="object"&&isId(x.planId));
  // The list carries no content: read each plan's latest revision for the table, as the Patient record does.
  const rows:Json[]=[];
  for(const p of listed.slice(0,20)){
   const d=await nursingCall("GET","care-plans/"+str(p.planId).toLowerCase());
   const revs=d.ok&&Array.isArray(d.data.revisions)?(d.data.revisions as Json[]).map(obj):[];
   rows.push({...p,_content:obj(revs[revs.length-1]?.content)});
  }
  setFailed(false);setPlans(rows);
 },[enc]);
 useEffect(()=>{void loadPlans();},[loadPlans,tick]);
 const loadDoc=useCallback(async(id:string):Promise<PlanDoc|null>=>{
  setDoc(null);setDocFailed(false);
  const r=await nursingCall("GET","care-plans/"+id);
  if(!r.ok){setDocFailed(true);return null;}
  const d=r.data;
  if(str(d.planId)!==id){setDocFailed(true);return null;}
  const parsed:PlanDoc={planId:id,secondPerson:d.secondPerson===true,status:str(d.status),version:typeof d.version==="number"?d.version:0,
   latestRevision:typeof d.latestRevision==="number"?d.latestRevision:1,
   approvedRevision:typeof d.approvedRevision==="number"?d.approvedRevision:null,
   revisions:Array.isArray(d.revisions)?(d.revisions as Json[]).map(obj):[]};
  setDoc(parsed);
  const rev=[...parsed.revisions].reverse().find(x=>x.revision===parsed.approvedRevision)??parsed.revisions[parsed.revisions.length-1];
  const content=obj(rev?.content);
  setF({problem:str(content.title),goal:(Array.isArray(content.goals)?content.goals.map(obj):[]).map(g=>str(g.description)).filter(Boolean).join("\n"),
   activities:(Array.isArray(content.activities)?content.activities.map(obj):[]).map(a=>str(a.description)).filter(Boolean).join("\n"),
   reviewOn:str(content.reviewDate)});
  return parsed;
 },[]);
 const openPlan=(id:string)=>{setSelected(id);setShowForm(true);setMsg("");setReason("");void loadDoc(id);};
 const newPlan=()=>{setSelected("");setDoc(null);setDocFailed(false);setF({problem:"",goal:"",activities:"",reviewOn:""});setReason("");setMsg("");setBad("");setShowForm(true);};
 const latestOf=(p:Json):Json=>obj(p._content);
 const pendingRev=doc?[...doc.revisions].reverse().find(r=>r.status==="PROPOSED"):undefined;
 const stateWord=(s:string)=>(t.states as Record<string,string>)[s]??stateLabel(s,L);
 async function act(kind:string,route:string,body:Json,after?:(answer:Json)=>unknown){
  if(busy)return;setBusy(true);setMsg("");
  try{
   const r=await nursingCall("POST",route,{commandId:cmds.id(kind,body),...body});
   if(!r.ok){setMsg(refusedWith(t.refused,r.error,refusal(r.error,L,serverMessage)));return;}
   cmds.done(kind,body);setMsg(t.saved);setTick(n=>n+1);onChanged?.();
   if(after)await after(r.data);
  }finally{setBusy(false);}
 }
 /** Writes a new plan. publishToo: the same press also publishes it, when this hospital does not ask for a second person; when it does, the plan stays
  *  a draft and the form says who must approve it. Publishing is its own command, so a refusal leaves the draft with its button. */
 const create=async(publishToo:boolean)=>{
  if(!f.problem.trim()){setBad("problem");setMsg(t.eProblem);document.getElementById("cp-problem")?.focus();return;}
  if(publishToo&&!lines(f.goal).length&&!lines(f.activities).length){setMsg(t.eContent);document.getElementById("cp-goal")?.focus();return;}
  const long=planTooLong(f,L);if(long){setMsg(long);return;}
  const body={patientId:pid,content:carePlanContent(f)};let made:PlanDoc|null=null;
  await act("cp-create","encounters/"+enc+"/care-plans",body,async answer=>{
   // The answer names the plan just written: never "the last in the list", which can be a colleague's.
   const id=str(answer.planId).toLowerCase();
   if(isId(id)){setSelected(id);made=await loadDoc(id);}
  });
  const plan=made as PlanDoc|null;
  if(publishToo&&plan?.status==="DRAFT"&&!plan.secondPerson)await act("cp-publish","care-plans/"+plan.planId+"/publish",{expectedVersion:plan.version},()=>loadDoc(plan.planId));
 };
 /** Says what is too long and stops; false when the plan can be sent as typed. */
 const stopped=()=>{const long=planTooLong(f,L);if(long)setMsg(long);return !!long;};
 const saveDraft=()=>doc&&!stopped()&&void act("cp-draft","care-plans/"+doc.planId+"/draft-revision",{expectedVersion:doc.version,content:carePlanContent(f)},()=>loadDoc(doc.planId));
 const publish=()=>doc&&void act("cp-publish","care-plans/"+doc.planId+"/publish",{expectedVersion:doc.version},()=>loadDoc(doc.planId));
 const approveRevision=()=>doc&&pendingRev&&void act("cp-approve","care-plans/"+doc.planId+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:doc.version,decision:"APPROVE"},()=>loadDoc(doc.planId));
 const sendBack=()=>{
  if(!doc||!pendingRev)return;
  if(!NURSING_REASONS.plan.some(r=>r.code===reason)){setMsg(t.chooseReason);document.getElementById("cp-reason")?.focus();return;}
  void act("cp-reject","care-plans/"+doc.planId+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:doc.version,decision:"REJECT",reasonCode:reason},()=>loadDoc(doc.planId));
 };
 const revise=()=>doc&&doc.approvedRevision&&!stopped()&&void act("cp-revise","care-plans/"+doc.planId+"/revisions",{expectedVersion:doc.version,baseRevision:doc.approvedRevision,content:carePlanContent(f)},()=>loadDoc(doc.planId));
 const close=()=>{
  if(!doc)return;
  if(!NURSING_REASONS.plan.some(r=>r.code===reason)){setMsg(t.chooseReason);document.getElementById("cp-reason")?.focus();return;}
  void act("cp-close","care-plans/"+doc.planId+"/close",{expectedVersion:doc.version,outcome:doc.status==="ACTIVE"?"COMPLETE":"CANCEL",reasonCode:reason},()=>loadDoc(doc.planId));
 };
 const field=(id:string,label:string,control:React.ReactNode,required=false)=><div className={s.field}><label className={s.label} htmlFor={id}><WordIcon words={label}/>{label}{required?" *":""}</label>{control}</div>;
 const area=(id:string,label:string,value:string,onChange:(v:string)=>void,rows=3)=><label className={c.hoArea} htmlFor={id}><WordIcon words={label}/>{label}<textarea id={id} rows={rows} value={value} onChange={e=>onChange(e.target.value)}/></label>;
 return <div data-nurse-care-plan-form="">
  <div className={s.row}>
   <span className={s.g}>{t.title}</span><span className={s.grow??""}/>
   <button type="button" className={"button-primary "+s.btn} onClick={newPlan} aria-expanded={showForm&&!selected} data-nurse-care-plan-new=""><Plus aria-hidden="true"/>{t.newPlan}</button>
  </div>
  {failed?<p className={s.g} role="alert">{t.failed} <button type="button" className={"button-secondary "+s.btn} onClick={()=>setTick(n=>n+1)}>{t.retry}</button></p>
   :plans===null?<p className={s.g} role="status">{t.loading}</p>
   :!plans.length?<p className={s.g}>{t.none}</p>
   :<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.problemH}/>{t.problemH}</th><th scope="col"><WordIcon words={t.goalH}/>{t.goalH}</th><th scope="col"><WordIcon words={t.actionsH}/>{t.actionsH}</th><th scope="col"><WordIcon words={t.reviewH}/>{t.reviewH}</th><th scope="col"><WordIcon words={t.stateH}/>{t.stateH}</th><th scope="col"><WordIcon words={t.actionH}/>{t.actionH}</th></tr></thead>
    <tbody>{plans.map(p=>{const id=str(p.planId),content=latestOf(p);const goals=Array.isArray(content.goals)?content.goals.map(obj).map(g=>str(g.description)).filter(Boolean).join("\n"):"";
     const acts=Array.isArray(content.activities)?content.activities.map(obj).map(a=>str(a.description)).filter(Boolean).join("\n"):"";
     return <tr key={id}><td data-label={t.problemH}><b>{str(content.title)||"—"}</b></td><td data-label={t.goalH}>{goals||"—"}</td><td data-label={t.actionsH}>{acts||"—"}</td>
      <td data-label={t.reviewH}>{str(content.reviewDate)||"—"}</td><td data-label={t.stateH}>{stateWord(str(p.status))}</td>
      <td data-action=""><button type="button" className={"button-secondary "+s.btn} onClick={()=>openPlan(id)} aria-expanded={showForm&&selected===id}><NotebookText aria-hidden="true"/>{t.open}</button></td></tr>;})}</tbody></table></div>}
  {showForm&&<form className={s.card} noValidate onSubmit={e=>e.preventDefault()} data-nurse-care-plan-card="">
   <h2 className={s.h2}><NotebookText aria-hidden="true"/>{selected?stateWord(doc?.status??""):t.newPlan}</h2>
   {docFailed&&<p className={s.g} role="alert">{t.failed}</p>}
   {field("cp-problem",t.problem,<input className={s.in} id="cp-problem" maxLength={200} value={f.problem} aria-invalid={bad==="problem"||undefined} aria-describedby={bad==="problem"?"cp-said":undefined} aria-required="true" onChange={e=>set("problem")(e.target.value)}/>,true)}
   <div className={s.row}>{area("cp-goal",t.goal,f.goal,v=>set("goal")(v))}{area("cp-acts",t.whatNursesDo,f.activities,v=>set("activities")(v))}</div>
   {field("cp-review",t.reviewOn,<DateInput className={s.in} id="cp-review" type="date" value={f.reviewOn} onChange={e=>set("reviewOn")(e.target.value)}/>)}
   <div className={s.field}><label className={s.label} htmlFor="cp-reason"><WordIcon words={t.reason}/>{t.reason}</label>
    <select className={s.in} id="cp-reason" value={reason} onChange={e=>setReason(e.target.value)}><option value="">{t.chooseReason}</option>{NURSING_REASONS.plan.map(r=><option key={r.code} value={r.code}>{L==="fr"?r.fr:r.en}</option>)}</select></div>
   {msg&&<p id="cp-said" className={s.g} role="status" aria-live="polite">{msg}</p>}
   <div className={s.end}>
    {!selected&&<><button type="button" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined} onClick={()=>void create(true)} data-nurse-care-plan-create-publish=""><Send aria-hidden="true"/>{busy?t.saving:t.approvePublish}</button>
     <button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={()=>void create(false)} data-nurse-care-plan-create=""><Save aria-hidden="true"/>{t.createDraft}</button></>}
    {doc?.status==="DRAFT"&&<>
     <button type="button" className={"button-secondary "+s.btn} disabled={busy||!f.problem.trim()} onClick={saveDraft}><Pencil aria-hidden="true"/>{t.saveDraft}</button>
     <button type="button" className={"button-primary "+s.btn} disabled={busy} onClick={publish} data-nurse-care-plan-publish=""><Send aria-hidden="true"/>{t.approvePublish}</button></>}
    {doc?.status==="ACTIVE"&&<>
     <button type="button" className={"button-primary "+s.btn} disabled={busy||!f.problem.trim()} onClick={revise}><FilePen aria-hidden="true"/>{t.sendRevision}</button>
     <button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={close}><X aria-hidden="true"/>{t.closePlan}</button></>}
    {doc?.status==="REVISED"&&pendingRev&&<>
     <button type="button" className={"button-primary "+s.btn} disabled={busy} onClick={approveRevision} data-nurse-care-plan-approve=""><Check aria-hidden="true"/>{t.approvePublish}</button>
     <button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={sendBack}><Undo2 aria-hidden="true"/>{t.sendBack}</button></>}
    {(doc?.status==="DRAFT"||doc?.status==="REVISED")&&<button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={close}><X aria-hidden="true"/>{t.closePlan}</button>}
    <button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={()=>setShowForm(false)}>{t.cancel}</button>
   </div>
   {doc?.status==="DRAFT"&&doc.secondPerson&&<p className={s.g} role="note">{t.draftWaits}</p>}
   {doc?.status==="REVISED"&&doc.secondPerson&&<p className={s.g} role="note">{t.anotherNurse}</p>}
  </form>}
 </div>;
}
/** The form as its own screen (the handed-over patient and stay, from memory only): for a future
 *  M10-S02 nurse dispatch in [screenId]/page.tsx. Without a handed-over patient it says so. */
export function NurseCarePlanRoute({lang:asked}:{lang?:Lang}){
 const [lang]=useShellLanguage();const L:Lang=asked??(lang==="fr"?"fr":"en");const t=CARE_PLAN_TEXT[L];
 const [who,setWho]=useState<{patient:string;encounter:string}|null|undefined>(undefined);
 useEffect(()=>{const a=takeActivePatient();setWho(a&&isId(a.patient)&&isId(a.encounter)?{patient:a.patient.toLowerCase(),encounter:a.encounter.toLowerCase()}:null);},[]);
 if(who===undefined)return null;
 if(who===null)return <div className={s.card} data-nurse-care-plan-route="none"><p className={s.g} role="status">{t.failed}</p></div>;
 return <div className={s.card} data-nurse-care-plan-route=""><NurseCarePlanForm patientId={who.patient} encounterId={who.encounter}/></div>;
}
export default NurseCarePlanForm;
