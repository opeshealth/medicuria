"use client";
/**
 * "Sent back to you": what another department returned to the doctor, so that no request ends where nobody reads it.
 *  - pharmacy: a question on a prescription (GET questions/open, then the open questions of the doctor's own prescriptions); answered here;
 *  - laboratory: an order returned with a reason (GET orders/status/CANCELLED, the rows that carry returnedAt); ordered again;
 *  - imaging: a request returned by the radiologist (answered and sent again), or one whose safety review was declined (cancelled, then ordered again);
 *  - blood bank: a refused request with the reason; asked for again.
 * The rules of who may answer stay in the services: only the clinician who asked can resend an imaging request. A read that fails or is refused is
 * said in words; it never looks like "nothing was sent back". The card is shown only when there is something to say.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {Ban,Clock,CornerUpLeft,ClipboardList,Droplet,MousePointerClick,Reply,Send,User} from "lucide-react";
import {parseBloodAsked,parseLabOrdered,parseOpenQuestions,parseOrderQuestions,parseReturnedImaging,parseReturnedLab,returnedWork,type LabOrdered,type MedicationOrder,type Returned} from "../../../lib/dashboards/doctor.mjs";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {imaging} from "../../../lib/imaging/client";
import {intentIds} from "../../../lib/uuid";
import {stateLabel,refusedMessage} from "../../../lib/clinical/server-message";
import {showTime} from "../../../lib/facility-profile";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {StateMessage} from "../kit";
import {DrawnCard,ThIcon,drawn} from "./DrawnPage";
import {useJsonRead,type ReadPhase} from "./DrawnMore";
import {Acts,Btn,Detail,Drawer,Field,cx} from "./drawn/Kit";
import {TransfusionRequestDrawer} from "./drawn/TransfusionRequestForm";

type Lang="en"|"fr";
type Source="rx"|"lab"|"img"|"blood";
/** The most prescriptions whose questions are read at once; the rest are said to be unread, never dropped in silence. */
const MAX_QUESTION_READS=20;
const TEXT={
 en:{title:"Sent back to you",patient:"Patient",what:"Order",why:"Why",at:"Sent back",action:"Action",list:"Requests sent back to you",
  rx:"Prescription",lab:"Laboratory order",img:"Imaging request",blood:"Blood request",
  QUESTION:"Question from the pharmacist",RETURNED:"Returned to you",DECLINED:"Safety review declined",REFUSED:"Refused by the blood bank",
  answer:"Answer",open:"Open",failed:"Could not be read: {which}. This does not mean nothing was sent back.",denied:"Your role cannot read: {which}.",
  srcRx:"pharmacist questions",srcLab:"returned laboratory orders",srcImg:"returned imaging requests",srcBlood:"refused blood requests",
  note:"Note",reply:"Your answer to the pharmacist (3 to 1000 letters)",sendReply:"Send answer",resendNote:"Your answer to imaging",resend:"Send again",
  cancel:"Cancel this request",again:"Order again",askAgain:"Ask again",close:"Close",needReply:"Write an answer of at least 3 letters.",needNote:"Write your answer to imaging.",
  refused:"Not sent: ",noReply:"No answer from the service. Nothing is sure to be saved: press the button again.",
  labHint:"The laboratory closed this order. Correct it and order again.",imgHint:"Answer the question and send the request again. If the examination itself is wrong, cancel it and order again.",
  declinedHint:"The safety review said no. This request cannot go ahead: cancel it, then order an examination that is safe for the patient.",
  reading:"Reading the reason…",noReason:"The reason could not be read."},
 fr:{title:"Renvoyé vers vous",patient:"Patient",what:"Demande",why:"Motif",at:"Renvoyé le",action:"Action",list:"Demandes renvoyées vers vous",
  rx:"Prescription",lab:"Demande de laboratoire",img:"Demande d’imagerie",blood:"Demande de sang",
  QUESTION:"Question du pharmacien",RETURNED:"Renvoyée vers vous",DECLINED:"Contrôle de sécurité refusé",REFUSED:"Refusée par la banque de sang",
  answer:"Répondre",open:"Ouvrir",failed:"Lecture impossible : {which}. Cela ne signifie pas que rien n’a été renvoyé.",denied:"Votre rôle ne peut pas lire : {which}.",
  srcRx:"questions du pharmacien",srcLab:"demandes de laboratoire renvoyées",srcImg:"demandes d’imagerie renvoyées",srcBlood:"demandes de sang refusées",
  note:"Note",reply:"Votre réponse au pharmacien (3 à 1000 lettres)",sendReply:"Envoyer la réponse",resendNote:"Votre réponse à l’imagerie",resend:"Renvoyer la demande",
  cancel:"Annuler cette demande",again:"Refaire la demande",askAgain:"Demander à nouveau",close:"Fermer",needReply:"Écrivez une réponse d’au moins 3 lettres.",needNote:"Écrivez votre réponse à l’imagerie.",
  refused:"Non envoyé : ",noReply:"Le service n’a pas répondu. Rien ne garantit l’enregistrement : appuyez de nouveau sur le bouton.",
  labHint:"Le laboratoire a clos cette demande. Corrigez-la et refaites la demande.",imgHint:"Répondez à la question et renvoyez la demande. Si l’examen lui-même est à changer, annulez-la et refaites une demande.",
  declinedHint:"Le contrôle de sécurité a été refusé. Cette demande ne peut pas continuer : annulez-la, puis demandez un examen sans danger pour le patient.",
  reading:"Lecture du motif…",noReason:"Le motif n’a pas pu être lu."},
} as const;
/** The coded reasons the laboratory and the pharmacy screens send, in words. A code the hospital added itself is shown in plain letters. */
const REASONS:Record<string,readonly [string,string]>={
 INCOMPLETE_REQUEST:["Request incomplete","Demande incomplète"],TEST_NOT_OFFERED:["Test not offered here","Examen non réalisé ici"],DUPLICATE_REQUEST:["Duplicate request","Demande en double"],
 WRONG_PATIENT_OR_TEST:["Wrong patient or test","Mauvais patient ou examen"],ALLERGY:["Allergy","Allergie"],INTERACTION:["Interaction","Interaction"],DOSE:["Dose","Dose"],QUANTITY:["Quantity","Quantité"],OTHER:["Other","Autre"]};
