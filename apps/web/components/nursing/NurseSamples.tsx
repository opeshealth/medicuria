"use client";
/**
 * The nurse's "Samples: collect and label", exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL>" PAGES["Samples"] and the drawn kit):
 *  - the list page: head "Samples" / "Collect, label at the bedside, send to the laboratory", the list card (search, "n of t", chips All,
 *    Requested and Collect again, columns Patient, Tests, Tube, State, Action with Collect or Collect again), "Sent to laboratory (n)",
 *    Print dispatch list, and the charts "Samples" and "Tubes needed";
 *  - the Collect sample page: head "Collect sample" / "name · tests", the patient card, and one card with the tube pill, the two drawn
 *    checks (the patient said their name and date of birth and they match; I labelled the tube at the bedside), Time collected and Comment,
 *    then Cancel, Print label and Send to laboratory.
 *
 * Wiring: the laboratory service through the existing /api/lab/proxy BFF (lib/clinical-bff bff("lab")): GET orders (ACCEPTED,
 * RECOLLECT_REQUIRED, COLLECTED), GET orders/{id} for the specimen, the label printed by components/lab/print-specimen-label (printLabels), and
 * POST specimens/{id}/collect. The laboratory's safety checks stay as they are (AGENTS.md section 5): the identity check is sent as the two
 * identifiers the patient gave (name and date of birth); the label read-back is typed or scanned from the label in hand and never filled
 * from the expected number, and the service refuses a mismatch (label_mismatch); the container is named by the nurse. The drawing has no
 * read-back or container field: both are added to the drawn card (CONFLICTS in FILES.md). One command id per intent: a lost answer replays.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import "../drawn/Dw3";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,Clock,FlaskConical,MousePointerClick,NotebookText,Printer,ScanBarcode,Send,TestTube,TriangleAlert} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {dayOfTime} from "../../lib/beds/ward-record";
import {bff} from "../../lib/clinical-bff";
import {CONTAINERS,asKeptCode} from "../../lib/lab/specimen-input.mjs";
import {refusedMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {recordNumber} from "../../lib/registry/patient-search";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {facilityInputToIso,facilityNowInput} from "../dashboards/kit";
import {printLabels} from "../lab/print-specimen-label";
import {takeLabTask} from "../lab/lab-workflow";
import {plainCode} from "../lab/lab-text";
import {Bars,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,PrintRow,SortHead,kit,listClass,matches,usePages} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {NurseSheetButton} from "./NursePrintSheet";
import {PAYMENT_REFUSALS,paymentKind,paymentWords} from "../../lib/payment-state";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:v==null?"":String(v);
const list=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The specimen number printed on a label (as in LabSpecimenSteps): LAB and ten characters without easily confused letters and digits. */
export const ACCESSION=/^LAB[A-HJ-NP-Z2-9]{10}$/;

