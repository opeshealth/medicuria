"use client";
/**
 * "Links between services" of the control panel (drawing 23): every hand-over between the parts of the platform and to the outside, with its state, what
 * waits and since when, problems first; then the messages nobody received, with "Send again" and "Told another way". Each service decides who may read its
 * part and who may act. No line names a patient. The words of the links are those of lib/service-links.mjs; what a missing link means is what
 * deploy/synthetic/check-links.sh tells the installer.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRight,CircleCheck,CircleX,Clock,Link2Off,Phone,PlugZap,RefreshCw,Send} from "lucide-react";
import {StateMessage} from "../../dashboards/kit";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {serverMessage} from "../../../lib/clinical/server-message";
import {csrfHeader} from "../../../lib/clinical-bff";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {eventName,handOffReason,linkName,timerName} from "../../../lib/service-links.mjs";
import {intentIds} from "../../../lib/uuid";
import type {Locale} from "../text";
import {Chips,Head,Pill,WhyDialog,styles,words} from "./parts";
import type {Icon,PanelProps,Tone} from "./parts";
import own from "./Links.module.css";
import {useMayWork} from "../../identity-and-access/admin-it/use-work";

/** Why a part has no answer. "off": the service says it is not set up here. */
type Missing="hidden"|"login"|"offline"|"failed"|"off";
export type Part<T>=T|Missing;
type Lost={eventId:string;eventType:string;aggregateType:string;givenUpAt:string;reason:string|null};
type Clinical={lateAfterMinutes:number;links:{aggregates:string[];events?:string[];running:boolean;late:boolean;waiting:number;oldestWaitingAt:string|null;lastDeliveredAt:string|null}[];
 notConnected?:{aggregates:string[];events:string[]}[];timers?:{kind:string;lastRunAt:string|null;late:boolean}[];undeliveredTotal:number;undelivered:Lost[]};
type Pharmacy={lateAfterMinutes:number;lastCheckedAt:string|null;checkError:string|null;lastDeliveredAt:string|null;waiting:number;oldestWaitingAt:string|null;refused:number;
 items:{deliveryId:string;orderRef:string|null;occurredAt:string;reason:string|null;canSendAgain:boolean}[]};
type Job={item_id:string;channel:string;state:string;delivery_attempts:number;next_attempt_at:string|null;last_error_class:string|null;created_at:string;dead_lettered_at:string|null};
/** queue: what still has to go out, oldest first, at most 100 of each state (more: there are others). told: the given-up ones somebody passed on by hand. */
type Messages={undeliveredSince:string|null;lateAfterMinutes:number;queue:Part<Job[]>;more:boolean;dead:Part<Job[]>;told:Part<{item_id:string}[]>;sms:Part<{sms:boolean}>;provider:Part<{provider:string}>};
type Exchange={connection:string;counts:{state:string;n:number}[];pausedUntil:string|null;oldest:string|null;last:string|null;errors:Part<{total:number}>};
type Insurers={kinds:{kind:string;on:boolean;active:number}[]};
type Images={items:{status:string;content:Record<string,unknown>}[]};
type Figures={status:string;watermark:string|null;stale:boolean;quarantined:number|null}[];
export type Reads={clinical:Part<Clinical>;pharmacy:Part<Pharmacy>;messages:Part<Messages>;exchange:Part<Exchange>;insurers:Part<Insurers>;images:Part<Images>;figures:Part<Figures>};

/** ready: set up, but the platform keeps no arrivals for it, so it is never called "working". */
export type State="stopped"|"late"|"off"|"ready"|"working";
export type Row={key:string;name:string;outside:boolean;state:State;/** null: not known or not counted. */waiting:number|null;more?:boolean;oldest:string|null;last:string|null;lost:number;note?:string;open?:string};
export type LostRow={key:string;kind:"clinical"|"pharmacy"|"message";id:string;what:string;when:string;why:string;can:boolean};
const ORDER:State[]=["stopped","late","off","ready","working"];
export const got=<T,>(p:Part<T>|undefined):T|null=>p!==undefined&&typeof p!=="string"?p as T:null;
const FAILURES="/workforce/notifications/delivery-failures-and-escalation",EXCHANGE="/workforce/programmes/exchange/";