const PRODUCTS:Record<string,readonly [string,string]>={PACKED_RED_CELLS:["Packed red cells","Culot globulaire"],WHOLE_BLOOD:["Whole blood","Sang total"],PLATELETS:["Platelets","Plaquettes"],PLASMA:["Plasma","Plasma"]};
/** A blood product code in words. */
export const productWords=(code:string|null|undefined,lang:Lang)=>code?PRODUCTS[code]?.[lang==="fr"?1:0]??stateLabel(code,lang):"—";
/** Coded reasons in words; the blood bank writes its refusal in its own words, which are shown as written. */
const reasonWords=(r:Returned,lang:Lang)=>!r.reason?null:r.kind==="blood"?r.reason:REASONS[r.reason]?.[lang==="fr"?1:0]??stateLabel(r.reason,lang);
const fillWhich=(s:string,which:string[])=>s.replace("{which}",which.join(", "));

export type ReturnedReads={items:Returned[];phases:Record<Source,ReadPhase>;/** A list that failed to load. */failed:boolean;/** A list that has not answered yet: "nothing sent back" cannot be said. */reading:boolean;refresh:()=>void};
/** The caller's own rows: the two extra lists below are read only when there is one. */
const ownRow=(rows:readonly Returned[]|null,me:string|null)=>!!me&&(rows??[]).some(r=>r.owner?.toLowerCase()===me.toLowerCase());
/** The four reads behind the card and the home's "Needs attention" line. `rx`: the prescriptions this doctor may see, already read by the page.
 *  `on` false holds every read back (the home reads its queue first). A list that can add nothing is not asked for: pharmacist questions without a
 *  prescription of this doctor, and "was it ordered again" without a returned order or a refused blood request of this doctor. `everyMs`: how often
 *  the timer reads them again; the home shows one line and reads them once a minute, the page itself every 30 seconds. */