export const SAMPLES_TEXT={
 en:{title:"Samples",sub:"Collect, label at the bedside, send to the laboratory",patient:"Patient",tests:"Tests",tube:"Tube",state:"State",action:"Action",
  all:"All",requested:"Requested",again:"Collect again",sheetTitle:"Sample dispatch list",sentTo:"Sent to laboratory at",againChip:"Haemolysed: collect again",collect:"Collect",sentTitle:"Sent to laboratory ({n})",sent:"Sent",pending:"Pending",
  printDispatch:"Print dispatch list",dispatchNot:"No dispatch list can be printed yet: the laboratory service has no dispatch sheet.",
  chartSamples:"Samples",today:"Today",samplesWord:"samples",toCollect:"To collect",tubesNeeded:"Tubes needed",
  none:"No sample is waiting.",loading:"Loading…",failed:"The samples to collect could not be loaded. This does not mean there are none.",retry:"Try again",
  off:"The laboratory is not switched on for this hospital.",setup:"The laboratory service is not connected yet.",signin:"Your session has ended. Sign in again.",denied:"Your role cannot collect samples.",
  collectTitle:"Collect sample",years:"years",female:"Female",male:"Male",outpatients:"Outpatients, no bed",allergy:"Allergy: {a}",tubeIs:"Tube: {t}",
  idCheck:"The patient said their name and date of birth, and they match",labelCheck:"I labelled the tube at the bedside",
  readback:"Label number (scan or type it from the tube)",container:"Tube used",time:"Time collected",comment:"Comment",commentNot:"The laboratory service has no field for a collection comment yet.",
  cancel:"Cancel",print:"Print label",send:"Send to laboratory",saving:"Sending…",
  eId:"Confirm the patient's identity",eLabel:"Label the tube before it leaves the bedside",eReadback:"Scan or type the label number from the tube (LAB and 10 characters)",
  eContainer:"Write the tube used",eTime:"Enter the time collected",eNoSpecimen:"This order has no sample waiting to be collected.",
  printed:"Label ready to print",printBlocked:"The label could not be printed: the browser blocked the print window.",
  sentOk:"Sent to laboratory",refused:"Not sent: ",lost:"The answer did not arrive. Press Send to laboratory again: nothing is recorded twice.",
  badCollection:"check the tube used (for example EDTA tube), the two checks and the number read from the label.",mismatch:"The label number does not match this sample. Check the tube in your hand.",readFailed:"This order could not be read. Try again."},
 fr:{title:"Prélèvements",sub:"Prélever, étiqueter au lit, envoyer au laboratoire",patient:"Patient",tests:"Examens",tube:"Tube",state:"État",action:"Action",
  all:"Tous",requested:"Demandé",again:"Reprélever",sheetTitle:"Bordereau d’envoi au laboratoire",sentTo:"Envoyé au laboratoire à",againChip:"Hémolysé : reprélever",collect:"Prélever",sentTitle:"Envoyés au laboratoire ({n})",sent:"Envoyé",pending:"En attente",
  printDispatch:"Imprimer le bordereau",dispatchNot:"Aucun bordereau ne peut encore être imprimé : le service du laboratoire n’en a pas.",
  chartSamples:"Prélèvements",today:"Aujourd’hui",samplesWord:"prélèvements",toCollect:"À prélever",tubesNeeded:"Tubes nécessaires",
  none:"Aucun prélèvement n’attend.",loading:"Chargement…",failed:"Les prélèvements à faire n’ont pas pu être chargés. Cela ne veut pas dire qu’il n’y en a pas.",retry:"Réessayer",
  off:"Le laboratoire n’est pas activé pour cet hôpital.",setup:"Le service du laboratoire n’est pas encore connecté.",signin:"Votre session a pris fin. Reconnectez-vous.",denied:"Votre rôle ne permet pas de faire des prélèvements.",
  collectTitle:"Faire le prélèvement",years:"ans",female:"Féminin",male:"Masculin",outpatients:"Consultations externes, sans lit",allergy:"Allergie : {a}",tubeIs:"Tube : {t}",
  idCheck:"Le patient a dit son nom et sa date de naissance, et ils correspondent",labelCheck:"J’ai étiqueté le tube au lit du patient",
  readback:"Numéro de l’étiquette (scanner ou saisir depuis le tube)",container:"Tube utilisé",time:"Heure du prélèvement",comment:"Commentaire",commentNot:"Le service du laboratoire n’a pas encore de champ pour un commentaire de prélèvement.",
  cancel:"Annuler",print:"Imprimer l’étiquette",send:"Envoyer au laboratoire",saving:"Envoi…",
  eId:"Confirmez l’identité du patient",eLabel:"Étiquetez le tube avant qu’il quitte le lit",eReadback:"Scannez ou saisissez le numéro de l’étiquette du tube (LAB et 10 caractères)",
  eContainer:"Indiquez le tube utilisé",eTime:"Indiquez l’heure du prélèvement",eNoSpecimen:"Cette demande n’a aucun prélèvement à faire.",
  printed:"Étiquette prête à imprimer",printBlocked:"L’étiquette n’a pas pu être imprimée : le navigateur a bloqué la fenêtre d’impression.",
  sentOk:"Envoyé au laboratoire",refused:"Non envoyé : ",lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Envoyer au laboratoire : rien n’est enregistré deux fois.",
  badCollection:"vérifiez le tube utilisé (par exemple tube EDTA), les deux contrôles et le numéro lu sur l’étiquette.",mismatch:"Le numéro de l’étiquette ne correspond pas à ce prélèvement. Vérifiez le tube que vous tenez.",readFailed:"Cette demande n’a pas pu être lue. Réessayez."},
} as const;
type T=typeof SAMPLES_TEXT.en|typeof SAMPLES_TEXT.fr;
type Blocked=""|"off"|"setup"|"signin"|"denied";
const blockedOf=(status:number,error:string):Blocked=>error==="module_not_authorized"?"off":error==="cell_not_integrated"?"setup":status===401?"signin":status===403?"denied":"";

