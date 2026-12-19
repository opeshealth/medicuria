"use client";
/**
 * Referrals as drawn (2-doctor.html, menu "Referrals", 13 Dec 2026): head card with "Refer a patient", the Sent / To answer / Declined / Closed
 * tabs, the list (Patient, Sent to, Reason, Date, Urgency, Where it is, Action) with the four steps Sent, Received, Accepted, Seen, and the two
 * charts "Sent and received" and "Urgency".
 *
 * Read: the referral service's page of referrals this person may see (/api/referrals/proxy/page?limit=50). The list does not say whether a
 * referral was sent to this doctor or by this doctor, so "To answer" and "Received" stay unconnected and say so; referrals still in draft
 * stay on the existing referral screens. "Sent to" is the receiving facility as the service records it.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {api as referralApi,code as codeRe,type Detail as ReferralDetail} from "../../../../lib/referrals/client";
import {browserReferralIntents} from "../../../../lib/referrals/intents";
import {EvidenceProofPicker} from "../../../referrals/EvidenceProofPicker";
import {stateLabel} from "../../../../lib/clinical/server-message";
import Link from "next/link";
import {ArrowRight,BarChart3,CalendarDays,CircleAlert,Inbox,ListChecks,MessageSquare,MousePointerClick,PieChart,Send,Share2,LayoutGrid,User,XCircle,Archive,Building2,MailOpen} from "lucide-react";
import {referralReasonLabel} from "../../../../lib/referrals/reason-codes";
import {showTime} from "../../../../lib/facility-profile";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../DrawnPage";
import {Dw2Page} from "../Dw2Page";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,OtherScreens,drawnMore,useJsonRead} from "../DrawnMore";
import {Pill,ReadLines,WhoCell,fill,pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";
import {Acts,Btn,Drawer,Field,cx} from "../drawn/Kit";
import {DualPreview,type PreviewContent} from "../../../drawn-support/DualPreview";
import {Printer} from "lucide-react";

type Ref={id:string;received?:boolean;patientId:string|null;to:string;reason:string;status:string;urgency:string|null;at:string|null;version:number};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseRefs(body:unknown):Ref[]|null{
 const items=Array.isArray(body)?body:body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&typeof (r as Record<string,unknown>).id==="string").map(r=>({id:String(r.id),
  received:r.direction==="RECEIVED",patientId:typeof r.patient_ref==="string"&&UUID.test(r.patient_ref)?r.patient_ref.toLowerCase():null,to:typeof r.recipient_facility==="string"?r.recipient_facility:typeof r.from_facility==="string"?r.from_facility:"",
  reason:typeof r.reason_code==="string"?r.reason_code:"",status:String(r.status??""),urgency:typeof r.urgency==="string"?r.urgency:null,
  version:typeof r.version==="number"?r.version:0,
  at:typeof r.updated_at==="string"?r.updated_at:typeof r.created_at==="string"?r.created_at:null}));
}
type Tab="sent"|"answer"|"declined"|"closed";
const SENT=["SENT","ACCEPTED","TRANSFERRED","ATTENDED"],DECLINED=["REJECTED"],CLOSED=["CLOSED","CANCELLED","WITHDRAWN"];
const TEXT={
 en:{title:"Referrals",line:"Refer in one screen, then follow where it is",refer:"Refer a patient",tabs:"Referral lists",sent:"Sent",answer:"To answer",declined:"Declined",closed:"Closed",
  patient:"Patient",to:"Sent to",reason:"Reason",date:"Date",urgency:"Urgency",where:"Where it is",action:"Action",open:"Open",
  steps:["Sent","Received","Accepted","Seen"],urgent:"Urgent",routine:"Routine",search:"Search patient, MRN or service, then Enter",showing:"Showing {a}–{b} of {n}",readReply:"Read reply",
  none:"No referral in this list.",receivedW:"Received",
  receivedNotYet:"Received is not recorded as its own step yet: it shows once the referral is accepted.",
  charts:"Referral charts",sentReceived:"Sent and received",byUrgency:"Urgency",referrals:"referrals",src:"referrals",
  answerBtn:"Answer",answerTitle:"Answer this referral",proof:"Receiving proof",capacity:"Capacity code *",rejectReason:"Refusal reason code *",accept:"Accept",decline:"Decline or ask again",
  deadline:"Reply expected by",stateWord:"State",acceptedOk:"Referral accepted.",rejectedOk:"Referral declined with its reason recorded.",refused:"Not recorded: ",needProof:"Choose the issued receiving proof first.",needCapacity:"Enter the capacity code (letters and numbers, starting with a letter).",needRejectReason:"Enter the refusal reason code.",
  answerNote:"Sent referrals waiting for the receiving decision are listed here. Accepting or declining is refused by the service when this referral is not yours to answer.",detailFailed:"This referral could not be opened. Try again.",close:"Close"},
 fr:{title:"Références",line:"Orientez en un seul écran, puis suivez où en est la référence",refer:"Orienter un patient",tabs:"Listes de références",sent:"Envoyées",answer:"À traiter",declined:"Refusées",closed:"Clôturées",
  patient:"Patient",to:"Envoyée à",reason:"Motif",date:"Date",urgency:"Urgence",where:"Où en est-elle",action:"Action",open:"Ouvrir",
  steps:["Envoyée","Reçue","Acceptée","Vu"],urgent:"Urgent",routine:"Routine",search:"Chercher patient, n° de dossier ou service, puis Entrée",showing:"Affichage de {a} à {b} sur {n}",readReply:"Lire la réponse",
  none:"Aucune référence dans cette liste.",receivedW:"Reçues",
  receivedNotYet:"« Reçue » n’est pas encore une étape enregistrée : elle s’affiche une fois la référence acceptée.",
  charts:"Graphiques des références",sentReceived:"Envoyées et reçues",byUrgency:"Urgence",referrals:"références",src:"références",
  answerBtn:"Répondre",answerTitle:"Répondre à cette référence",proof:"Preuve de réception",capacity:"Code de capacité *",rejectReason:"Code du motif de refus *",accept:"Accepter",decline:"Refuser ou redemander",
  deadline:"Réponse attendue avant le",stateWord:"État",acceptedOk:"Référence acceptée.",rejectedOk:"Référence refusée avec son motif enregistré.",refused:"Non enregistré : ",needProof:"Choisissez d’abord la preuve de réception émise.",needCapacity:"Indiquez le code de capacité (lettres et chiffres, en commençant par une lettre).",needRejectReason:"Indiquez le code du motif de refus.",
  answerNote:"Les références envoyées en attente de la décision de réception sont listées ici. L’acceptation ou le refus est refusé par le service lorsque cette référence n’est pas à vous de traiter.",detailFailed:"Cette référence n’a pas pu être ouverte. Réessayez.",close:"Fermer"},
} as const;
/** How far a referral has got, on the drawn four steps. */
export function referralSteps(status:string):number{
 return status==="SENT"?1:status==="ACCEPTED"?3:status==="TRANSFERRED"||status==="ATTENDED"||status==="CLOSED"?4:0;
}
const urgentOf=(u:string|null)=>u==="URGENT"||u==="EMERGENCY"||u==="STAT";