export function useReturnedWork(rx:readonly MedicationOrder[]|null|undefined,on=true,everyMs?:number):ReturnedReads{
 const me=useCurrentStaff();
 const [again,setAgain]=useState(0);
 useAutoRefresh(()=>setAgain(n=>n+1),true,everyMs);
 const img=useJsonRead<Returned[]>(on?"/api/imaging/proxy/worklists/requests":null,parseReturnedImaging,again);
 const lab=useJsonRead<Returned[]>(on?"/api/lab/proxy/orders/status/CANCELLED":null,parseReturnedLab,again);
 // Only to know that a returned test was ordered again; when it cannot be read the returned order simply stays on the list.
 const ordered=useJsonRead<LabOrdered[]>(ownRow(lab.data,me)?"/api/lab/proxy/orders":null,parseLabOrdered,again);
 const refused=useJsonRead<Returned[]>(on?"/api/blood-bank/proxy/requests?status=REFUSED&limit=200":null,parseBloodAsked,again);
 const asked=useJsonRead<Returned[]>(ownRow(refused.data,me)?"/api/blood-bank/proxy/requests?limit=200":null,parseBloodAsked,again);
 const open=useJsonRead<{id:string;order:string}[]>(on&&rx?.length?"/api/pharmacy/proxy/questions/open":null,parseOpenQuestions,again);
 // The open list names orders only. The text is read for the prescriptions that are in this doctor's own list, and for no other.
 const wanted=useMemo(()=>{const mine=new Set((rx??[]).map(o=>o.id.toLowerCase()));return [...new Set((open.data??[]).map(q=>q.order).filter(o=>mine.has(o)))].sort();},[rx,open.data]);
 const [questions,setQuestions]=useState<{rows:Returned[];phase:ReadPhase}>({rows:[],phase:"ready"});
 const wantedKey=wanted.join(",");
 useEffect(()=>{
  if(!wantedKey){setQuestions({rows:[],phase:"ready"});return;}
  const ctl=new AbortController(),orders=wantedKey.split(",");
  void Promise.all(orders.slice(0,MAX_QUESTION_READS).map(async order=>{
   try{
    const r=await fetch("/api/pharmacy/proxy/orders/"+order+"/questions",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:ctl.signal});
    return r.ok?parseOrderQuestions(await r.json()):null;
   }catch{return null;}
  })).then(all=>{
   if(ctl.signal.aborted)return;
   setQuestions({rows:all.flatMap(x=>x??[]),phase:orders.length>MAX_QUESTION_READS||all.some(x=>x===null)?"failed":"ready"});
  });
  return()=>ctl.abort();
 },[wantedKey,again]);
 const items=useMemo(()=>{
  // The medicine's name comes from the doctor's own prescription list: the question itself carries none.
  const names=new Map((rx??[]).map(o=>[o.id.toLowerCase(),o.medication]));
  const blood=[...new Map([...(asked.data??[]),...(refused.data??[])].map(b=>[b.key,b])).values()];
  return returnedWork({imaging:img.data,lab:lab.data,ordered:ordered.data,blood,questions:questions.rows.map(q=>({...q,what:names.get(q.order??"")??null}))},me);
 },[rx,img.data,lab.data,ordered.data,asked.data,refused.data,questions.rows,me]);
 // A doctor whose prescriptions were read and are none has no pharmacist question to read: nothing was asked, so nothing failed.
 const noRx=on&&rx!==null&&rx!==undefined&&rx.length===0;
 const phases:Record<Source,ReadPhase>={rx:noRx?"ready":open.phase==="ready"?questions.phase:open.phase,lab:lab.phase,img:img.phase,blood:refused.phase};
 return {items,phases,failed:Object.values(phases).includes("failed"),
  reading:!on||[img,lab,refused,open].some(r=>r.phase==="reading"&&r.data===null),refresh:()=>setAgain(n=>n+1)};
}

function csrf(){
 const v=typeof document==="undefined"?undefined:document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
type Sent={ok:boolean;status:number;error:string};
/** POST questions/{id}/reply. The key stays the same until the service answers, so a retry after a lost reply never answers twice. */
async function replyToPharmacist(question:string,reply:string,key:string):Promise<Sent>{
 try{
  const r=await fetch("/api/pharmacy/proxy/questions/"+question+"/reply",{method:"POST",cache:"no-store",credentials:"same-origin",redirect:"error",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,"x-synq-ops-csrf":csrf()},body:JSON.stringify({reply})});
  const body=await r.json().catch(()=>null) as {error?:unknown;code?:unknown}|null;
  return {ok:r.ok,status:r.status,error:typeof body?.code==="string"?body.code:typeof body?.error==="string"?body.error:"request_failed"};
 }catch{return {ok:false,status:0,error:"unavailable"};}
}
/** GET requests/{id}: the reason of a declined safety review, which no list carries. */
const parseReview=(body:unknown):{reason:string|null}|null=>{
 if(!body||typeof body!=="object")return null;
 const review=(body as {screeningReview?:{reasonCode?:unknown}|null}).screeningReview;
 return {reason:typeof review?.reasonCode==="string"?review.reasonCode:null};
};