/** What does not work while a clinical link is missing, by the record it carries. */
const WITHOUT:Record<string,[string,string]>={
 observation_alert:["Critical vital signs: no message reaches the doctor.","Signes vitaux critiques : aucun message n’arrive au médecin."],
 triage_escalation:["Triage escalations: no message reaches the doctor.","Escalades du triage : aucun message n’arrive au médecin."],
 imaging_critical:["Critical imaging findings: no message reaches the doctor.","Constats critiques d’imagerie : aucun message n’arrive au médecin."],
 nurse_doctor_report:["Nurses’ reports: no message reaches the doctor.","Signalements des infirmiers : aucun message n’arrive au médecin."],
 lab_critical:["Critical laboratory results: no message reaches the doctor.","Résultats critiques du laboratoire : aucun message n’arrive au médecin."],
 nursing_task:["Nursing tasks: no reminder before the time.","Tâches infirmières : aucun rappel avant l’heure."],
 patient_death:["A recorded death does not close the appointments, the patient’s portal account or the family’s access.","Un décès enregistré ne ferme ni les rendez-vous, ni le compte du patient sur le portail, ni l’accès de la famille."],
 patient:["A merged or restored patient file is not told to the health programmes.","Un dossier fusionné ou rétabli n’est pas signalé aux programmes de santé."],
 lab_result:["Verified laboratory results do not reach the health programmes (malaria).","Les résultats vérifiés du laboratoire n’arrivent pas aux programmes de santé (paludisme)."],
 consultation_call:["A called patient gets no SMS; the waiting-room screen and the portal show the call.","Le patient appelé ne reçoit pas de SMS ; l’écran de la salle d’attente et le portail affichent l’appel."],
};
/** The connections to insurers and public cover, by kind. */
const COVER:Record<string,[string,string]>={REGISTRY:["register of insured people","registre des assurés"],AUTHORITY:["authority of the payer","autorité du payeur"],ELIGIBILITY:["right to cover","droit à la prise en charge"],TARIFF:["tariffs","tarifs"]};
const past=(at:string|null,minutes:number,now:number)=>!!at&&now-Date.parse(at)>minutes*60_000;
const first=(all:(string|null)[])=>all.reduce<string|null>((a,b)=>!b?a:!a||Date.parse(b)<Date.parse(a)?b:a,null);
const latest=(all:(string|null)[])=>all.reduce<string|null>((a,b)=>!b?a:!a||Date.parse(b)>Date.parse(a)?b:a,null);
/** Whether a given-up message travelled on this link: by its event where links share a record, else by its record. */
const carries=(l:Clinical["links"][number],u:Lost)=>l.events?.length?l.events.includes(u.eventType):l.aggregates.includes(u.aggregateType);
/** A message that is due: one set for later waits on purpose, and so does one whose list of receivers names nobody. */
const due=(j:Job,now:number)=>!(j.next_attempt_at&&j.delivery_attempts===0&&Date.parse(j.next_attempt_at)>now)&&j.last_error_class!=="CONFIG";
/** Given-up messages nobody passed on by hand; null when this person may not read who was told. */
function givenUp(m:Messages):Job[]|null{
 const dead=got(m.dead),told=got(m.told);
 if(!dead||!told)return null;
 const done=new Set(told.map(x=>x.item_id));
 return dead.filter(j=>!done.has(j.item_id));
}

