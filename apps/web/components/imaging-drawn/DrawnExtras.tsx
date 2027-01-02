"use client";
/**
 * Drawing 8 (8-imaging.html) items that the first passes left out: page buttons, sections and chart titles, the four
 * workflow rules on Settings and the form fields the service does not store yet. Each keeps its drawn place, words (EN/FR),
 * classes and icon. A button opens the existing page that does the step; where no service records it, it is disabled and
 * says "Not connected: <reason>". Charts count only rows the M12 service returned; nothing is sampled.
 */
import {useState,type ReactNode} from "react";
import {Ban,BookOpen,CalendarClock,ChartColumn,ClipboardCheck,Eye,FilePen,FilePlus,History,IdCard,Pencil,Phone,Printer,Radiation,Send,Settings,ShieldCheck,Undo2,Users,X} from "lucide-react";
import {Bars,Card,GoButton,Line,NotBuilt,Table,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {DrawnDialog,FormDialog} from "../drawn-work/DrawnKit";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {archiveChange} from "../../lib/facility-configuration/medicine-settings";
import {imaging} from "../../lib/imaging/client";
import {useMayChange} from "../../lib/app-shell/viewer-access";
import {refusalText,useImagingPost} from "./ImagingDrawnForms";
import {stateLabel} from "../../lib/clinical/server-message";
import {MODALITY,PRIORITY,STATUS,imagingHref,modOf,type Drawn,type Pri} from "./imaging-drawn-text";

type W=[string,string];
const pick=(lang:Lang,w:W)=>lang==="fr"?w[1]:w[0];
export const nc=(lang:Lang,why:W)=>(lang==="fr"?"Non connecté : ":"Not connected: ")+pick(lang,why);

/** A drawn button: opens a page when one does the step, otherwise disabled with its Not connected reason. */
export function DrawnBtn({lang,label,icon,href,why,primary,onGo}:{lang:Lang;label:W;icon:Icon;href?:string;why?:W;primary?:boolean;onGo?:()=>void}){
 return href?<GoButton href={href} onClick={onGo} icon={icon} label={pick(lang,label)} primary={primary}/>:<NotBuilt icon={icon} label={pick(lang,label)} why={nc(lang,why??["no service records this step","aucun service n’enregistre cette étape"])} primary={primary}/>;
}
/** A drawn card whose content no service gives yet. */
export function NcCard({lang,id,title,icon,why,children}:{lang:Lang;id:string;title:W;icon:Icon;why:W;children?:ReactNode}){
 return <Card id={id} icon={icon} title={pick(lang,title)}>{children}<Line>{nc(lang,why)}</Line></Card>;
}
/** A drawn chart card counting real rows; "—" style line when the list was not read. */
export function CountCard({lang,id,title,icon,rows}:{lang:Lang;id:string;title:W;icon:Icon;rows:[string,number][]|null}){
 return <Card id={id} icon={icon} title={pick(lang,title)}>{rows?(rows.length?<Bars data={rows} label={pick(lang,title)}/>:<Line>{lang==="fr"?"Aucune ligne.":"No rows."}</Line>):<Line>{lang==="fr"?"Liste non lue.":"List not read."}</Line>}</Card>;
}
export const countBy=<T,>(rows:T[]|null|undefined,key:(r:T)=>string):[string,number][]|null=>{
 if(!rows)return null;const m=new Map<string,number>();for(const r of rows){const k=key(r);m.set(k,(m.get(k)??0)+1);}return [...m.entries()];
};
/** A form field the drawing has and the service does not store yet: shown disabled with its reason. */
export function NcField({lang,label,kind="text",why}:{lang:Lang;label:W;kind?:"text"|"check";why:W}){
 const reason=nc(lang,why);
 return kind==="check"?<label className="chk full" data-not-connected=""><input type="checkbox" disabled aria-disabled="true"/> <span>{pick(lang,label)}</span><small>{reason}</small></label>
  :<label className="full" data-not-connected="">{pick(lang,label)}<input type="text" disabled aria-disabled="true" value=""/><small>{reason}</small></label>;
}

const NO_STORE:W=["the imaging service does not store this answer yet","le service d’imagerie n’enregistre pas encore cette réponse"];

/** My work, under the drawn blocks: shortcuts for the people whose step it is (the drawing shows them on the orders). A radiographer has none. */
export function HomeExtras({lang,reports,money}:{lang:Lang;reports:boolean;money:boolean}){
 if(!reports&&!money)return null;
 return <div className="row">
  {reports&&<><DrawnBtn lang={lang} label={["Finish report","Terminer le compte rendu"]} icon={FilePen} href={screenPath("M12-S06")}/>
  <DrawnBtn lang={lang} label={["Returned to me","Renvoyés vers moi"]} icon={Undo2} href={imagingHref("reporting-queue")}/></>}
  {money&&<DrawnBtn lang={lang} label={["Send to cashier","Envoyer à la caisse"]} icon={Send} why={["imaging never takes money; the cashier reads the order from billing","l’imagerie n’encaisse jamais ; la caisse lit la demande dans la facturation"]}/>}
 </div>;
}
/** Order page: the drawn order actions and the critical-finding card. Each action is offered to the job that holds its right, and opens its form with this order chosen (onGo). */
export function OrderExtras({lang,cancel,rebook,amend,orderHref,onGo}:{lang:Lang;cancel:boolean;rebook:boolean;amend:boolean;orderHref:string|null;onGo:()=>void}){
 return <>
  <div className="row">
   {cancel&&<DrawnBtn lang={lang} label={["Cancel order","Annuler la demande"]} icon={Ban} href={screenPath("M12-S03")} onGo={onGo}/>}
   {rebook&&<DrawnBtn lang={lang} label={["Reschedule","Reprogrammer"]} icon={CalendarClock} href={screenPath("M12-S03")} onGo={onGo}/>}
   {amend&&<DrawnBtn lang={lang} label={["Add addendum or amendment","Ajouter un addendum ou une rectification"]} icon={FilePlus} href={screenPath("M12-S06")} onGo={onGo}/>}
   <DrawnBtn lang={lang} label={["Open order","Ouvrir la demande"]} icon={Eye} href={orderHref??imagingHref("studies-and-images")}/>
  </div>
  <Card id="crit-comm" icon={Phone} title={pick(lang,["Critical finding communication","Communication de la découverte critique"])}>
   <div className="row"><GoButton href={imagingHref("critical-findings")} icon={Phone} label={pick(lang,["Critical findings","Découvertes critiques"])}/></div></Card>
 </>;
}
/** Patients: the drawn patient sections, for the one patient the search narrowed to. Read from the M12 order list and the dose log
 *  (GET worklists/requests, worklists/dose-log); counts only rows the service returned. Health ID is issued by OHN, never here. */
export type PatientCardOrder={id:string;acc:string;exam:string;status:string;at:string|null;href:string};
export function PatientExtras({lang,patient}:{lang:Lang;patient?:{name:string;number:string;sexAge:string;orders:PatientCardOrder[];radiating:number|null;ultrasound:number|null}|null}){
 if(!patient){const ask=<Line>{pick(lang,["Search for one patient above to see this.","Recherchez un patient ci-dessus pour voir ceci."])}</Line>;
  return <div className="two">
   <Card id="pt-id" icon={IdCard} title={pick(lang,["Identity and cover","Identité et couverture"])}>{ask}</Card>
   <Card id="pt-hist" icon={History} title={pick(lang,["Imaging history","Historique d’imagerie"])}>{ask}</Card>
   <Card id="pt-rad" icon={Radiation} title={pick(lang,["Cumulative recorded radiation examinations","Examens irradiants enregistrés cumulés"])}>{ask}</Card>
  </div>;}
 const n=(v:number|null)=>v===null?pick(lang,["Not read","Non lu"]):String(v);
 return <div className="two">
  <Card id="pt-id" icon={IdCard} title={pick(lang,["Identity and cover","Identité et couverture"])}>
   <Line>{patient.name} · {patient.number} · {patient.sexAge}</Line>
   <Line>{pick(lang,["Health ID: issued by OHN, not recorded here","Identifiant de santé : délivré par l’OHN, non enregistré ici"])}</Line>
   <div className="row"><GoButton href={imagingHref("payment-and-cover")} icon={IdCard} label={pick(lang,["Payment and cover","Paiement et couverture"])}/></div></Card>
  <Card id="pt-hist" icon={History} title={pick(lang,["Imaging history","Historique d’imagerie"])}>
   {patient.orders.length===0?<Line>{pick(lang,["No rows.","Aucune ligne."])}</Line>:
    <Table caption={pick(lang,["Imaging history","Historique d’imagerie"])} cols={[pick(lang,["Order","Demande"]),pick(lang,["Examination","Examen"]),pick(lang,["Date","Date"]),pick(lang,["Status","État"]),""]}
     rows={patient.orders.map(o=>({key:o.id,cells:[o.acc,o.exam,o.at?showTime(o.at,{part:"date"}):"—",o.status,<GoButton key="o" row href={o.href} icon={Eye} label={pick(lang,["Open","Ouvrir"])}/>]}))}/>}</Card>
  <Card id="pt-rad" icon={Radiation} title={pick(lang,["Cumulative recorded radiation examinations","Examens irradiants enregistrés cumulés"])}>
   <Line>{pick(lang,["X-ray and CT scans","Radiographies et scanners"])}: {n(patient.radiating)}</Line>
   <Line>{pick(lang,["Ultrasound scans","Échographies"])}: {n(patient.ultrasound)}</Line></Card>
 </div>;
}
/** Reports: the drawn charts of one tab, counted from the rows read. */
export function ChartExtras({part,lang,orders,screening,dose}:{part:"turnaround"|"safety"|"money";lang:Lang;orders:{st:Drawn;pri:Pri}[]|null;screening:{screeningState:string}[]|null;dose:{modalityCode:string}[]|null}){
 const open=orders?orders.filter(o=>!["Released","Cancelled","Verified"].includes(o.st)):null;
 if(part==="turnaround")return <><CountCard lang={lang} id="ch-step" icon={ChartColumn} title={["Open orders waiting at each step","Demandes ouvertes en attente à chaque étape"]} rows={countBy(open,o=>STATUS[lang][o.st])}/>
  <CountCard lang={lang} id="ch-pri" icon={ChartColumn} title={["Orders by priority","Demandes par priorité"]} rows={countBy(orders,o=>PRIORITY[lang][o.pri])}/></>;
 if(part==="safety")return <><CountCard lang={lang} id="ch-scr" icon={ShieldCheck} title={["Screening results","Résultats du dépistage"]} rows={countBy(screening,r=>stateLabel(r.screeningState,lang))}/>
  <CountCard lang={lang} id="ch-rad" icon={Radiation} title={["Scans with radiation","Examens avec rayonnement"]} rows={countBy(dose?.filter(r=>r.modalityCode!=="US"),r=>MODALITY[lang][modOf(r.modalityCode)])}/></>;
 return <Card id="ch-pay" icon={ChartColumn} title={pick(lang,["Value of orders by payment status","Valeur des demandes par état du paiement"])}><div className="row"><GoButton href={imagingHref("payment-and-cover")+"#pay-value"} icon={ChartColumn} label={pick(lang,["Payment and cover","Paiement et couverture"])}/></div></Card>;
}
/** Registers: the two drawn register buttons whose printouts open on their own pages. */
export function RegisterExtras({lang}:{lang:Lang}){
 return <div className="row">
  <DrawnBtn lang={lang} label={["Payment and cover status list","Liste de l’état du paiement et de la couverture"]} icon={Printer} href={imagingHref("payment-and-cover")}/>
  <DrawnBtn lang={lang} label={["Contrast and consumables stock sheet","Fiche de stock du contraste et des consommables"]} icon={Printer} href={imagingHref("contrast-and-consumables")}/>
 </div>;
}
/** Equipment pages: a drawn page action. Its form opens in front of the page, as drawn, and carries its own title. */
export function FormButton({lang,label,icon,primary,children}:{lang:Lang;label:W;icon:Icon;primary?:boolean;children:ReactNode}){
 const I=icon;const [open,setOpen]=useState(false);
 return <><button type="button" className={(primary?"button-primary":"button-secondary")+" b"} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><I aria-hidden="true"/><span>{pick(lang,label)}</span></button>
  {open&&<DrawnDialog wide label={pick(lang,label)} onClose={()=>setOpen(false)}>{children}
   <div className="row"><button type="button" className="button-secondary b" onClick={()=>setOpen(false)}><X aria-hidden="true"/><span>{pick(lang,["Close","Fermer"])}</span></button></div></DrawnDialog>}</>;
}
/** The drawn "Sort" of every list: as received, or by one of the list's columns. */
export type SortBy<R>=[string,(r:R)=>string|number|null|undefined][];
export function sorted<R>(rows:R[],by:SortBy<R>,sort:string):R[]{
 const f=by[Number(sort)]?.[1];
 return sort===""||!f?rows:[...rows].sort((a,b)=>String(f(a)??"").localeCompare(String(f(b)??""),undefined,{numeric:true}));
}
export function SortSelect({lang,sort,onSort,labels}:{lang:Lang;sort:string;onSort:(s:string)=>void;labels:string[]}){
 return <label className="sortl">{pick(lang,["Sort","Trier"])} <select value={sort} onChange={e=>onSort(e.target.value)}><option value="">{pick(lang,["As received","Ordre de réception"])}</option>{labels.map((l,i)=><option key={l} value={i}>{l}</option>)}</select></label>;
}
export const PRINT_WHY:W=["no printable form for this sheet yet","pas encore de formulaire imprimable pour cette fiche"];
export {BookOpen,ClipboardCheck,FilePen,Pencil,Printer,Settings,Users};

/** Settings: the four drawn workflow rules, registered as facility settings (registers/facility-settings.d/imaging-workflow.json). */
export const WORKFLOW_RULES:{key:string;label:W;def:boolean}[]=[
 {key:"m12.workflow.riskyScreeningSecondPerson",label:["A risky screening is reviewed by someone other than the requester","Un dépistage à risque est revu par une autre personne que le demandeur"],def:false},
 {key:"m12.workflow.onlyOrderingDoctorAcknowledges",label:["Only the ordering doctor may acknowledge","Seul le médecin demandeur peut accuser réception"],def:false},
 {key:"m12.workflow.paymentBeforeScan",label:["An outpatient pays before the scan (never an emergency or an admitted patient)","Un patient externe paie avant l’examen (jamais une urgence ni un patient hospitalisé)"],def:true},
 {key:"m12.workflow.sonographerPreliminaryReports",label:["Sonographer writes preliminary echography reports","Le sonographe rédige les comptes rendus échographiques préliminaires"],def:true},
 {key:"m12.workflow.scanAfterArrival",label:["The scanning queue lists a patient only after check-in","La file d’examen n’affiche un patient qu’après son arrivée enregistrée"],def:true},
 {key:"m12.workflow.arrivalQuestionsRequired",label:["No scan before the safety questions are asked at arrival","Pas d’examen avant les questions de sécurité à l’arrivée"],def:false},
 {key:"m12.acquisition.machineRequired",label:["The machine used is named when a scan is recorded","L’appareil utilisé est indiqué lors de l’enregistrement d’un examen"],def:false},
 {key:"m12.workflow.mriImplantNoteRequired",label:["An implant or metal is cleared for an MRI only with a note that says why","Un implant ou du métal n’est accepté pour une IRM qu’avec une note qui dit pourquoi"],def:true},
];
export function SettingsExtras({lang,values}:{lang:Lang;values?:{[k:string]:unknown}}){
 const [edit,setEdit]=useState(false),mayChange=useMayChange("imaging:config-approve"),mayPropose=useMayChange("propose:imaging:config-draft");
 // V870: the rules are stored on the imaging settings version and changed in the settings form below; shown here as read.
 const short=(k:string)=>k.replace(/^m12\.\w+\./,"");
 const live=values&&WORKFLOW_RULES.every(r=>typeof values[short(r.key)]==="boolean");
 const why:W=["the imaging service in use does not return these rules yet; installation default shown","le service d’imagerie en service ne renvoie pas encore ces règles ; valeur d’installation affichée"];
 return <>
  <Card id="set-rules" icon={Settings} title={pick(lang,["Workflow rules","Règles de circuit"])}>
   {WORKFLOW_RULES.map(r=><label key={r.key} className="chk"><input type="checkbox" checked={live?!!values![short(r.key)]:r.def} disabled aria-disabled="true" readOnly/> <span>{pick(lang,r.label)}</span></label>)}
   <Line>{live&&!mayChange?pick(lang,["Shown as they are in force; every change is audited. A verified report is never edited, whatever the settings say.","Affichées telles qu’en vigueur ; chaque changement est tracé. Un compte rendu validé n’est jamais modifié, quels que soient les réglages."]):live?pick(lang,["Change them in the settings form below; every change is audited. A verified report is never edited, whatever the settings say.","Modifiez-les dans le formulaire de réglages ci-dessous ; chaque changement est tracé. Un compte rendu validé n’est jamais modifié, quels que soient les réglages."]):nc(lang,why)}</Line></Card>
  <div className="row">
   {mayPropose&&<button type="button" className="button-secondary b" onClick={()=>setEdit(true)}><Pencil aria-hidden="true"/><span>{pick(lang,["Edit connection","Modifier la connexion"])}</span></button>}
   <DrawnBtn lang={lang} label={["Send worklist to scanners","Envoyer la liste de travail aux scanners"]} icon={Send} href={screenPath("M12-S05")+"?view=settings"}/>
  </div>
  {edit&&<PacsConnectionDialog lang={lang} onClose={()=>setEdit(false)}/>}
 </>;
}
export const NO_STORE_WHY=NO_STORE;

/**
 * Drawn "Image system connection": records the facility's PACS and worklist addresses as a PACS_CONNECTION configuration draft
 * (POST /api/v1/imaging/config, kind PACS_CONNECTION, key default). Nothing connects here: the draft waits for a second person in
 * Approvals, and the service validates every address (https only). The service needs the viewer and its DICOMweb archive together,
 * and a worklist address with its time zone, so those partners are asked for beside the two drawn fields.
 */
export function PacsConnectionDialog({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const post=useImagingPost();const zone=useFacilityProfile().timeZone||"";
 const https=(v:string)=>/^https:\/\/[^\s]{3,490}$/.test(v);
 return <FormDialog lang={lang} title={pick(lang,["Image system connection","Connexion au système d’images"])} ok={pick(lang,["Save","Enregistrer"])} close={pick(lang,["Close","Fermer"])}
  intro={pick(lang,["Saved as a draft: it is approved in Approvals before it is used. A field left empty keeps the value in force. No connection is made from this form.","Enregistré comme brouillon : il est approuvé dans Approbations avant usage. Un champ laissé vide garde la valeur en vigueur. Ce formulaire ne se connecte à rien."])}
  fields={[{name:"viewerUrl",label:pick(lang,["Viewer address (https)","Adresse de la visionneuse (https)"]),required:true},
   {name:"dicomwebUrl",label:pick(lang,["Image archive address, DICOMweb (https)","Adresse de l’archive d’images, DICOMweb (https)"]),required:true},
   {name:"worklistUrl",label:pick(lang,["DICOM worklist address","Adresse de la liste de travail DICOM"])},
   {name:"worklistZone",label:pick(lang,["Scanner time zone","Fuseau horaire des appareils"]),value:zone}]}
  onSubmit={async v=>{
   if(!https(v.viewerUrl)||!https(v.dicomwebUrl)||(v.worklistUrl&&!https(v.worklistUrl)))return pick(lang,["Use an https address.","Utilisez une adresse https."]);
   if(v.worklistUrl&&!(v.worklistZone||zone))return pick(lang,["Fill in: Scanner time zone","Renseignez : Fuseau horaire des appareils"]);
   // An approved version replaces the whole connection: the values this form does not show go along with it.
   const saved=await imaging<{items?:{status:string;content:Record<string,unknown>}[]}>("GET","config/pacs-connections");
   if(!saved.ok)return pick(lang,["The connection in force could not be read. Nothing was saved. Try again.","La connexion en vigueur n’a pas pu être lue. Rien n’est enregistré. Réessayez."]);
   const made=archiveChange(saved.data?.items?.find(x=>x.status==="ACTIVE")?.content,{viewerUrl:v.viewerUrl,dicomwebUrl:v.dicomwebUrl,...(v.worklistUrl?{worklistUrl:v.worklistUrl,worklistZone:v.worklistZone||zone}:{})});
   if("bad" in made)return pick(lang,["Check the entered values.","Vérifiez les valeurs saisies."]);
   const r=await post("config",made.body);
   if(!r.ok)return pick(lang,["Refused: ","Refusé : "])+refusalText(r.error,lang);
   onClose();return null;}}
  onClose={onClose}/>;
}