/** One item: what was sent back, why, and the one or two things the doctor can do about it. */
function ReturnedDrawer({item:r,lang,name,what,onClose,onDone}:{item:Returned;lang:Lang;name:string;what:string;onClose:()=>void;onDone:()=>void}){
 const t=TEXT[lang];
 const [text,setText]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState<string|null>(null);
 const ids=useRef(intentIds()).current;
 const review=useJsonRead<{reason:string|null}>(r.state==="DECLINED"?"/api/imaging/proxy/requests/"+r.id:null,parseReview);
 const reason=r.state==="DECLINED"?(review.phase==="reading"?t.reading:review.data?.reason?stateLabel(review.data.reason,lang):t.noReason):reasonWords(r,lang)??"—";
 /** One command id per intent (route and content), settled only by a definite answer. */
 const send=async(intent:string,run:(key:string)=>Promise<Sent>)=>{
  if(busy)return;
  setBusy(true);setMsg(null);
  const out=await run(ids.id(intent));
  ids.settle(intent,out.status);
  setBusy(false);
  if(out.ok){onDone();onClose();return;}
  setMsg(out.status===0||out.status>=500?t.noReply:refusedMessage(t.refused,out.error,lang));
 };
 /** Sends one imaging step with the command id that `send` keeps for these words and this request, so a retry is the same command. */
 const post=(route:string,body:Record<string,unknown>)=>send(route+JSON.stringify(body),async commandId=>{
  const x=await imaging<unknown>("POST",route,{commandId,...body});
  return x.ok?{ok:true,status:x.status,error:""}:{ok:false,status:x.status,error:x.error};
 });
 const answer=()=>{
  const v=text.trim();
  if(r.kind==="rx"){if(v.length<3){setMsg(t.needReply);return;}void send("reply|"+r.id+"|"+v,key=>replyToPharmacist(r.id,v,key));return;}
  if(!v){setMsg(t.needNote);return;}
  void post("requests/"+r.id+"/resend",{note:v});
 };
 const canAnswer=r.kind==="rx"||r.kind==="img"&&r.state==="RETURNED";
 const orderAgain=r.kind==="lab"?"M11-S02":r.kind==="img"?"M12-S02":null;
 return <Drawer title={t[r.state as "QUESTION"]??t.title} onClose={onClose} lang={lang}>
  <Detail lang={lang} rows={[[t.patient,name],[t[r.kind],what],[t.why,reason],...(r.note?[[t.note,r.note] as const]:[]),[t.at,r.at?showTime(r.at):"—"]]}/>
  {r.kind!=="rx"&&<p className={cx.g}>{r.kind==="lab"?t.labHint:r.state==="DECLINED"?t.declinedHint:t.imgHint}</p>}
  {canAnswer&&<Field id="ret-answer" label={r.kind==="rx"?t.reply:t.resendNote}><textarea id="ret-answer" className={cx.in} rows={3} maxLength={r.kind==="rx"?1000:500} value={text} onChange={e=>{setText(e.target.value);setMsg(null);}}/></Field>}
  {msg&&<p role="alert">{msg}</p>}
  <Acts>
   {canAnswer&&<Btn primary icon={Send} busy={busy} onClick={answer}>{r.kind==="rx"?t.sendReply:t.resend}</Btn>}
   {orderAgain&&<PatientTaskLink screen={orderAgain} patient={r.patientId} encounter={r.encounterId} className={canAnswer?cx.sm:cx.sm+" "+cx.p}><CornerUpLeft className={cx.i} aria-hidden="true"/>{t.again}</PatientTaskLink>}
   {/* Cancelling closes the request in imaging too: it leaves this list and the department is told (imaging.cancelled). */}
   {r.kind==="img"&&r.version!==null&&<Btn icon={Ban} busy={busy} onClick={()=>void post("requests/"+r.id+"/cancel",{reasonCode:r.state==="DECLINED"?"SAFETY_REVIEW_DECLINED":"RETURNED_TO_DOCTOR",expectedVersion:r.version})}>{t.cancel}</Btn>}
   <Btn onClick={onClose}>{t.close}</Btn>
  </Acts>
 </Drawer>;
}

