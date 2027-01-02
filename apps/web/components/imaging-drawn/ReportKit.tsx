"use client";
/**
 * Drawing 8 (8-imaging.html) form markup for the imaging report screens kept in ImagingWorkbench.tsx (Report, Echography
 * measurements and report, Verify, Change a verified report): `.cx-form` grid, `<label>` fields with " *", `.full` wide
 * fields, `.note` lines, `.err` messages and a `.row` of `.b p` / `.b s` buttons. Same props as the old kit pieces, so
 * every function of the workbench stays; only the drawn layout and classes change.
 */
import Link from "next/link";
import {ExternalLink,Printer} from "lucide-react";
import {useId,useMemo,useRef,useState,type ReactElement,type ReactNode} from "react";
import {imaging} from "../../lib/imaging/client";
import {imagingMessage} from "../../lib/imaging/messages";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {recordNumber} from "../../lib/registry/patient-search";
import {paymentKind} from "../../lib/payment-state";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {MODALITY,modOf} from "./imaging-drawn-text";
import {uuidV4} from "../../lib/uuid";
import {ECHO,measurementCode} from "../../lib/imaging/echo-measurements";
import {imagingTime as showTime} from "../../lib/imaging/department-settings";
import {StoredDocuments} from "../document-store/StoredDocuments";
import {ImagingPrintDoc,type PrintLine} from "./ImagingDrawnPrint";
import type {Lang} from "../drawn-work/DrawnWork";

export function DrawnField({label,required,hint,error,full,children}:{label:string;lang?:Lang;required?:boolean;hint?:string;error?:string|null;full?:boolean;wide?:boolean;children:ReactElement<Record<string,unknown>>}){
 const own=useId();
 const err=error?own+"-err":undefined;
 return <label className={full?"full":undefined}>{label}{required?" *":""}{children}{hint&&<small>{hint}</small>}{error&&<span id={err} className="err" role="alert">{error}</span>}</label>;
}
export function DrawnCheck({id,label,checked,onChange}:{id?:string;label:string;lang?:Lang;checked:boolean;onChange:(v:boolean)=>void}){
 return <label className="chk full"><input id={id} type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/> <span>{label}</span></label>;
}
/** A titled part of the drawn form: a full-width note line as heading, then its fields in the same grid. */
export function DrawnSection({legend,note,children}:{legend:string;columns?:1|2|3;note?:ReactNode;children?:ReactNode}){
 return <><p className="full note"><b>{legend}</b>{note?<> · {note}</>:null}</p>{children}</>;
}
export function DrawnActions({primary,icon,busy,disabled,secondary}:{primary:string;icon?:ReactNode;busy?:boolean;disabled?:boolean;secondary?:ReactNode}){
 return <div className="row full">{secondary}<button type="submit" className="b p" disabled={disabled||busy} aria-busy={busy||undefined}>{icon}{primary}</button></div>;
}

/** Which drawn group an examination belongs to, from its name (the drawing groups ultrasound examinations the same way). */
export function echoGroup(modalityCode:string,procedure:string):string|null{
 if(!/^(US|ULTRASOUND|ECHO)/i.test(modalityCode||"")&&!/ultrason|échograph|echograph|doppler|echo/i.test(procedure))return null;
 const p=procedure.toLowerCase();
 if(/doppler/.test(p))return "Doppler";
 if(/cardi|echocard|heart|cœur/.test(p))return "Cardiac echo";
 if(/obst|pregnan|fetal|grossesse|fœt|foet/.test(p))return "Obstetric";
 if(/thyro|breast|sein|small parts|testic|scrot|neck|cou/.test(p))return "Small parts";
 return "Abdominal";
}
export type StoredMeasurement={measurementCode:string;groupCode:string;valueText:string;unitCode:string|null;recordedAt?:string};
export {measurementCode};
/** Drawn "Echography measurements" block: the fields as drawn, saved one by one on the study (POST requests/{id}/measurements, V630).
 * The block sits inside the report form, so its Save is a plain button, never a nested form. Saved values are read back from the request. */
