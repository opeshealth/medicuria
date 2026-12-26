"use client";
/**
 * Drawing 8 (8-imaging.html) form markup for the imaging report screens kept in ImagingWorkbench.tsx (Report, Echography
 * measurements and report, Verify, Change a verified report): `.cx-form` grid, `<label>` fields with " *", `.full` wide
 * fields, `.note` lines, `.err` messages and a `.row` of `.b p` / `.b s` buttons. Same props as the old kit pieces, so
 * every function of the workbench stays; only the drawn layout and classes change.
 */
import {useId,useMemo,useRef,useState,type ReactElement,type ReactNode} from "react";
import {imaging} from "../../lib/imaging/client";
import {imagingMessage} from "../../lib/imaging/messages";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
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

/** The drawing's echography measurement groups (ECHO in 8-imaging.html): label and unit only, never its sample values. */
const ECHO:Record<string,[string,string,string,string][]>={
 Obstetric:[["Number of fetuses","Nombre de fœtus",""],["Presentation","Présentation",""],["Fetal heart rate","Fréquence cardiaque fœtale","bpm"],["Biparietal diameter","Diamètre bipariétal","mm"],["Head circumference","Périmètre crânien","mm"],["Abdominal circumference","Périmètre abdominal","mm"],["Femur length","Longueur fémorale","mm"],["Estimated gestational age","Âge gestationnel estimé","weeks"],["Estimated fetal weight","Poids fœtal estimé","g"],["Placenta position","Position du placenta",""],["Amniotic fluid index","Index de liquide amniotique","cm"]].map(([a,b,c])=>[a,b,c,c==="weeks"?"semaines":c]),
 Abdominal:[["Liver span","Flèche hépatique","mm"],["Gallbladder wall","Paroi vésiculaire","mm"],["Common bile duct","Voie biliaire principale","mm"],["Right kidney length","Longueur du rein droit","mm"],["Left kidney length","Longueur du rein gauche","mm"],["Spleen length","Longueur de la rate","mm"],["Aorta diameter","Diamètre de l’aorte","mm"],["Free fluid","Épanchement libre",""]].map(([a,b,c])=>[a,b,c,c]),
 "Cardiac echo":[["LV end-diastolic diameter","Diamètre télédiastolique du VG","mm"],["LV end-systolic diameter","Diamètre télésystolique du VG","mm"],["Ejection fraction","Fraction d’éjection","%"],["Septal thickness","Épaisseur septale","mm"],["Left atrium","Oreillette gauche","mm"],["TAPSE","TAPSE","mm"],["Aortic valve","Valve aortique",""],["Mitral valve","Valve mitrale",""],["Pericardium","Péricarde",""]].map(([a,b,c])=>[a,b,c,c]),
 "Small parts":[["Right lobe / side","Lobe / côté droit","mm"],["Left lobe / side","Lobe / côté gauche","mm"],["Isthmus","Isthme","mm"],["Nodules counted","Nodules comptés",""],["Largest nodule","Plus gros nodule","mm"],["Vascularity","Vascularisation",""]].map(([a,b,c])=>[a,b,c,c]),
 Doppler:[["Side examined","Côté examiné",""],["Common femoral vein","Veine fémorale commune",""],["Femoral vein","Veine fémorale",""],["Popliteal vein","Veine poplitée",""],["Calf veins","Veines du mollet",""],["Flow with augmentation","Flux à la manœuvre",""],["Reflux time","Temps de reflux","s"]].map(([a,b,c])=>[a,b,c,c]),
};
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
/** Measurement code the service stores for a drawn row (from its English label). */
export const measurementCode=(en:string)=>("m_"+en.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")).slice(0,64);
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
/** Rows of one imaging document, read only from the request record the M12 service returned. Empty values are left out; nothing is invented. */
export function studyDocLines(k:string,d:Rec,fr:boolean):PrintLine[]{
 const w=(en:string,f:string)=>fr?f:en;
 const acq=(d.acquisition??null) as Rec|null,book=((d.bookings??[]) as Rec[]).filter(b=>str(b.status)!=="RELEASED").slice(-1)[0]??null;
 const alerts=(d.criticalAlerts??[]) as Rec[];
 const base:[string,unknown][]=[[w("Accession number","N° d’accession"),d.accessionNumber],[w("Patient","Patient"),d.patientId],[w("Examination","Examen"),d.procedureDisplay],[w("Modality","Modalité"),d.modalityCode]];
 const rows:Record<string,[string,unknown][]>={
  request:[...base,[w("Priority","Priorité"),d.priority],[w("Clinical indication","Indication clinique"),d.indication],[w("Contrast required","Produit de contraste requis"),d.contrastRequired],[w("Requested by","Demandé par"),d.requesterId],[w("Requested at","Demandé le"),at(d.createdAt)]],
  slip:book?[...base,[w("Appointment starts","Début du rendez-vous"),at(book.startsAt)],[w("Appointment ends","Fin du rendez-vous"),at(book.endsAt)],[w("Room / resource","Salle / ressource"),book.resourceRef],[w("Preparation","Préparation"),d.preparationCode]]:[],
  label:[[w("Accession number","N° d’accession"),d.accessionNumber],[w("Patient","Patient"),d.patientId],[w("Examination","Examen"),d.procedureDisplay],[w("Priority","Priorité"),d.priority]],
  consent:[...base,[w("Screening state","État du dépistage"),d.screeningState],[w("Contrast required","Produit de contraste requis"),d.contrastRequired],
   ...Object.entries(answers(d.screeningAnswers)).map(([q,a]):[string,unknown]=>[q,a]),[w("Patient or guardian signature","Signature du patient ou du tuteur"),"________________"]],
  critrec:alerts.length?[...base,...alerts.flatMap((a,i)=>[[w("Alert","Alerte")+" "+(i+1),a.state??a.status],[w("Raised at","Signalée le"),at(a.raisedAt)],[w("Acknowledged at","Accusée le"),at(a.acknowledgedAt)]] as [string,unknown][])]:[],
  handover:d.releasedAt?[...base,[w("Released to","Remis à"),d.releasedToCode],[w("Collector","Personne qui récupère"),d.releaseCollectorName],[w("Identity checked","Identité vérifiée"),d.releaseIdentityChecked],[w("Released at","Remis le"),at(d.releasedAt)],[w("Received by (signature)","Reçu par (signature)"),"________________"]]:[],
  cd:acq?[...base,[w("Study instance UID","UID de l’étude"),acq.studyInstanceUid],[w("Series / images","Séries / images"),str(acq.numberOfSeries)+" / "+str(acq.numberOfInstances)],[w("Performed at","Réalisé le"),at(acq.performedAt)],[w("Received by (signature)","Reçu par (signature)"),"________________"]]:[],
  doserec:acq?[...base,[w("Performed at","Réalisé le"),at(acq.performedAt)],["CTDIvol (mGy)",acq.ctdiVolMgy],["DLP (mGy·cm)",acq.dlpMgyCm],["DAP (Gy·cm²)",acq.dapGyCm2],[w("Fluoroscopy (s)","Scopie (s)"),acq.fluoroSeconds],[w("Contrast agent","Produit de contraste"),acq.contrastAgent],[w("Contrast volume (mL)","Volume de contraste (mL)"),acq.contrastVolumeMl]]:[],
  paynote:[...base,[w("Priority","Priorité"),d.priority],[w("Requested at","Demandé le"),at(d.createdAt)],[w("Amount","Montant"),w("set by the cashier from the price list","fixé par la caisse selon la liste des prix")]],
 };
 return (rows[k]??[]).map(([a,b]):[string,string]=>[a,str(b)]).filter(([,b])=>b!=="").map(([a,b],i)=>({key:k+i,cells:[a,b]}));
}
export function StudyRecordParts({lang,state,imaged,verified,printHref,pacsHref,detail}:{lang:Lang;state:string;imaged:boolean;verified:boolean;printHref:string;pacsHref:string;detail?:Rec}){
 const fr=lang==="fr",at=STEPS.findIndex(s=>s[2].includes(state));
 return <>
  <ol className="steps" aria-label={fr?"Étapes de la demande":"Order steps"}>{STEPS.map(([en,f],i)=><li key={en} className={i<at?"done":i===at?"now":undefined}>{i<at?"✓":i+1+"."} {fr?f:en}</li>)}</ol>
  <section className="card"><header><h2>{fr?"Images":"Images"}</h2></header>
   {!imaged?<p>{fr?"Pas encore d’images. Elles sont jointes à l’enregistrement de l’examen.":"No images yet. They are attached when the scan is recorded."}</p>:<div className="viewer">
    <div className="vtools" role="group" aria-label={fr?"Outils de visualisation":"Viewer tools"}>{TOOLS.map(([en,f])=><button key={en} type="button" disabled aria-disabled="true"><span>{fr?f:en}</span></button>)}</div></div>}
   <p className="note">{fr?"Non connecté : outils de visualisation (visionneuse PACS de l’hôpital uniquement)":"Not connected: viewer tools (hospital PACS viewer only)"}</p>
   {typeof detail?.requestId==="string"&&<><h3>{fr?"Images conservées":"Stored images"}</h3><StoredDocuments owner="imaging-study" subject={detail.requestId} lang={lang} readOnly/></>}
   <div className="row">{imaged&&<a className="b s" href={pacsHref}>{fr?"Ouvrir dans la visionneuse PACS de l’hôpital":"Open in hospital PACS viewer"}</a>}</div></section>
  <section className="card"><header><h2>{fr?"Documents":"Documents"}</h2></header><div className="row col">
   {DOCS.map(([k,en,f])=>k==="report"&&verified?<a key={k} className="b s" href={printHref} target="_blank" rel="noopener">{fr?f:en}</a>
    :k==="report"?<button key={k} type="button" className="b s" disabled aria-disabled="true" title={fr?"Disponible après vérification":"Available once verified"}>{fr?f:en}</button>
    :<ImagingPrintDoc key={k} lang={lang} buttonClass="b s" label={fr?f:en} title={fr?f:en} head={[fr?"Élément":"Item",fr?"Valeur":"Value"]} lines={detail?studyDocLines(k,detail,fr):[]}/>)}</div>
   <p className="note">{fr?"Un document reste grisé tant que l’étape qui le remplit n’est pas enregistrée.":"A document stays greyed out until the step that fills it is recorded."}</p></section>
 </>;
}