/** Every link the services report, problems first. Pure: what a service did not say is left empty, never guessed. */
export function linkRows(r:Reads,locale:Locale,now:number):Row[]{
 const tr=words(locale),rows:Row[]=[],none={waiting:null,oldest:null,last:null,lost:0};
 const c=got(r.clinical),p=got(r.pharmacy),m=got(r.messages),x=got(r.exchange),i=got(r.insurers),im=got(r.images),f=got(r.figures);
 for(const l of c?.links??[]){
  const key=[...(l.events??[]),...l.aggregates],lost=c!.undelivered.filter(u=>carries(l,u)).length;
  rows.push({key:"c:"+key.join("+"),name:linkName(key,locale),outside:false,state:!l.running?"stopped":l.late||lost?"late":"working",waiting:l.waiting,oldest:l.oldestWaitingAt,last:l.lastDeliveredAt,lost,
   // The service gives no "oldest" for what is held back on purpose (a reminder, a patient who has not paid yet).
   note:l.waiting>0&&!l.oldestWaitingAt?tr("These wait on purpose, for example until the payment or the measures are done.","Ils attendent volontairement, par exemple jusqu’au paiement ou aux mesures."):undefined});
 }
 for(const l of c?.notConnected??[]){
  const key=[...l.events,...l.aggregates],say=l.aggregates.map(a=>WITHOUT[a]).find(Boolean);
  rows.push({...none,key:"off:"+key.join("+"),name:linkName(key,locale),outside:false,state:"off",note:say&&tr(...say)});
 }
 for(const t of c?.timers??[])rows.push({...none,key:"t:"+t.kind,name:timerName(t.kind,locale),outside:false,state:t.late?"stopped":"working",last:t.lastRunAt});
 const toPharmacy=tr("Prescriptions to the pharmacy","Ordonnances à la pharmacie");
 if(r.pharmacy==="off")rows.push({...none,key:"pharmacy",name:toPharmacy,outside:false,state:"off",note:tr("Prescriptions do not reach the pharmacy.","Les ordonnances n’arrivent pas à la pharmacie.")});
 if(p)rows.push({key:"pharmacy",name:toPharmacy,outside:false,waiting:p.waiting,oldest:p.oldestWaitingAt,last:p.lastDeliveredAt,lost:p.refused,note:p.checkError?handOffReason(p.checkError,locale):undefined,
  state:!p.lastCheckedAt||past(p.lastCheckedAt,p.lateAfterMinutes,now)?"stopped":p.checkError||p.refused||past(p.oldestWaitingAt,p.lateAfterMinutes,now)?"late":"working"});
 if(m){
  const queue=got(m.queue),dead=givenUp(m),of=(sms:boolean)=>queue?.filter(j=>(sms?j.channel==="sms":j.channel==="internal")&&due(j,now))??null;
  const staff=of(false),old=first(staff?.map(j=>j.created_at)??[]),lost=dead?.filter(j=>j.channel==="internal").length??0;
  rows.push({key:"staff",name:tr("Messages to staff","Messages au personnel"),outside:false,waiting:staff?.length??null,more:m.more,oldest:m.undeliveredSince??old,last:null,lost,open:FAILURES,
   state:m.undeliveredSince?"stopped":lost||past(old,m.lateAfterMinutes,now)?"late":"working",note:dead?undefined:tr("The messages given up could not be counted.","Les messages abandonnés n’ont pas pu être comptés.")});
  const on=got(m.sms),by=got(m.provider);
  if(on){
   const wait=of(true),oldSms=first(wait?.map(j=>j.created_at)??[]),lostSms=dead?.filter(j=>j.channel==="sms").length??0,unset=by?.provider==="unconfigured";
   rows.push({key:"sms",name:tr("SMS to patients and staff","SMS aux patients et au personnel"),outside:true,...(on.sms&&!unset
    ?{waiting:wait?.length??null,more:m.more,oldest:oldSms,last:null,lost:lostSms,open:FAILURES,state:lostSms||past(oldSms,m.lateAfterMinutes,now)?"late" as const:"ready" as const}
    :{...none,state:"off" as const,note:unset&&on.sms?tr("SMS are switched on, but no SMS company is connected: none is sent.","Les SMS sont activés, mais aucun opérateur n’est raccordé : aucun ne part.")
     :tr("The hospital sends no SMS. Messages stay in the application.","L’hôpital n’envoie pas de SMS. Les messages restent dans l’application.")})});
  }
 }
 if(f){
  const used=f.filter(s=>s.status==="VERIFIED"),stale=used.filter(s=>s.stale).length,lost=used.reduce((n,s)=>n+(s.quarantined??0),0);
  rows.push({...none,key:"figures",name:tr("Activity to the statistics","Activité vers les statistiques"),outside:false,state:!used.length?"off":stale||lost?"late":"working",last:latest(used.map(s=>s.watermark)),lost,
   note:!used.length?tr("No source of figures is approved: the reports stay empty.","Aucune source de chiffres n’est approuvée : les rapports restent vides.")
    :stale?tr(`${used.length-stale} of ${used.length} sources are up to date.`,`${used.length-stale} sources sur ${used.length} sont à jour.`):undefined});
 }
 const toExchange=tr("Health programmes to the national exchange (OHN)","Programmes de santé vers l’échange national (OHN)");
 const noExchange=tr("No report leaves for the national exchange, and no Health ID arrives from it.","Aucun rapport ne part vers l’échange national et aucun numéro de santé n’en arrive.");
 if(r.exchange==="off")rows.push({...none,key:"ohn",name:toExchange,outside:true,state:"off",note:noExchange});
 if(x){
  const count=(...s:string[])=>x.counts.filter(k=>s.includes(k.state)).reduce((n,k)=>n+Number(k.n),0),lost=got(x.errors)?.total??0,minutes=c?.lateAfterMinutes??m?.lateAfterMinutes??15,paused=!!x.pausedUntil&&Date.parse(x.pausedUntil)>now;
  rows.push(x.connection!=="CONFIGURED"?{...none,key:"ohn",name:toExchange,outside:true,state:"off",note:noExchange,open:EXCHANGE+"connection"}
   :{key:"ohn",name:toExchange,outside:true,waiting:count(...EXCHANGE_WAITS),oldest:x.oldest,last:x.last,lost,open:EXCHANGE+(lost?"exceptions":"outbox"),state:paused?"stopped":lost||past(x.oldest,minutes,now)?"late":x.last?"working":"ready",
    note:paused?tr("Paused after repeated failures. It tries again by itself.","En pause après des échecs répétés. Un nouvel essai se fait tout seul."):undefined});
 }
 const cover=tr("Insurers and public health cover","Assureurs et couverture santé publique");
 if(r.insurers==="off")rows.push({...none,key:"cover",name:cover,outside:true,state:"off"});
 if(i){
  const name=(k:{kind:string})=>COVER[k.kind]?tr(...COVER[k.kind]):"",on=i.kinds.filter(k=>k.on&&Number(k.active)>0),half=i.kinds.filter(k=>k.on&&!Number(k.active));
  rows.push({...none,key:"cover",name:cover,outside:true,state:on.length?"ready":"off",note:[on.length?tr("Connected: ","Raccordés : ")+on.map(name).join(", ")+".":tr("The staff check the cover with the insurer by hand.","Le personnel vérifie la prise en charge auprès de l’assureur à la main."),
   half.length?tr("Switched on without an approved connection: ","Activés sans liaison approuvée : ")+half.map(name).join(", ")+".":""].filter(Boolean).join(" ")});
 }
 const archive=tr("Images: archive and scanners","Images : archive et appareils");
 if(r.images==="off")rows.push({...none,key:"images",name:archive,outside:true,state:"off"});
 if(im){
  const set=im.items.find(v=>v.status==="ACTIVE")?.content,view=!!set?.viewerUrl,list=!!set?.worklistUrl;
  rows.push({...none,key:"images",name:archive,outside:true,state:view||list?"ready":"off",open:"/workforce/radiology/settings",
   note:view&&list?undefined:view?tr("The examinations are not sent to the scanners.","Les examens ne sont pas envoyés aux appareils.")
    :list?tr("The images cannot be opened from the patient’s file.","Les images ne s’ouvrent pas depuis le dossier du patient."):tr("The images cannot be opened from here, and the examinations are not sent to the scanners.","Les images ne s’ouvrent pas d’ici et les examens ne sont pas envoyés aux appareils.")});
 }
 return rows.sort((a,b)=>ORDER.indexOf(a.state)-ORDER.indexOf(b.state)||b.lost-a.lost||(b.waiting??0)-(a.waiting??0));
}
/** The messages another service did not receive, newest first, with the reason in words. can: a person may send it again; otherwise it is tried by itself. */
export function lostRows(r:Reads,locale:Locale):LostRow[]{
 const tr=words(locale),c=got(r.clinical),p=got(r.pharmacy),m=got(r.messages);
 return [...(c?.undelivered.map(u=>({key:"c"+u.eventId,kind:"clinical" as const,id:u.eventId,what:eventName(u.eventType,u.aggregateType,locale),when:u.givenUpAt,why:handOffReason(u.reason,locale),can:true}))??[]),
  ...(p?.items.map(i=>({key:"p"+i.deliveryId,kind:"pharmacy" as const,id:i.deliveryId,what:tr("Prescription ","Ordonnance ")+(i.orderRef?i.orderRef.slice(0,8).toUpperCase():"—"),when:i.occurredAt,why:handOffReason(i.reason,locale),can:i.canSendAgain}))??[]),
  ...((m&&givenUp(m))??[]).map(j=>({key:"m"+j.item_id,kind:"message" as const,id:j.item_id,what:j.channel==="sms"?"SMS":j.channel==="email"?tr("E-mail","Courriel"):tr("Message to staff","Message au personnel"),when:j.dead_lettered_at??j.created_at,
   why:tr(`Not delivered after ${j.delivery_attempts} tries.`,`Non remis après ${j.delivery_attempts} essais.`),can:true}))]
  .sort((a,b)=>Date.parse(b.when)-Date.parse(a.when));
}

