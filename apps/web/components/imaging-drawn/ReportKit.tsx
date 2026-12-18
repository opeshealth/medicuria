"use client";
/**
 * Drawing 8 (8-imaging.html) form markup for the imaging report screens kept in ImagingWorkbench.tsx (Report, Echography
 * measurements and report, Verify, Change a verified report): `.cx-form` grid, `<label>` fields with " *", `.full` wide
 * fields, `.note` lines, `.err` messages and a `.row` of `.b p` / `.b s` buttons. Same props as the old kit pieces, so
 * every function of the workbench stays; only the drawn layout and classes change.
 */
import {useId,type ReactElement,type ReactNode} from "react";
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
/** Drawn "Echography measurements" block: the fields as drawn, empty, and not saved — the report service stores text only. */
export function EchoMeasurements({group,lang}:{group:string;lang:Lang}){
 const rows=ECHO[group];if(!rows)return null;
 const fr=lang==="fr";
 return <>
  <p className="full note"><b>{(fr?"Mesures (":"Measurements (")+group+")"}</b> · {fr?"Non connecté : le service des comptes rendus n’enregistre pas encore les mesures une par une ; écrivez-les dans les constatations.":"Not connected: the report service does not store measurements one by one yet; write them in the findings."}</p>
  {rows.map(([en,f,uen,ufr])=><label key={en}>{(fr?f:en)+((fr?ufr:uen)?" ("+(fr?ufr:uen)+")":"")}<input type="text" disabled readOnly aria-disabled="true" value=""/></label>)}
 </>;
}

/** Drawing 8 item 8-F11 "Attach images": the drawn control, disabled. There is no image-upload service (the PACS link only); nothing is faked. */
export function AttachImages({lang}:{lang:Lang}){
 const fr=lang==="fr",id=useId();
 return <label className="full" data-not-connected="image-upload">{fr?"Fichiers d’images de l’appareil":"Image files from the machine"}
  <input type="file" accept="image/*,application/dicom" multiple disabled aria-disabled="true" aria-describedby={id}/>
  <small id={id}>{fr?"Non connecté : téléversement d’images":"Not connected: image upload"}</small></label>;
}

/** Drawing 8 order page (DETAIL.Order in 8-imaging.html): the step strip, the Images card with its viewer tools and the
 * Documents card. Viewer tools have no service (the hospital PACS viewer is the only link), so they show disabled with a
 * Not connected notice; only the verified radiology report has a printable form (P05). Nothing is sampled. */
const STEPS:[string,string,string[]][]=[["Ordered","Demandé",["REQUESTED","RETURNED"]],["Vetted","Validé",["VETTED","PROTOCOLLED"]],["Scheduled","Programmé",["SCHEDULED","BOOKED"]],["Arrived","Arrivé",["ARRIVED","CHECKED_IN"]],["Screened","Dépisté",["SCREENED","READY"]],["Images","Images",["ACQUIRED"]],["Report","Compte rendu",["REPORTED"]],["Verified","Vérifié",["VERIFIED"]],["Released","Remis",["RELEASED"]]];
const TOOLS:[string,string][]=[["Pan","Déplacer"],["Zoom","Zoom"],["Window","Fenêtre"],["Measure","Mesurer"],["Annotate","Annoter"],["Compare","Comparer"],["Invert","Inverser"],["Cine","Ciné"]];
const DOCS:[string,string,string][]=[["request","Request form","Bon de demande"],["slip","Appointment slip","Fiche de rendez-vous"],["label","Work label (80 mm)","Étiquette de travail (80 mm)"],["consent","Safety screening and consent","Dépistage de sécurité et consentement"],["report","Radiology report","Compte rendu de radiologie"],["critrec","Critical finding record","Fiche de découverte critique"],["handover","Results handover receipt","Reçu de remise des résultats"],["cd","Image copy (CD) release note","Bon de remise de la copie des images (CD)"],["doserec","Radiation dose record","Fiche de dose de rayonnement"],["paynote","Payment notice for cashier","Avis de paiement pour la caisse"]];
export function StudyRecordParts({lang,state,imaged,verified,printHref,pacsHref}:{lang:Lang;state:string;imaged:boolean;verified:boolean;printHref:string;pacsHref:string}){
 const fr=lang==="fr",at=STEPS.findIndex(s=>s[2].includes(state));
 const nc=fr?"Non connecté : aucun service":"Not connected: no service";
 return <>
  <ol className="steps" aria-label={fr?"Étapes de la demande":"Order steps"}>{STEPS.map(([en,f],i)=><li key={en} className={i<at?"done":i===at?"now":undefined}>{i<at?"✓":i+1+"."} {fr?f:en}</li>)}</ol>
  <section className="card"><header><h2>{fr?"Images":"Images"}</h2></header>
   {!imaged?<p>{fr?"Pas encore d’images. Elles sont jointes à l’enregistrement de l’examen.":"No images yet. They are attached when the scan is recorded."}</p>:<div className="viewer">
    <div className="vtools" role="group" aria-label={fr?"Outils de visualisation":"Viewer tools"}>{TOOLS.map(([en,f])=><button key={en} type="button" disabled aria-disabled="true"><span>{fr?f:en}</span></button>)}</div></div>}
   <p className="note">{fr?"Non connecté : outils de visualisation (visionneuse PACS de l’hôpital uniquement)":"Not connected: viewer tools (hospital PACS viewer only)"}</p>
   <div className="row">{imaged&&<a className="b s" href={pacsHref}>{fr?"Ouvrir dans la visionneuse PACS de l’hôpital":"Open in hospital PACS viewer"}</a>}</div></section>
  <section className="card"><header><h2>{fr?"Documents":"Documents"}</h2></header><div className="row col">
   {DOCS.map(([k,en,f])=>k==="report"&&verified?<a key={k} className="b s" href={printHref} target="_blank" rel="noopener">{fr?f:en}</a>
    :<button key={k} type="button" className="b s" disabled aria-disabled="true" title={nc}>{fr?f:en}</button>)}</div>
   <p className="note">{fr?"Non connecté : seul le compte rendu vérifié a un formulaire imprimable ; les autres documents n’ont pas encore de service d’impression.":"Not connected: only the verified report has a printable form; the other documents have no print service yet."}</p></section>
 </>;
}