/** The card above the Orders list. Nothing is drawn when every list was read and nothing was sent back. */
export function ReturnedCard({lang,reads,onBloodSent}:{lang:Lang;reads:ReturnedReads;onBloodSent?:()=>void}){
 const t=TEXT[lang],{items,phases,refresh}=reads;
 const [open,setOpen]=useState<Returned|null>(null);
 const who=usePatientIdentities(items.map(r=>r.patientId));
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const what=(r:Returned)=>r.kind==="blood"?productWords(r.what,lang)+(r.units?" × "+r.units:""):r.what??(r.codes?.length?r.codes.map(c=>stateLabel(c,lang)).join(", "):t[r.kind]);
 const src:Record<Source,string>={rx:t.srcRx,lab:t.srcLab,img:t.srcImg,blood:t.srcBlood};
 const which=(test:(p:ReadPhase)=>boolean)=>(["rx","lab","img","blood"] as Source[]).filter(k=>test(phases[k])).map(k=>src[k]);
 // "off" is also what a service that is down answers, so it is said as unread and never as "nothing sent back".
 const failed=which(p=>p==="failed"||p==="login"||p==="off"),denied=which(p=>p==="denied");
 if(!items.length&&!failed.length&&!denied.length)return null;
 return <DrawnCard icon={Reply} title={t.title+(items.length?" ("+items.length+")":"")} titleId="ord-returned-h" data-doctor-returned="">
  <div aria-live="polite">
   {failed.length>0&&<StateMessage kind="unavailable" message={fillWhich(t.failed,failed)}/>}
   {denied.length>0&&<StateMessage kind="unavailable" message={fillWhich(t.denied,denied)}/>}
  </div>
  {items.length>0&&<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
   <caption className="visually-hidden">{t.list}</caption>
   <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.what}</th><th scope="col"><ThIcon icon={Reply}/>{t.why}</th>
    <th scope="col"><ThIcon icon={Clock}/>{t.at}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
   <tbody>{items.map(r=>{const why=[reasonWords(r,lang),r.note].filter(Boolean).join(": ");const acts=r.kind==="rx"||r.state==="RETURNED"&&r.kind==="img";
    return <tr key={r.key}>
     <td data-primary="" data-label={t.patient}>{name(r.patientId)}</td>
     <td data-label={t.what}>{what(r)}</td>
     <td data-label={t.why}><span className={drawn.pill} data-tone={r.state==="DECLINED"||r.state==="REFUSED"?"urgent":"warning"}>{t[r.state as "QUESTION"]??stateLabel(r.state,lang)}</span>{why&&<> {why}</>}</td>
     <td data-time="" data-label={t.at}>{r.at?showTime(r.at):"—"}</td>
     <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} onClick={()=>setOpen(r)} aria-label={(acts?t.answer:r.kind==="blood"?t.askAgain:t.open)+": "+what(r)+", "+name(r.patientId)}>
      {acts?<Reply aria-hidden="true"/>:r.kind==="blood"?<Droplet aria-hidden="true"/>:<ClipboardList aria-hidden="true"/>}{acts?t.answer:r.kind==="blood"?t.askAgain:t.open}</button></td>
    </tr>;})}</tbody>
  </table></div>}
  {open&&(open.kind==="blood"
   ?<TransfusionRequestDrawer lang={lang} onClose={()=>setOpen(null)} patients={[{id:open.patientId,label:name(open.patientId)}]} onSent={()=>{refresh();onBloodSent?.();}}/>
   :<ReturnedDrawer key={open.key} item={open} lang={lang} name={name(open.patientId)} what={what(open)} onClose={()=>setOpen(null)} onDone={refresh}/>)}
 </DrawnCard>;
}
/** The line of the home's "Needs attention". */
export const returnedWords=(lang:Lang)=>TEXT[lang].title;