export function ReferralsPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const [tick,setTick]=useState(0),[answering,setAnswering]=useState<Ref|null>(null),[notice,setNotice]=useState("");
 const scopeRef=useRef("");
 useEffect(()=>{let live=true;void referralApi("GET","page",{query:{limit:1}}).then(r=>{if(live&&r.ok&&r.commandScope)scopeRef.current=r.commandScope;});return()=>{live=false;};},[tick]);
 const read=useJsonRead<Ref[]>("/api/referrals/proxy/page?limit=50",parseRefs,tick);
 // Referrals other facilities sent to this one (referrals-core V100): the "To answer" list and the received share of the chart.
 const inbound=useJsonRead<Ref[]>("/api/referrals/proxy/received?limit=50",parseRefs,tick);
 const received=useMemo(()=>inbound.data??[],[inbound.data]);
 const all=useMemo(()=>read.data??[],[read.data]);
 const who=usePatientIdentities([...all,...received].map(r=>r.patientId).filter((x):x is string=>!!x));
 const [tab,setTab]=useState<Tab>("sent"),[query,setQuery]=useState(""),[letter,setLetter]=useState<PreviewContent|null>(null);
 const ready=read.phase==="ready";
 const of=(s:readonly string[])=>all.filter(r=>s.includes(r.status));
 const lists:Record<Tab,Ref[]|null>={sent:of(SENT),answer:inbound.phase==="ready"?received.filter(r=>r.status==="SENT"):null,declined:of(DECLINED),closed:of(CLOSED)};
 const list=lists[tab];
 const q=query.trim().toLocaleLowerCase();
 const shown=(list??[]).filter(r=>!q||[who[r.patientId??""]?.name??"",r.to,referralReasonLabel(r.reason,lang)].some(x=>x.toLocaleLowerCase().includes(q)));
 const referHref=open("M16-S02");
 const sentAll=of([...SENT,...DECLINED,...CLOSED]);
 const urgent=sentAll.filter(r=>urgentOf(r.urgency)).length;
 return <Dw2Page data-drawn-referrals="">
  <DrawnHead icon={LayoutGrid} title={t.title} line={t.line} id="rf2-title" actions={referHref&&<Link href={referHref} prefetch={false} className={"button-primary "+drawn.headAction}><Send aria-hidden="true"/>{t.refer}</Link>}/>
  <DrawnTabs idPrefix="rf2" label={t.tabs} active={tab} onChange={v=>{setTab(v);setQuery("");}} tabs={[
   {key:"sent",label:t.sent,icon:Send,count:ready?lists.sent!.length:undefined},{key:"answer",label:t.answer,icon:Inbox,count:inbound.phase==="ready"?lists.answer!.length:undefined},
   {key:"declined",label:t.declined,icon:XCircle,count:ready?lists.declined!.length:undefined},{key:"closed",label:t.closed,icon:Archive,count:ready?lists.closed!.length:undefined}]}/>
  <div id={"rf2-panel-"+tab} role="tabpanel" aria-labelledby={"rf2-tab-"+tab}>
   <DrawnCard icon={tab==="answer"?Inbox:Send} title={{sent:t.sent,answer:t.answer,declined:t.declined,closed:t.closed}[tab]} titleId="rf2-list-h">
    {list===null?<ReadLines reads={[[t.src,inbound.phase]]} lang={lang}/>:<>
     <ReadLines reads={[[t.src,tab==="answer"?inbound.phase:read.phase]]} lang={lang}/>
     {ready&&(list.length===0?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:list.length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.title}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Building2}/>{t.to}</th><th scope="col"><ThIcon icon={MessageSquare}/>{t.reason}</th>
        <th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={CircleAlert}/>{t.urgency}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.where}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map(r=>{const step=referralSteps(r.status);return <tr key={r.id}>
        <td data-primary="" data-label={t.patient}>{r.patientId?<WhoCell who={who[r.patientId]} lang={lang}/>:"—"}</td>
        <td data-label={t.to}>{r.to||"—"}</td>
        <td data-label={t.reason}>{r.reason?referralReasonLabel(r.reason,lang):"—"}</td>
        <td data-label={t.date}>{r.at?showTime(r.at,{part:"date"}):"—"}</td>
        <td data-label={t.urgency}><Pill tone={urgentOf(r.urgency)?"urgent":"info"}>{urgentOf(r.urgency)?t.urgent:t.routine}</Pill></td>
        <td data-label={t.where}><ol className={k.steps} aria-label={t.where}>{t.steps.map((s,i)=><li key={s} data-done={i<step||undefined}>{s}</li>)}</ol></td>
        <td data-action="">{r.status==="SENT"&&!r.received&&<button type="button" className="button-secondary" onClick={()=>setAnswering(r)}><MailOpen aria-hidden="true"/>{t.answerBtn}</button>}{r.patientId?<PatientTaskLink screen={r.status==="ATTENDED"||r.status==="TRANSFERRED"?"M16-S05":"M16-S01"} patient={r.patientId} className={"button-primary "+drawn.rowAction}>
         {r.status==="ATTENDED"?<MailOpen aria-hidden="true"/>:<ArrowRight aria-hidden="true"/>}{r.status==="ATTENDED"?t.readReply:t.open}</PatientTaskLink>:"—"}<button type="button" className="button-secondary" onClick={()=>setLetter({title:(lang==="fr"?"Lettre de référence":"Referral letter"),sections:[{heading:t.title,rows:[[t.patient,r.patientId?who[r.patientId]?.name??null:null],[t.to,r.to||null],[t.reason,r.reason?referralReasonLabel(r.reason,lang):null],[t.date,r.at?showTime(r.at,{part:"date"}):null],[t.urgency,urgentOf(r.urgency)?t.urgent:t.routine],[t.where,t.steps[Math.max(0,referralSteps(r.status)-1)]??null]]}]})}><Printer aria-hidden="true"/>{lang==="fr"?"Imprimer la lettre":"Print letter"}</button></td>
       </tr>;})}</tbody>
      </table></div>
      <DualPreview content={letter} lang={lang} onClose={()=>setLetter(null)}/>
      <NotConnected>{t.receivedNotYet}</NotConnected>
     </>)}
    </>}
   </DrawnCard>
  </div>
  {notice&&<p role="status">{notice}</p>}
  {answering&&<ReferralAnswerDrawer refRow={answering} lang={lang} scope={scopeRef.current} onClose={()=>setAnswering(null)} onDone={m=>{setAnswering(null);setNotice(m);setTick(n=>n+1);}}/>}
  {ready&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={PieChart} title={t.sentReceived} data-chart="sent-received">
    <CountRing label={t.sentReceived+" ("+(sentAll.length+received.length)+" "+t.referrals+")"} rows={[{key:"sent",label:t.sent,value:sentAll.length,tone:"navy"},
     ...(inbound.phase==="ready"?[{key:"received",label:t.receivedW,value:received.length,tone:"blue" as const}]:[])]}/>
   </DrawnChart>
   <DrawnChart icon={BarChart3} title={t.byUrgency} data-chart="urgency"><CountRows label={t.byUrgency} rows={[{key:"urgent",label:t.urgent,value:urgent,tone:"red"},{key:"routine",label:t.routine,value:sentAll.length-urgent,tone:"blue"}]}/></DrawnChart>
  </DrawnCharts>}
  <OtherScreens label={lang==="fr"?"Autres écrans":"Other screens"} ids={["M16-S05"]} lang={lang}/>
 </Dw2Page>;
}
/** Answer a sent referral, as drawn: the receiving proof (issued evidence, kind RECEIVING_DECISION), a capacity code to accept
 *  (the decision date is the service's), or decline with its mandatory refusal reason code. One ledger intent per decision, the
 *  same command path as the referral workbench; the service refuses when this referral is not the reader's to answer. */