/** What the collect command is sent with, or the first problem as "field:words". The drawn checks first, then the laboratory's own. */
export function collectBody(f:{idc:boolean;lbl:boolean;readback:string;container:string;at:string;com?:string;unpaid?:string},specimen:Json|null,t:T,day:string,timeZone?:string):{ok:true;body:Json}|{ok:false;field:string;words:string}{
 if(!specimen)return {ok:false,field:"form",words:t.eNoSpecimen};
 if(!f.idc)return {ok:false,field:"idc",words:t.eId};
 if(!f.lbl)return {ok:false,field:"lbl",words:t.eLabel};
 if(!ACCESSION.test(f.readback))return {ok:false,field:"rb",words:t.eReadback};
 if(!asKeptCode(f.container))return {ok:false,field:"cont",words:t.eContainer};
 const iso=/^\d{2}:\d{2}$/.test(f.at)&&/^\d{4}-\d{2}-\d{2}$/.test(day)?facilityInputToIso(day+"T"+f.at,timeZone||undefined):"";
 if(!iso||!Number.isFinite(Date.parse(iso)))return {ok:false,field:"ct",words:t.eTime};
 return {ok:true,body:{identifiersVerified:["NAME","BIRTH_DATE"],labelReadback:f.readback,containerCode:asKeptCode(f.container),collectedAt:iso,
  ...(f.unpaid&&f.unpaid.trim().length>2?{paymentOverrideReason:f.unpaid.trim().slice(0,500)}:{}),
  ...(f.com&&f.com.trim()?{comment:f.com.trim().slice(0,500)}:{}),
  ...(Number.isSafeInteger(specimen.version)?{expectedVersion:specimen.version as number}:{})}};
}