type Answer={status:number;data:unknown;error:string};
/** One call to a service through the web server. status 0: no answer. */
async function ask(url:string,body?:object,key?:string):Promise<Answer>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {status:0,data:null,error:"offline"};
 try{
  const r=await fetch(url,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",...(body?{"Content-Type":"application/json","Idempotency-Key":key??"",...csrfHeader()}:{})},body:body&&JSON.stringify(body)});
  const data=await r.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;
  return {status:r.ok&&data===null&&r.status!==204?503:r.status,data,error:String(data?.code??data?.error??"request_failed")};
 }catch{return {status:0,data:null,error:"unavailable"};}
}
/** One read, or why it has no answer. */
async function read<T>(url:string):Promise<Part<T>>{
 const r=await ask(url);
 if(r.status===200)return r.data as T;
 if(r.error==="offline")return "offline";
 if(/_not_configured$|^module_not_authorized$|^cell_not_integrated$/.test(r.error))return "off";
 return r.status===401?"login":r.status===403?"hidden":"failed";
}
const M37="/api/operations/proxy/connectors/M37/",OHN="/api/programmes/proxy/";
/** The messages to staff and the SMS: whether they go out, what waits and what was given up. */
async function readMessages():Promise<Part<Messages>>{
 const state=await read<{undeliveredSince:string|null;lateAfterMinutes:number}>(M37+"delivery-state");
 if(typeof state==="string")return state;
 const jobs=(s:string)=>read<Job[]>(M37+"queue?limit=100&state="+s);
 const [dead,told,sms,provider,...waits]=await Promise.all([jobs("DEAD_LETTERED"),read<{item_id:string}[]>(M37+"told-another-way"),read<{sms:boolean}>(M37+"settings"),read<{provider:string}>(M37+"allocation"),jobs("QUEUED"),jobs("FAILED"),jobs("RETRYING")]);
 const lists=waits.map(w=>got(w)),whole=lists.every(l=>l!==null);
 return {...state,queue:whole?lists.flatMap(l=>l!):"failed",more:lists.some(l=>l?.length===100),dead,told,sms,provider};
}
const EXCHANGE_WAITS=["committed_local","queued","transmitting","retry_scheduled","unknown"],EXCHANGE_DONE=["received","applied","reconciled"];
/** The exchange with OHN. Its list is newest first, so the oldest waiting message of a state is its last page of one. */
async function readExchange():Promise<Part<Exchange>>{
 type Page={connection:string;counts:{state:string;n:number}[];pausedUntil:string|null;items:{createdAt:string|null;receivedAt:string|null;holdReason:string|null}[]};
 const box=await read<Page>(OHN+"outbox?page=0&size=1");
 if(typeof box==="string")return box;
 const one=async(state:string,page:number)=>got(await read<Page>(OHN+`outbox?state=${state}&page=${Math.min(page,10000)}&size=1`))?.items[0];
 const has=(s:string[])=>box.counts.filter(k=>s.includes(k.state)&&Number(k.n)>0);
 const [errors,wait,done]=await Promise.all([read<{total:number}>(OHN+"exceptions?status=OPEN&page=0&size=1"),Promise.all(has(EXCHANGE_WAITS).map(k=>one(k.state,Number(k.n)-1))),Promise.all(has(EXCHANGE_DONE).map(k=>one(k.state,0)))]);
 // A message held by a rule (the data set is off, no consent) waits on purpose and makes nothing late.
 return {connection:box.connection,counts:box.counts,pausedUntil:box.pausedUntil,errors,oldest:first(wait.map(w=>w&&!w.holdReason?w.createdAt:null)),last:latest(done.map(d=>d?.receivedAt??null))};
}
/** Everything the page shows, asked together. A part that fails never hides the others. */
async function readAll():Promise<Reads>{
 const [clinical,pharmacy,messages,exchange,insurers,images,figures]=await Promise.all([read<Clinical>("/api/hospital-settings/proxy/hand-offs"),read<Pharmacy>("/api/pharmacy/proxy/order-deliveries"),readMessages(),readExchange(),
  read<Insurers>(OHN+"uhc/adapters"),read<Images>("/api/imaging/proxy/config/pacs-connections"),read<Figures>("/api/analytics/proxy/freshness")]);
 return {clinical,pharmacy,messages,exchange,insurers,images,figures};
}