export function EchoMeasurements({group,lang,requestId,saved,acquired,onSaved}:{group:string;lang:Lang;requestId?:string;saved?:StoredMeasurement[];acquired?:boolean;onSaved?:()=>void}){
 const rows=ECHO[group];
 const fr=lang==="fr";
 const stored=useMemo(()=>new Map((saved??[]).map(m=>[m.measurementCode,m.valueText])),[saved]);
 const [values,setValues]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 const command=useRef<{key:string;id:string}|null>(null);
 if(!rows)return null;
 const canSave=!!requestId&&!!acquired;
 const changed=rows.map(([en,,unit])=>({code:measurementCode(en),value:(values[measurementCode(en)]??"").trim(),unit})).filter(x=>x.value&&x.value!==stored.get(x.code));
 /** Saves only the measurements that were changed. The same values keep their command id until a definite answer. */
 const save=async()=>{
  if(!canSave||busy||!changed.length)return;
  const items=changed.map(x=>({code:x.code,value:x.value.slice(0,120),...(x.unit?{unit:x.unit}:{})}));
  const key=JSON.stringify(items);
  if(command.current?.key!==key)command.current={key,id:uuidV4()};
  setBusy(true);setNotice(null);
  const r=await imaging<Record<string,unknown>>("POST","requests/"+requestId+"/measurements",{commandId:command.current.id,group,items});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500&&r.status!==401))command.current=null;
  if(!r.ok){setNotice({ok:false,text:(fr?"Refusé : ":"Refused: ")+(imagingMessage(r.error,lang)??serverMessage(r.error,lang))});return;}
  setValues({});setNotice({ok:true,text:fr?"Mesures enregistrées.":"Measurements saved."});onSaved?.();
 };
 return <>
  <p className="full note"><b>{(fr?"Mesures (":"Measurements (")+group+")"}</b> · {canSave?(fr?"Chaque mesure est enregistrée sur l’examen ; une correction ajoute une nouvelle valeur.":"Each measurement is saved on the study; a correction adds a new value.")
   :(fr?"Les mesures s’enregistrent une fois les images acquises.":"Measurements can be saved once the images are acquired.")}</p>
  {rows.map(([en,f,uen,ufr])=>{const code=measurementCode(en);return <label key={en}>{(fr?f:en)+((fr?ufr:uen)?" ("+(fr?ufr:uen)+")":"")}
   <input type="text" maxLength={120} disabled={!canSave} aria-disabled={!canSave||undefined} value={values[code]??stored.get(code)??""} onChange={e=>{const v=e.target.value;setValues(p=>({...p,[code]:v}));}}/></label>;})}
  {notice&&<p className={notice.ok?"full note":"full err"} role={notice.ok?"status":"alert"}>{notice.text}</p>}
  {canSave&&<div className="row full"><button type="button" className="b s" disabled={busy||!changed.length} aria-busy={busy||undefined} onClick={()=>void save()}>{fr?"Enregistrer les mesures":"Save measurements"}</button></div>}
 </>;
}

/** On the scan form and on the report form: a hospital without a radiologist keeps its images with the scan.
 * Drawing 8 item 8-F11 "Attach images": image files from the machine, kept as stored files in the document store on the hospital backup
 * server or drive (operations V1140, owner decision 19 Dec 2026). Stored images only: no viewer and no DICOM network; they show as file links. */
export function AttachImages({lang,requestId}:{lang:Lang;requestId?:string|null}){
 const fr=lang==="fr";
 return <div className="full" data-document-store="imaging-study"><StoredDocuments owner="imaging-study" subject={requestId} lang={lang}
  label={fr?"Fichiers d’images de l’appareil":"Image files from the machine"} accept="image/*,application/dicom,.dcm,application/pdf"/></div>;
}

/** Drawing 8 order page (DETAIL.Order in 8-imaging.html): the step strip, the Images card with its viewer tools and the
 * Documents card. Viewer tools have no service (the hospital PACS viewer is the only link), so they show disabled with a
 * Not connected notice; only the verified radiology report has a printable form (P05). Nothing is sampled. */