/** Samples waiting to be collected. Collecting needs the identity check and the label; a repeat after a lost reply sends the same command. */
export function NurseSamples(){
 const profile=useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t:T=SAMPLES_TEXT[L];
 const [orders,setOrders]=useState<{rows:Json[]|null;failed:boolean}>({rows:null,failed:false});
 const [details,setDetails]=useState<Record<string,Json>>({});
 const [names,setNames]=useState<Record<string,string>>({});
 const [blocked,setBlocked]=useState<Blocked>(""),[tick,setTick]=useState(0);
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all"),[sort,setSort]=useState<{col:number;dir:1|-1}>({col:0,dir:1});
 const [sel,setSel]=useState(""),[busy,setBusy]=useState(false),[bad,setBad]=useState("");
 const [f,setF]=useState({idc:false,lbl:false,readback:"",container:"",at:"",com:"",unpaid:""});
 const commands=useRef<Record<string,string>>({}),seen=useRef<Record<string,string>>({});
 // A new order or a sample to take again appears by itself; not while the nurse is writing one.
 useAutoRefresh(()=>setTick(n=>n+1),!sel&&!busy);
 useEffect(()=>{let live=true;
  void bff<{orders?:unknown}>("lab","GET","orders").then(r=>{if(!live)return;
   if(!r.ok){const b=blockedOf(r.status,r.error);setBlocked(b);setOrders(o=>({rows:o.rows,failed:!b}));return;}
   const next=list(r.data.orders).filter(o=>UUID.test(str(o.orderId)));
   // An order that moved on has another sample: its details are read again.
   const moved=next.filter(o=>seen.current[str(o.orderId)]!==undefined&&seen.current[str(o.orderId)]!==str(o.status)).map(o=>str(o.orderId));
   seen.current=Object.fromEntries(next.map(o=>[str(o.orderId),str(o.status)]));
   if(moved.length)setDetails(d=>Object.fromEntries(Object.entries(d).filter(([id])=>!moved.includes(id))));
   setBlocked("");setOrders({rows:next,failed:false});});
  void bff<{versions?:unknown}>("lab","GET","config/TEST").then(r=>{if(live&&r.ok)setNames(Object.fromEntries(list(r.data.versions).filter(v=>v.status==="ACTIVE").map(v=>[str(v.testCode),str(v.display)||plainCode(str(v.testCode),L)])));});
  return()=>{live=false;};},[tick,L]);
 // setToast: what was refused or must be corrected (stays until closed); say: what was saved.
 const notice=useSavedNotice(),setToast=notice.fail,say=notice.say;
 const waiting=(orders.rows??[]).filter(o=>["ACCEPTED","RECOLLECT_REQUIRED"].includes(str(o.status)));
 const sentRows=(orders.rows??[]).filter(o=>str(o.status)==="COLLECTED");
 // Each listed order's specimens (the tube to use, the time sent), read once per order.
 const wanted=[...waiting,...sentRows].map(o=>str(o.orderId)).filter(id=>!(id in details)).slice(0,40).join(",");
 useEffect(()=>{if(!wanted)return;let live=true;
  // Four at a time, and shown together: the list is not filled in tube by tube, one read after the other.
  const queue=wanted.split(","),got:Record<string,Json>={};
  const work=async()=>{for(let id=queue.shift();id&&live;id=queue.shift()){const r=await bff<Json>("lab","GET","orders/"+id);got[id]=r.ok&&str(r.data.orderId)===id?r.data:{};}};
  void Promise.all([work(),work(),work(),work()]).then(()=>{if(live)setDetails(d=>({...d,...got}));});return()=>{live=false;};},[wanted]);
 const who=usePatientIdentities([...waiting,...sentRows].map(o=>str(o.patientId)).filter(id=>UUID.test(id)));
 const pname=(id:string)=>who[id.toLowerCase()]?.name??(who[id.toLowerCase()]?.loading?"…":"—");
 const tests=(o:Json)=>(Array.isArray(o.testCodes)?o.testCodes:Array.isArray(o.tests)?o.tests:[]).map(str).filter(Boolean).map(code=>names[code]??plainCode(code,L)).join(", ")||"—";
 const specimensOf=(o:Json)=>list(details[str(o.orderId)]?.specimens);
 const toTake=(o:Json)=>specimensOf(o).find(x=>str(x.status)==="AWAITING_COLLECTION")??null;
 const tubeOf=(o:Json)=>{const sp=toTake(o)??specimensOf(o)[0];return sp?plainCode(str(sp.specimenTypeCode),L)||"—":details[str(o.orderId)]?"—":"…";};
 const againWhy=(o:Json)=>{const all=specimensOf(o),x=toTake(o),old=all.find(y=>str(y.specimenId)===str(x?.replacesSpecimenId));return old&&str(old.rejectReasonCode)?plainCode(str(old.rejectReasonCode),L)+": "+t.again.toLowerCase():t.again;};
 const cols=(o:Json):string[]=>[pname(str(o.patientId)),tests(o),tubeOf(o),str(o.status)];
 const shown=useMemo(()=>waiting.filter(o=>chip==="all"||(chip==="requested"?str(o.status)==="ACCEPTED":str(o.status)==="RECOLLECT_REQUIRED"))
  .filter(o=>matches(query,...cols(o))).sort((a,b)=>cols(a)[sort.col].localeCompare(cols(b)[sort.col],L)*sort.dir),
  [waiting,chip,query,sort,who,details,names,L]);// eslint-disable-line react-hooks/exhaustive-deps
 const paged=usePages(shown,chip+"|"+query),sentPaged=usePages(sentRows);
 /** The sheet to print, in the language asked for (the letterhead sheet can carry French and English together). */
 const dispatchSheet=(l:Lang)=>{const w=SAMPLES_TEXT[l];return {title:w.sheetTitle,file:"sample-dispatch-list",head:[w.patient,w.tests,w.tube,w.sentTo,"LAB"],signs:l==="fr"?["Envoyé par","Reçu par le laboratoire"]:["Sent by","Received by laboratory"],
  rows:sentRows.map(o=>{const sp=specimensOf(o).find(x=>str(x.status)==="COLLECTED");return [pname(str(o.patientId)),tests(o),sp?plainCode(str(sp.specimenTypeCode),l)||"—":"—",sp&&str(sp.collectedAt)?showTime(str(sp.collectedAt)):"—",sp?str(sp.accessionNo)||"—":"—"];})};};
 const order=waiting.find(o=>str(o.orderId)===sel)??null;
 const specimen=order?toTake(order):null;
 const allergy=usePatientAllergyStatus(order?str(order.patientId):null,L);
 const open=useCallback((o:Json)=>{setSel(str(o.orderId));setBad("");setToast("");setF({idc:false,lbl:false,readback:"",container:"",at:facilityNowInput(profile.timeZone||undefined).slice(11,16),com:"",unpaid:""});window.scrollTo(0,0);
  // The order is read again on open, so the specimen and its version are current.
  void bff<Json>("lab","GET","orders/"+str(o.orderId)).then(r=>{if(r.ok&&str(r.data.orderId)===str(o.orderId))setDetails(d=>({...d,[str(o.orderId)]:r.data}));else if(!r.ok)setToast(t.readFailed);});},[profile.timeZone,t]);
 // "Collect" on the home names the order: its form opens as soon as the list is read, so Collect is not pressed again here. An order that is no longer
 // waiting leaves the list as it is. The two checks, the label number and the tube are never filled in for the nurse.
 const handed=useRef<string|null>(null),handedRead=useRef(false);
 useEffect(()=>{
  if(!handedRead.current){handedRead.current=true;handed.current=takeLabTask("M11-S03")?.order??null;}
  if(!handed.current||!orders.rows)return;
  const o=waiting.find(x=>str(x.orderId).toLowerCase()===handed.current);handed.current=null;if(o)open(o);
 },[orders.rows]);// eslint-disable-line react-hooks/exhaustive-deps
 const back=()=>{setSel("");setBad("");};
 /** A sample taken just before midnight and written just after it belongs to the day before. */
 const takenDay=()=>dayOfTime("past",facilityToday(),f.at,x=>facilityInputToIso(x,profile.timeZone||undefined));
 function print(){
  if(!order||!specimen){setToast(t.eNoSpecimen);return;}
  const iso=/^\d{2}:\d{2}$/.test(f.at)&&takenDay()?facilityInputToIso(takenDay()+"T"+f.at,profile.timeZone||undefined):"";
  const ok=printLabels([{accession:str(specimen.accessionNo),patient:pname(str(order.patientId)),recordNo:recordNumber(str(order.patientId)),tests:tests(order),
   type:plainCode(str(specimen.specimenTypeCode),L),collectedAt:showTime(iso||new Date().toISOString()),lang:L,recollect:!!specimen.replacesSpecimenId}]);
  if(ok)say(t.printed);else setToast(t.printBlocked);
 }
 async function send(){
  if(busy||!order)return;
  const built=collectBody(f,specimen,t,takenDay(),profile.timeZone||undefined);
  if(!built.ok){setBad(built.field);setToast(built.words);requestAnimationFrame(()=>document.getElementById("ns-"+built.field)?.focus());return;}
  const route="specimens/"+str(specimen!.specimenId).toLowerCase()+"/collect",intent=route+" "+JSON.stringify(built.body),commandId=commands.current[intent]??=uuidV4();
  setBusy(true);setToast("");
  try{
   const r=await bff<Json>("lab","POST",route,{body:{commandId,...built.body},idempotencyKey:commandId});
   if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[intent];
   if(!r.ok){const b=blockedOf(r.status,r.error);if(b==="signin"){setToast(t.signin);return;}if(b==="denied"){setToast(t.denied);return;}
    setToast(r.status===0||r.status>=500?t.lost:r.error==="label_mismatch"?t.mismatch:r.error==="invalid_collection"?t.refused+t.badCollection:refusedMessage(t.refused,r.error,L));if(r.error==="label_mismatch")setBad("rb");return;}
   back();setTick(n=>n+1);setDetails(d=>{const n={...d};delete n[str(order.orderId)];return n;});say(t.sentOk); // V741: the comment is stored with the collection
  }finally{setBusy(false);}
 }
 const toastEl=<SavedNotice notice={notice} className={s.toast} data={{"data-nurse-samples-toast":""}}/>;
 const blockedEl=blocked?<p className={s.g} role="alert">{t[blocked]}</p>:null;
 // ---- the Collect sample page ----
 if(order){
  const pid=str(order.patientId),ident=who[pid.toLowerCase()];
  const demo=[ident?.sex?(/^f/i.test(ident.sex)?t.female:t.male):"",identityAge(ident,L),patientRef(pid)].filter(Boolean).join(" · ");
  const fld=(id:"readback"|"container"|"at",key:string,label:string,Icon:typeof Clock,extra:Record<string,string>={},cls="")=><div className={s.field}>
   <label className={s.label} htmlFor={"ns-"+key}><Icon aria-hidden="true"/>{label}</label>
   <input className={s.in+(cls?" "+cls:"")} id={"ns-"+key} autoComplete="off" value={f[id]} aria-invalid={bad===key||undefined} onChange={e=>{setBad("");const v=e.target.value;setF(x=>({...x,[id]:id==="readback"?v.trim().toUpperCase():v}));}} {...extra}/></div>;
  return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M11-S03" data-nurse-samples="collect" data-order-id={str(order.orderId)}>
   <DrawnHead icon={TestTube} title={t.collectTitle} sub={pname(pid)+" · "+tests(order)}/>
   <section className={s.card} aria-label={pname(pid)} data-nurse-samples-banner="">
    <b className={s.who}>{pname(pid)}</b>{demo?<div className={s.g}>{demo}</div>:null}
    {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="unknown"?<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>:null}
   </section>
   <form className={s.card} noValidate onSubmit={e=>{e.preventDefault();void send();}} data-nurse-samples-card="">
    <div className={s.pill} data-tone="rou"><TestTube aria-hidden="true"/>{t.tubeIs.replace("{t}",tubeOf(order))}</div>
    <label className={c.check} data-invalid={bad==="idc"||undefined}><input type="checkbox" id="ns-idc" checked={f.idc} onChange={e=>{setBad("");setF(x=>({...x,idc:e.target.checked}));}}/><span>{t.idCheck}</span></label>
    <label className={c.check} data-invalid={bad==="lbl"||undefined}><input type="checkbox" id="ns-lbl" checked={f.lbl} onChange={e=>{setBad("");setF(x=>({...x,lbl:e.target.checked}));}}/><span>{t.labelCheck}</span></label>
    {/* Not drawn: the laboratory's label read-back and container (AGENTS.md section 5; CONFLICTS in FILES.md). */}
    <div className={s.row}>
     {fld("readback","rb",t.readback,ScanBarcode,{maxLength:"13",autoCapitalize:"characters",spellCheck:"false",inputMode:"text"},c.readback)}
     {fld("container","cont",t.container,FlaskConical,{maxLength:"64",list:"ns-containers",autoComplete:"off"})}
     <datalist id="ns-containers">{CONTAINERS.map(c=><option key={c[0]} value={L==="fr"?c[1]:c[0]}/>)}</datalist>
    </div>
    <div className={s.row}>
     {fld("at","ct",t.time,Clock,{type:"time"})}
     <div className={s.field}><label className={s.label} htmlFor="ns-sc"><NotebookText aria-hidden="true"/>{t.comment}</label>
      <input className={s.in} id="ns-sc" autoComplete="off" maxLength={500} value={f.com} onChange={e=>setF(x=>({...x,com:e.target.value}))}/></div>
    </div>
    {/* Payment before the sample (V1249): an admitted patient, an emergency and an urgent order never see this. */}
    {(details[str(order.orderId)]??order).paymentHolds===true?<div className={s.field}><div className={s.pill} data-tone="warn"><TriangleAlert aria-hidden="true"/>{PAYMENT_REFUSALS[paymentKind(details[str(order.orderId)]??order)==="price"?"payment_price_missing":"payment_required"][L==="fr"?1:0]}</div>
     <label className={s.label} htmlFor="ns-unpaid"><NotebookText aria-hidden="true"/>{L==="fr"?"Prélever sans paiement : écrivez le motif":"Take it unpaid: write the reason"}</label>
     <input className={s.in} id="ns-unpaid" autoComplete="off" maxLength={500} value={f.unpaid} onChange={e=>setF(x=>({...x,unpaid:e.target.value}))}/></div>:null}
    <div className={s.end}>
     <button type="button" className={"button-secondary "+s.btn} onClick={back} disabled={busy}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
     <button type="button" className={"button-secondary "+s.btn} onClick={print} disabled={busy||!specimen} data-nurse-samples-print=""><Printer aria-hidden="true"/>{t.print}</button>
     <button type="submit" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined} data-nurse-samples-send=""><Send aria-hidden="true"/>{busy?t.saving:t.send}</button>
    </div>
   </form>
   {toastEl}
  </Dw3Page>;
 }
 // ---- the list ----
 const heads=[t.patient,t.tests,t.tube,t.state];
 const tubes=[...waiting.reduce((m,o)=>{const k=tubeOf(o);return k==="…"?m:m.set(k,(m.get(k)??0)+1);},new Map<string,number>())] as ChartRow[];
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M11-S03" data-nurse-samples="list">
  <DrawnHead icon={TestTube} title={t.title} sub={t.sub}/>
  <section className={kit.listCard} aria-label={t.title} data-nurse-samples-list="">
   {blockedEl}
   {!blocked?<ListTools lang={L} query={query} onQuery={setQuery} shown={shown.length} total={waiting.length} chip={chip} onChip={setChip}
    chips={[{id:"all",label:t.all,count:waiting.length},{id:"requested",label:t.requested,count:waiting.filter(o=>str(o.status)==="ACCEPTED").length},{id:"again",label:t.againChip,count:waiting.filter(o=>str(o.status)==="RECOLLECT_REQUIRED").length}]}/>:null}
   {blocked?null:orders.failed?<p className={c.alert} role="alert">{t.failed} <button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}>{t.retry}</button></p>
   :orders.rows===null?<p className={s.g} role="status">{t.loading}</p>:!shown.length?<p className={s.g} role="status">{t.none}</p>
   :<table className={listClass}><thead><tr>{heads.map((h,i)=><SortHead key={h} label={h} on={sort.col===i} dir={sort.dir===1?"asc":"desc"} onSort={()=>setSort(p=>({col:i,dir:p.col===i?(-p.dir as 1|-1):1}))}/>)}
     <th scope="col"><MousePointerClick aria-hidden="true" className={s.thIcon}/>{t.action}</th></tr></thead>
    <tbody>{paged.part.map(o=>{const again=str(o.status)==="RECOLLECT_REQUIRED";return <tr key={str(o.orderId)} data-order-id={str(o.orderId)}>
     <td data-label={t.patient}><b className={s.n}>{pname(str(o.patientId))}</b><small className={s.small}>{patientRef(str(o.patientId))}</small></td>
     <td data-label={t.tests}>{tests(o)}</td>
     <td data-label={t.tube}>{tubeOf(o)}</td>
     <td data-label={t.state}><span className={s.pill} data-tone={again?"urg":"warn"}>{again?againWhy(o):t.requested}</span>{paymentKind(o)?<> <span className={s.pill} data-tone={paymentKind(o)==="paid"?"ok":paymentKind(o)==="later"?"rou":"warn"}>{paymentWords(o,"lab",L==="fr")}</span></>:null}</td>
     <td data-label={t.action}><button type="button" className={"button-primary "+s.btn} onClick={()=>open(o)} data-nurse-samples-collect=""><TestTube aria-hidden="true"/>{again?t.again:t.collect}</button></td>
    </tr>;})}</tbody></table>}
   <ListFoot lang={L} paging={paged.foot}/>
  </section>
  {sentRows.length?<>
   <h2 className={c.h2}><Send aria-hidden="true"/>{t.sentTitle.replace("{n}",String(sentRows.length))}</h2>
   <section className={kit.listCard} aria-label={t.sentTitle.replace("{n}",String(sentRows.length))} data-nurse-samples-sent="">
    <table className={listClass}><thead><tr>{[t.patient,t.tests,t.sent,t.state].map(h=><th scope="col" key={h}><WordIcon words={h}/>{h}</th>)}</tr></thead>
     <tbody>{sentPaged.part.map(o=>{const at=str(specimensOf(o).find(x=>str(x.status)==="COLLECTED")?.collectedAt);return <tr key={str(o.orderId)}>
      <td data-label={t.patient}><b className={s.n}>{pname(str(o.patientId))}</b><small className={s.small}>{patientRef(str(o.patientId))}</small></td>
      <td data-label={t.tests}>{tests(o)}</td>
      <td data-label={t.sent}>{at?<time dateTime={at}>{showTime(at)}</time>:"—"}</td>
      <td data-label={t.state}><span className={s.pill} data-tone="warn">{t.pending}</span></td>
     </tr>;})}</tbody></table>
    <ListFoot lang={L} paging={sentPaged.foot}/>
   </section></>:null}
  {/* Drawn document "Sample dispatch list" with its two signature lines, printed by the one print engine. */}
  <PrintRow><NurseSheetButton doc="manifest" label={t.printDispatch} lang={L} documentRef={"samples-"+facilityToday()} make={dispatchSheet}/></PrintRow>
  <ChartGrid data-nurse-samples-charts="">
   <ChartCard title={t.chartSamples} sub={t.today}><Ring label={t.samplesWord} empty={t.none} rows={[[t.toCollect,waiting.length],[t.sent,sentRows.length]]}/></ChartCard>
   <ChartCard title={t.tubesNeeded}><Bars rows={tubes} empty={t.none}/></ChartCard>
  </ChartGrid>
  {toastEl}
 </Dw3Page>;
}
export default NurseSamples;