function ReferralAnswerDrawer({refRow,lang,scope,onClose,onDone}:{refRow:Ref;lang:Lang;scope:string;onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const [detail,setDetail]=useState<ReferralDetail|null>(null),[loadFailed,setLoadFailed]=useState(false);
 const [proof,setProof]=useState(""),[capacity,setCapacity]=useState(""),[rejectReason,setRejectReason]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const scopeRef=useRef(scope);
 useEffect(()=>{let live=true;void referralApi<ReferralDetail>("GET","detail/"+refRow.id).then(r=>{if(!live)return;
  if(r.ok&&r.data?.id===refRow.id){setDetail(r.data);if(r.commandScope)scopeRef.current=r.commandScope;}
  else setLoadFailed(true);});return()=>{live=false;};},[refRow.id]);
 const run=useCallback(async(kind:"accept"|"reject")=>{
  const version=detail?.version??refRow.version;
  if(!proof.trim()){setError(t.needProof);return;}
  if(kind==="accept"&&(!capacity.trim()||!codeRe.test(capacity.trim().toUpperCase()))){setError(t.needCapacity);return;}
  if(kind==="reject"&&(!rejectReason.trim()||!codeRe.test(rejectReason.trim().toUpperCase()))){setError(t.needRejectReason);return;}
  const route="action/"+refRow.id+"/"+kind;
  const body=kind==="accept"
   ?{expectedVersion:version,proofId:proof.trim(),capacityCode:capacity.trim().toUpperCase()}
   :{expectedVersion:version,proofId:proof.trim(),reasonCode:rejectReason.trim().toUpperCase(),capacityCode:capacity.trim()?capacity.trim().toUpperCase():null};
  setBusy(true);setError("");
  try{
   const ledger=browserReferralIntents(scopeRef.current);
   const intent=await ledger.begin(route,body);
   const r=await referralApi<{status?:string}>("POST",route,{body,command:{key:intent.key,scope:scopeRef.current}});
   if(r.ok&&r.commandScope)scopeRef.current=r.commandScope;
   if(!r.ok){setError(t.refused+r.error);return;}
   await ledger.finish(intent.key);
   onDone(kind==="accept"?t.acceptedOk:t.rejectedOk);
  }catch(e){setError(t.refused+(e instanceof Error?e.message:"request_failed"));}
  finally{setBusy(false);}
 },[detail,refRow,proof,capacity,rejectReason,t,onDone]);
 return <Drawer title={t.answerTitle} onClose={onClose} lang={lang}>
  <p>{t.answerNote}</p>
  {loadFailed&&<p role="alert">{t.detailFailed}</p>}
  {detail&&<dl>
   <div><dt>{t.stateWord}</dt><dd>{stateLabel(detail.status,lang)}</dd></div>
   <div><dt>{t.reason}</dt><dd>{detail.reason_code?referralReasonLabel(detail.reason_code,lang):"—"}</dd></div>
   <div><dt>{t.deadline}</dt><dd>{detail.response_deadline?showTime(detail.response_deadline):"—"}</dd></div>
  </dl>}
  <EvidenceProofPicker label={t.proof} lang={lang} kind="RECEIVING_DECISION" referralId={refRow.id} required version={detail?.version??refRow.version} value={proof} onChange={p=>setProof(p)}/>
  <Field id="rf-capacity" label={t.capacity}><input id="rf-capacity" className={cx.in} value={capacity} autoComplete="off" onChange={e=>setCapacity(e.target.value.toUpperCase())}/></Field>
  <Field id="rf-reject" label={t.rejectReason}><input id="rf-reject" className={cx.in} value={rejectReason} autoComplete="off" onChange={e=>setRejectReason(e.target.value.toUpperCase())}/></Field>
  {error&&<p role="alert">{error}</p>}
  <Acts>
   <Btn icon={XCircle} onClick={onClose}>{t.close}</Btn>
   <Btn red icon={XCircle} busy={busy} onClick={()=>void run("reject")}>{t.decline}</Btn>
   <Btn primary icon={CircleAlert} busy={busy} onClick={()=>void run("accept")}>{t.accept}</Btn>
  </Acts>
 </Drawer>;
}
export default ReferralsPage;