const PARTS:Record<keyof Reads,[string,string]>={clinical:["links of the patient file","liaisons du dossier patient"],pharmacy:["pharmacy","pharmacie"],messages:["messages and SMS","messages et SMS"],exchange:["national exchange","échange national"],
 insurers:["insurers","assureurs"],images:["images","images"],figures:["statistics","statistiques"]};
const STATE:Record<State,{en:string;fr:string;tone:Tone;icon:Icon}>={stopped:{en:"Stopped",fr:"Arrêtée",tone:"bad",icon:CircleX},late:{en:"Late",fr:"En retard",tone:"warn",icon:Clock},off:{en:"Not set up",fr:"Non configurée",tone:"off",icon:Link2Off},
 ready:{en:"Set up",fr:"Configurée",tone:"info",icon:PlugZap},working:{en:"Working",fr:"En marche",tone:"ok",icon:CircleCheck}};
type Filter="all"|State;

/** The section itself: chips, the links inside and outside the hospital, and the messages nobody received. */
export function Links({locale}:PanelProps){
 const tr=words(locale),mayWork=useMayWork();
 useFacilityProfile(); // the times are written in the hospital's format and zone
 const [reads,setReads]=useState<Reads|null>(null),[busy,setBusy]=useState(false),[filter,setFilter]=useState<Filter>("all"),[asking,setAsking]=useState<{how:"send"|"told";row:LostRow}|null>(null),[word,setWord]=useState<{ok:boolean;text:string}|null>(null);
 const ids=useRef(intentIds()).current,turn=useRef(0);
 // Only the newest reading is shown: a slow older answer never replaces it.
 const load=useCallback(async()=>{const mine=++turn.current;const r=await readAll();if(turn.current===mine)setReads(r);},[]);
 useEffect(()=>{void load();return()=>{turn.current++;};},[load]);
 useAutoRefresh(load,true,60_000);
 /** One command per intent: pressing again after a lost answer is the same command. Answers with the refusal in words. */
 const act=async(how:"send"|"told",row:LostRow,reason:string):Promise<string|void>=>{
  if(row.kind==="message"&&reason.length>200)return tr("Write at most 200 characters.","Écrivez au plus 200 caractères.");
  const intent=[how,row.key,reason].join(" "),key=ids.id(intent);
  const [url,body]=row.kind==="clinical"?["/api/hospital-settings/proxy/hand-offs",{eventId:row.id,commandId:key,...(how==="told"?{reason}:{})}]
   :row.kind==="pharmacy"?["/api/pharmacy/proxy/order-deliveries/"+row.id.toLowerCase()+"/send-again",{}]
   :how==="told"?[M37+row.id+"/told-another-way",{how:reason,commandId:key}]:[M37+row.id+"/redrive",{reason}];
  setBusy(true);setWord(null);
  const r=await ask(url as string,body as object,key);
  ids.settle(intent,r.status);setBusy(false);
  if(r.status<200||r.status>299){void load();return serverMessage(r.error,locale);}
  setWord({ok:true,text:how==="told"?tr("Noted. The line leaves this list.","Noté. La ligne quitte cette liste."):tr("Sent again. The line leaves this list when it has been received.","Renvoyé. La ligne quitte cette liste quand il a été reçu.")});
  void load();
 };
 /** A message to staff asks for the reason, because the service keeps it; the other two are sent at once. */
 const again=(row:LostRow)=>{if(row.kind==="message"){setAsking({how:"send",row});return;}void act("send",row,"").then(no=>{if(no)setWord({ok:false,text:no});});};
 const head=<Head about="links" locale={locale} title={tr("Links between services","Liens entre services")} note={tr("Work handed from one part to another: what waits and when it last arrived.","Ce qui passe d’une partie à l’autre : ce qui attend et la dernière arrivée.")}></Head>;
 if(!reads)return <>{head}<StateMessage kind="loading" message={tr("Reading the links…","Lecture des liens…")}/></>;
 const parts=Object.keys(PARTS) as (keyof Reads)[],where=(...w:Missing[])=>parts.filter(k=>w.includes(reads[k] as Missing)),names=(l:(keyof Reads)[])=>l.map(k=>tr(...PARTS[k])).join(", ");
 const all=linkRows(reads,locale,Date.now()),lost=lostRows(reads,locale),failed=parts.filter(k=>["failed","offline","login"].includes(reads[k] as string)||reads[k]==="off"&&["clinical","messages","figures"].includes(k)),hidden=where("hidden");
 if(!all.length){
  const retry={onRetry:()=>void load(),lang:locale};
  return <>{head}{where("offline").length?<StateMessage kind="unavailable" message={tr("This device is offline. The links cannot be read.","Cet appareil est hors ligne. Les liens ne peuvent pas être lus.")} {...retry}/>
   :where("login").length?<StateMessage kind="login" message={tr("Sign in again to see the links.","Reconnectez-vous pour voir les liens.")}/>
   :failed.length?<StateMessage kind="error" message={tr("The links could not be read. This does not mean that all is well.","Les liens n’ont pas pu être lus. Cela ne signifie pas que tout va bien.")} {...retry}/>
   :hidden.length?<StateMessage kind="denied" message={tr("Your job may not see the links between services.","Votre fonction ne permet pas de voir les liens entre services.")}/>
   :<StateMessage kind="empty" message={tr("No service reports a link.","Aucun service ne signale de lien.")}/>}</>;
 }
 const at=(v:string|null)=>v&&!Number.isNaN(Date.parse(v))?showTime(v):null,shown=all.filter(r=>filter==="all"||r.state===filter);
 const line=(r:Row)=>{const s=STATE[r.state],oldest=at(r.oldest),last=at(r.last);return <li key={r.key} className={styles.row+" "+own.link}>
  <div className={styles.what}><h4>{r.name}</h4>{r.note&&<p>{r.note}</p>}{r.open&&(r.lost>0||r.state==="off"||r.state==="stopped")&&<Link href={r.open}>{tr("Open","Ouvrir")}<span className="visually-hidden"> {r.name}</span> <ArrowRight aria-hidden="true" size={16}/></Link>}</div>
  <div><Pill tone={s.tone} icon={s.icon}>{tr(s.en,s.fr)}</Pill>{r.lost>0&&<Pill tone="bad">{r.lost} {tr("not received",r.lost>1?"non reçus":"non reçu")}</Pill>}</div>
  <div>{r.waiting===null?<small>{r.state==="off"||r.key.startsWith("t:")?"":tr("Waiting: not counted","En attente : non compté")}</small>:<span>{r.waiting===0?tr("Nothing waits","Rien n’attend"):(r.more?tr("At least ","Au moins "):"")+r.waiting+tr(" waiting"," en attente")}</span>}{oldest&&<small>{tr("Oldest: ","Le plus ancien : ")}{oldest}</small>}</div>
  <div>{last?<><small>{r.key.startsWith("t:")?tr("Last run","Dernier passage"):tr("Last arrival","Dernière arrivée")}</small><span>{last}</span></>:<small>{r.state==="off"?"":tr("Last arrival not reported","Dernière arrivée non indiquée")}</small>}</div></li>;};
 const group=(title:string,rows:Row[])=>rows.length>0&&<section aria-label={title}><h3 className={styles.gh}>{title}<small>{rows.length}</small></h3><ul className={styles.rows}>{rows.map(line)}</ul></section>;
 const c=got(reads.clinical),hiddenLost=c?c.undeliveredTotal-c.undelivered.length:0,unknownLost=[reads.clinical,reads.pharmacy].some(x=>got(x)===null&&x!=="off")||!got(reads.messages)||!givenUp(got(reads.messages)!);
 return <>{head}
  {failed.length>0&&<StateMessage kind="unavailable" lang={locale} onRetry={()=>void load()} message={tr("Could not be read: ","Lecture impossible : ")+names(failed)+". "+tr("This does not mean that all is well.","Cela ne signifie pas que tout va bien.")}/>}
  {hidden.length>0&&<p className={styles.n}>{tr("Your job may not see: ","Votre fonction ne permet pas de voir : ")+names(hidden)+"."}</p>}
  <Chips<Filter> label={tr("Show","Afficher")} value={filter} onChange={setFilter} choices={[{id:"all",name:tr("All","Tous"),count:all.length},...ORDER.map(s=>({id:s,name:tr(STATE[s].en,STATE[s].fr),count:all.filter(r=>r.state===s).length}))]}/>
  {shown.length?<>{group(tr("Inside the hospital","Dans l’hôpital"),shown.filter(r=>!r.outside))}{group(tr("With the outside","Avec l’extérieur"),shown.filter(r=>r.outside))}</>:<StateMessage kind="empty" message={tr("No link is in this state.","Aucun lien n’est dans cet état.")}/>}
  <p className={styles.n}>{tr("“Set up” means connected, without a record of arrivals here. Services given sent to billing, claims sent to insurers and choices made on the patient portal are not reported to this page yet.",
   "« Configurée » signifie raccordée, sans trace des arrivées ici. Les actes envoyés à la facturation, les dossiers envoyés aux assureurs et les choix faits sur le portail patient ne sont pas encore signalés à cette page.")}</p>
  <section aria-label={tr("Not received","Non reçus")}><h3 className={styles.gh}>{tr("Not received","Non reçus")}<small>{lost.length+hiddenLost}</small></h3>
   {word&&<p role={word.ok?"status":"alert"} className={word.ok?own.told:own.refused}>{word.text}</p>}
   {lost.length?<ul className={styles.rows}>{lost.map(l=><li key={l.key} className={styles.row+" "+own.lost}><div className={styles.what}><h4>{l.what}</h4><p>{l.why}</p><span className={own.when}>{at(l.when)}</span></div>
     <div className={own.acts}>{l.kind==="message"&&!mayWork("delivery.again")?<span className={own.when}>{tr("Another job sends it again","Une autre fonction le renvoie")}</span>:l.can?<><button type="button" className="button-secondary" disabled={busy} onClick={()=>again(l)}><Send aria-hidden="true"/>{tr("Send again","Renvoyer")}<span className="visually-hidden"> {l.what}</span></button>
      {l.kind!=="pharmacy"&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>setAsking({how:"told",row:l})}><Phone aria-hidden="true"/>{tr("Told another way","Transmis autrement")}<span className="visually-hidden"> {l.what}</span></button>}</>
      :<span className={own.when}>{tr("Tried again by itself","Nouvel essai automatique")}</span>}</div></li>)}</ul>
    :<p className={styles.n}>{unknownLost?tr("None in what could be read.","Aucun dans ce qui a pu être lu."):tr("None.","Aucun.")}</p>}
   {got(got(reads.messages)?.dead)?.length===100&&<p className={styles.n}>{tr("There may be more messages than these.","Il peut y avoir plus de messages que ceux-ci.")} <Link href={FAILURES}>{tr("See all messages not delivered","Voir tous les messages non remis")}</Link></p>}
   {hiddenLost>0&&<p className={styles.n}>{tr(`${hiddenLost} older ones are not shown.`,`${hiddenLost} plus anciens ne sont pas affichés.`)}</p>}</section>
  <WhyDialog open={asking!==null} locale={locale} icon={(asking?.how==="told"?Phone:Send) as never} min={asking?.how==="told"?3:8} title={asking?.how==="told"?tr("Told another way","Transmis autrement"):tr("Send again","Renvoyer")}
   confirm={asking?.how==="told"?tr("Save","Enregistrer"):tr("Send again","Renvoyer")} onClose={()=>setAsking(null)} send={async why=>asking?act(asking.how,asking.row,why):undefined}>
   <p>{asking?.row.what}. {asking?.how==="told"?tr("Write who was told, and how. No patient name.","Écrivez qui a été prévenu, et comment. Sans nom de patient."):tr("Write why it is sent again. No patient name.","Écrivez pourquoi il est renvoyé. Sans nom de patient.")}</p></WhyDialog>
 </>;
}