const STEPS:[string,string,string[]][]=[["Ordered","Demandé",["REQUESTED","RETURNED"]],["Vetted","Validé",["VETTED","PROTOCOLLED"]],["Scheduled","Programmé",["SCHEDULED","BOOKED"]],["Arrived","Arrivé",["ARRIVED","CHECKED_IN"]],["Screened","Dépisté",["SCREENED","READY"]],["Images","Images",["ACQUIRED"]],["Report","Compte rendu",["REPORTED"]],["Verified","Vérifié",["VERIFIED"]],["Released","Remis",["RELEASED"]]];
const TOOLS:[string,string][]=[["Pan","Déplacer"],["Zoom","Zoom"],["Window","Fenêtre"],["Measure","Mesurer"],["Annotate","Annoter"],["Compare","Comparer"],["Invert","Inverser"],["Cine","Ciné"]];
const DOCS:[string,string,string][]=[["request","Request form","Bon de demande"],["slip","Appointment slip","Fiche de rendez-vous"],["label","Work label (80 mm)","Étiquette de travail (80 mm)"],["consent","Safety screening and consent","Dépistage de sécurité et consentement"],["report","Radiology report","Compte rendu de radiologie"],["critrec","Critical finding record","Fiche de découverte critique"],["handover","Results handover receipt","Reçu de remise des résultats"],["cd","Image copy (CD) release note","Bon de remise de la copie des images (CD)"],["doserec","Radiation dose record","Fiche de dose de rayonnement"],["paynote","Payment notice for cashier","Avis de paiement pour la caisse"]];
type Rec=Record<string,unknown>;
const str=(v:unknown)=>v===null||v===undefined||v===""?"":typeof v==="boolean"?(v?"✓":"✗"):String(v);
const at=(v:unknown)=>{const t=str(v);return t?showTime(t,{zone:true}):"";};
const answers=(v:unknown):Rec=>{if(typeof v==="string"){try{const o=JSON.parse(v);return o&&typeof o==="object"?o as Rec:{};}catch{return {};}}return v&&typeof v==="object"?v as Rec:{};};
/** A yes or no in words: a cross alone could be read as "chosen". */
const yes=(v:unknown,fr:boolean):unknown=>typeof v==="boolean"?v?(fr?"Oui":"Yes"):(fr?"Non":"No"):v;
/** Rows of one imaging document, read only from the request record the M12 service returned. Empty values are left out; nothing is invented. */
export function studyDocLines(k:string,d:Rec,fr:boolean):PrintLine[]{
 const w=(en:string,f:string)=>fr?f:en;
 const acq=(d.acquisition??null) as Rec|null,book=((d.bookings??[]) as Rec[]).filter(b=>str(b.status)!=="RELEASED").slice(-1)[0]??null;
 const alerts=(d.criticalAlerts??[]) as Rec[];
 // The paper names the newest handover and the report version given out (V1692); a handover from before stands on the request alone.
 const given=((d.handovers??[]) as Rec[]).at(-1),hand:Rec=given?{code:given.releasedToCode,who:given.collectorName,checked:given.identityChecked,when:given.handedAt,version:given.versionNo}
  :{code:d.releasedToCode,who:d.releaseCollectorName,checked:d.releaseIdentityChecked,when:d.releasedAt};
 const base:[string,unknown][]=[[w("Accession number","N° d’accession"),d.accessionNumber],[w("Patient","Patient"),d.patientId],[w("Examination","Examen"),d.procedureDisplay],[w("Modality","Modalité"),d.modalityCode]];
 const rows:Record<string,[string,unknown][]>={
  request:[...base,[w("Priority","Priorité"),d.priority],[w("Clinical indication","Indication clinique"),d.indication],[w("Contrast required","Produit de contraste requis"),yes(d.contrastRequired,fr)],[w("Requested by","Demandé par"),d.requesterId],[w("Requested at","Demandé le"),at(d.createdAt)]],
  slip:book?[...base,[w("Appointment starts","Début du rendez-vous"),at(book.startsAt)],[w("Appointment ends","Fin du rendez-vous"),at(book.endsAt)],[w("Room / resource","Salle / ressource"),book.resourceRef],[w("Preparation","Préparation"),d.preparationCode]]:[],
  label:[[w("Accession number","N° d’accession"),d.accessionNumber],[w("Patient","Patient"),d.patientId],[w("Examination","Examen"),d.procedureDisplay],[w("Priority","Priorité"),d.priority]],
  consent:[...base,[w("Screening state","État du dépistage"),d.screeningState],[w("Contrast required","Produit de contraste requis"),yes(d.contrastRequired,fr)],
   ...Object.entries(answers(d.screeningAnswers)).map(([q,a]):[string,unknown]=>[q,yes(a,fr)]),[w("Patient or guardian signature","Signature du patient ou du tuteur"),"________________"]],
  critrec:alerts.length?[...base,...alerts.flatMap((a,i)=>[[w("Alert","Alerte")+" "+(i+1),a.state??a.status],[w("Doctor to be told","Médecin à prévenir"),a.recipientName],[w("Raised at","Signalée le"),at(a.raisedAt)],
   // Each call, with who was reached: the record must show that a person was told.
   ...((a.attempts??[]) as Rec[]).map((x,n)=>[w("Call","Appel")+" "+(n+1),[at(x.attemptedAt),x.methodCode,x.outcomeCode,x.attemptedBy?w("by ","par ")+str(x.attemptedBy):"",x.reachedStaffId?w("reached: ","joint : ")+str(x.reachedStaffId):""].map(str).filter(Boolean).join(" · ")]),
   [w("Passed on at","Transmise le"),at(a.escalatedAt)],[w("Acknowledged at","Accusée le"),at(a.acknowledgedAt)],[w("Acknowledged by","Accusée par"),a.acknowledgedBy]] as [string,unknown][])]:[],
  handover:d.releasedAt?[...base,[w("Released to","Remis à"),hand.code],[w("Report version","Version du compte rendu"),hand.version],[w("Collector","Personne qui récupère"),hand.who],[w("Identity checked","Identité vérifiée"),yes(hand.checked,fr)],[w("Released at","Remis le"),at(hand.when)],[w("Received by (signature)","Reçu par (signature)"),"________________"]]:[],
  cd:acq?[...base,[w("Study instance UID","UID de l’étude"),acq.studyInstanceUid],[w("Series / images","Séries / images"),str(acq.numberOfSeries)+" / "+str(acq.numberOfInstances)],[w("Performed at","Réalisé le"),at(acq.performedAt)],[w("Received by (signature)","Reçu par (signature)"),"________________"]]:[],
  doserec:acq?[...base,[w("Performed at","Réalisé le"),at(acq.performedAt)],["CTDIvol (mGy)",acq.ctdiVolMgy],["DLP (mGy·cm)",acq.dlpMgyCm],["DAP (Gy·cm²)",acq.dapGyCm2],[w("Fluoroscopy (s)","Scopie (s)"),acq.fluoroSeconds],[w("Contrast agent","Produit de contraste"),acq.contrastAgent],[w("Contrast volume (mL)","Volume de contraste (mL)"),acq.contrastVolumeMl]]:[],
  paynote:[...base,[w("Priority","Priorité"),d.priority],[w("Requested at","Demandé le"),at(d.createdAt)],[w("Amount","Montant"),w("set by the cashier from the price list","fixé par la caisse selon la liste des prix")]],
 };
 return (rows[k]??[]).map(([a,b]):[string,string]=>[a,str(b)]).filter(([,b])=>b!=="").map(([a,b],i)=>({key:k+i,cells:[a,b]}));
}
/** The record in words, for paper: people by name, codes as words, no internal reference. */
function readable(d:Rec,lang:Lang,patient:string,requester:string,person:(id:string)=>string):Rec{
 const who=(v:unknown)=>v?person(str(v)):"";
 const w=(v:unknown)=>typeof v==="string"&&v?stateLabel(v,lang):v;
 return {...d,patientId:patient,requesterId:requester,modalityCode:MODALITY[lang][modOf(str(d.modalityCode))],priority:w(d.priority),screeningState:w(d.screeningState),releasedToCode:w(d.releasedToCode),
  handovers:((d.handovers??[]) as Rec[]).map(h=>({...h,releasedToCode:w(h.releasedToCode)})),
  screeningAnswers:Object.fromEntries(Object.entries(answers(d.screeningAnswers)).map(([q,a])=>[stateLabel(q,lang),a])),
  bookings:((d.bookings??[]) as Rec[]).map(b=>({...b,resourceRef:/^[0-9a-f]{8}-/i.test(str(b.resourceRef))?"":b.resourceRef})),
  criticalAlerts:((d.criticalAlerts??[]) as Rec[]).map(a=>({...a,state:w(a.state??a.status),acknowledgedBy:who(a.acknowledgedBy),
   attempts:((a.attempts??[]) as Rec[]).map(x=>({...x,methodCode:w(x.methodCode),outcomeCode:w(x.outcomeCode),attemptedBy:who(x.attemptedBy),reachedStaffId:who(x.reachedStaffId)}))}))};
}
/** part: "steps" is the strip alone, "record" the images and the documents of the request's own page, without the viewer tools that no service answers. */
export function StudyRecordParts({lang,state,imaged,verified,printHref,pacsHref,onViewer,detail,part}:{lang:Lang;state:string;imaged:boolean;verified:boolean;printHref:string;/** Left out where the job may not open the viewer. */pacsHref?:string;onViewer?:()=>void;detail?:Rec;part?:"steps"|"record"}){
 const fr=lang==="fr",at=STEPS.findIndex(s=>s[2].includes(state));
 const patient=str(detail?.patientId),people=usePatientIdentities(patient?[patient]:[]),staff=useStaffNames();
 const paper=detail&&readable(detail,lang,[people[patient]?.name,recordNumber(patient)].filter(Boolean).join(" · "),staffName(staff,str(detail.requesterId),lang),id=>staffName(staff,id,lang));
 // As drawn, only the documents this request can fill; a request already paid needs no payment notice.
 const docs=DOCS.flatMap(([k,en,f])=>{const lines=k==="report"||!paper||k==="paynote"&&paymentKind(detail??{})==="paid"?[]:studyDocLines(k,paper,fr);return k==="report"?verified?[{k,name:fr?f:en,lines}]:[]:lines.length?[{k,name:fr?f:en,lines}]:[];});
 const steps=<ol className="steps" aria-label={fr?"Étapes de la demande":"Order steps"}>{STEPS.map(([en,f],i)=><li key={en} className={i<at?"done":i===at?"now":undefined}>{i<at?"✓":i+1+"."} {fr?f:en}</li>)}</ol>;
 if(part==="steps")return steps;
 return <>
  {part!=="record"&&steps}
  <section className="card"><header><h2>{fr?"Images":"Images"}</h2></header>
   {!imaged?<p>{fr?"Pas encore d’images. Elles sont jointes à l’enregistrement de l’examen.":"No images yet. They are attached when the scan is recorded."}</p>:part!=="record"&&<div className="viewer">
    <div className="vtools" role="group" aria-label={fr?"Outils de visualisation":"Viewer tools"}>{TOOLS.map(([en,f])=><button key={en} type="button" disabled aria-disabled="true"><span>{fr?f:en}</span></button>)}</div></div>}
   {part!=="record"&&<p className="note">{fr?"Non connecté : outils de visualisation (visionneuse PACS de l’hôpital uniquement)":"Not connected: viewer tools (hospital PACS viewer only)"}</p>}
   {typeof detail?.requestId==="string"&&<><h3>{fr?"Images conservées":"Stored images"}</h3><StoredDocuments owner="imaging-study" subject={detail.requestId} lang={lang} readOnly/></>}
   {imaged&&pacsHref&&<div className="row"><Link className="button-secondary b" href={pacsHref} onClick={onViewer}><ExternalLink aria-hidden="true"/><span>{fr?"Ouvrir dans la visionneuse de l’hôpital":"Open in the hospital viewer"}</span></Link></div>}</section>
  <section className="card"><header><h2>{fr?"Documents":"Documents"}</h2></header><div className="row col">
   {docs.map(({k,name,lines})=>k==="report"?<a key={k} className="b s" href={printHref} target="_blank" rel="noopener"><Printer aria-hidden="true"/>{name}</a>
    :<ImagingPrintDoc key={k} lang={lang} buttonClass="b s" label={name} title={name} head={[]} lines={lines} facts={k==="label"?"label":"document"}/>)}</div></section>
 </>;
}
