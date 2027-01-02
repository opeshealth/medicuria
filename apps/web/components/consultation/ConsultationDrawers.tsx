"use client";
/** Side panels of the consultation page: vital signs, note, diagnosis, prescription, laboratory and imaging orders, printed summary. Opened by
 * ConsultationOnePage and ConsultationOverview; each panel sends to the service that owns the order. "Saved" is shown only for a confirmed answer
 * (drawer-commands.ts), and a retry keeps its command id. */
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {orderReason,withPaperLine} from "../../lib/clinical/paper-sheet";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {BedMark} from "../ui/BedMark";
import {AlertTriangle,CheckCircle2,FilePlus2,HeartPulse,Pill,Printer,ScanLine,ShieldAlert,PenLine,Plus,RefreshCw,Stethoscope,TestTube2,X} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {readTwice} from "../../lib/read-again.mjs";
import {medicationCall} from "../../lib/medication/client";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {PACK_UNIT,packFieldLabel,quantityInPacks,sellingUnit} from "../../lib/pharmacy/selling-unit.mjs";
import {askedInSingles,boxesFor,dayBoxes,doseOfBoxes,fieldWords,heldCode,missingFields,missingWords,packsFor,singlesNeeded,strengthOf,TIMES_CODES,type RxField} from "../../lib/medication/rx-line.mjs";
import {DayDoseBoxes} from "../medication/DayDoseBoxes";
import rxLine from "../medication/rx-line.module.css";
import {PackQuantity} from "../medication/PackQuantity";
import {askClearNumber} from "../../lib/clear-number";
import {weightInKg} from "../../lib/pharmacy/dose-line.mjs";
import {matchLines,matchReasonReady,type AllergyMatch} from "../../lib/medication/allergy-match.mjs";
import {dispenseUnitNeeded,notSentText,sendToPharmacy} from "../../lib/medication/send-to-pharmacy.mjs";
import {stopFindings,type StopFinding} from "../../lib/medication/stop-reason.mjs";
import {unknownTick} from "../../lib/medication/unknown-inputs.mjs";
import {prescribeAgain} from "../../lib/medication/prescribe-again.mjs";
import {imaging} from "../../lib/imaging/client";
import {asksPregnancy,needsPregnancyReason,PREGNANCY_ANSWERS,protocolQuestions,SCREEN_OUTCOMES} from "../../lib/imaging/screening";
import {intentIds,uuidV4} from "../../lib/uuid";
import {draftStillOpen,fromResult,idFrom,notSavedMessage,type Outcome} from "./drawer-commands";
import {showDate} from "../../lib/facility-profile";
import {printDocument} from "../print/PrintPreview";
import {paperAllergy,paperMedicines} from "./prescription-doc";
import {words as say,type PrintDoc,type Section} from "../print/print-doc";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {recordNumber} from "../../lib/registry/patient-search";
import {frequencyWords,readPaper,type PaperLine,type PrescriptionPaper} from "../../lib/consultation/prescription-paper.mjs";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {FirstDoseChoice} from "../medication/FirstDoseChoice";
import {FormularyPicker} from "../medication/FormularyPicker";
import {TerminologyPicker} from "../medication/TerminologyPicker";
import {MoreDetails} from "../lab/MoreDetails";
import {RoutePicker} from "../medication/RoutePicker";
import {AllergyMatchNotice,AllergyReading,type AllergyChoice} from "../medication/AllergyReading";
import {StopReason} from "../medication/StopReason";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {OfferedImagingPicker,type OfferedExam} from "../imaging/OfferedImagingPicker";
import {CriticalAlert,CriticalAlerts,InFrontDialog} from "../dashboards/kit";
import type {VisitNoteDesk} from "./use-visit-note";
import {icd10Words,useIcd10,type Icd10Search} from "./use-icd10";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import ObservationCapture from "../observations/ObservationCapture";

export type DrawerKind="vitals"|"note"|"dx"|"rx"|"lab"|"img"|"print"|null;

/** What the chart already holds for the printed summary (17 Dec: "Print summary" is the complete record). Each list is what was read; a section
 *  whose read failed is null and the document says "not read", never "none". */
export type DrawerRecord={
 /** The referrals or appointments are still being read: the summary is printed only after that, so it never says "not read" of a list on its way. */
 reading?:boolean;
 vitals:{label:string;value:string;at:string}[]|null;
 notes:{title:string;status:string}[]|null;
 labs:{test:string;state:string;results:string}[]|null;
 imaging:{study:string;state:string;critical:boolean}[]|null;
 referrals:{urgency:string;status:string;side:string;at:string}[]|null;
 appointments:{when:string;status:string;where:string}[]|null;
};
/** What an earlier order fills in: its tests, or its examination. An empty list or null means it could not be taken over and is chosen again. */
export type OrderFill={tests?:string[];exam?:{exam:OfferedExam;display:string}|null};
export type DrawerPatient={
 record?:DrawerRecord;
 patientId:string;
 encounterId:string;
 name:string;/** The name is still being read: nothing is printed yet. */nameReading?:boolean;
 dob:string|null;
 age:number|null;
 /** The age in words as the pages show it ("7 months", "34 years"). */ageText?:string;
 sex:string;
 wardBed:string;
 /** In a bed now: a medicine may then be for the ward or to take home. */
 inBed?:boolean;
 /** The last weight measured, with its unit and time; null when none was read. */
 weight?:{value:string;unit:string;at:string}|null;
 /** The weights could not all be read: the form then says so and proposes none, instead of saying that there is none. */
 weightUnread?:boolean;
 allergies:string[];
 /** When no allergy is named: why it is not known, in words; null when the service says "no known allergies". */
 allergyGap:string|null;
 /** null when the diagnoses could not be read, or are still being read: the paper then says so, never "none". */
 activeDx:{code:string;display:string}[]|null;
 /** The tests and examinations asked for in this visit, for the request form; null when a list could not be read. */
 requests?:{what:string;indication:string;priority:string;at:string}[]|null;
};

/** Codes of the WHO ICD-10 list, the one the record names as the code system; not the longer codes of the United States edition. */
export const ICD10_PRESETS=[
 {code:"B50.9",en:"Plasmodium falciparum malaria, unspecified",fr:"Paludisme à Plasmodium falciparum"},
 {code:"I10",en:"Essential (primary) hypertension",fr:"Hypertension artérielle essentielle"},
 {code:"E11.9",en:"Type 2 diabetes mellitus without complications",fr:"Diabète sucré de type 2 sans complication"},
 {code:"J18.9",en:"Pneumonia, unspecified",fr:"Pneumonie, sans précision"},
 {code:"K35.8",en:"Acute appendicitis, unspecified",fr:"Appendicite aiguë, sans précision"},
 {code:"D50.9",en:"Iron deficiency anaemia",fr:"Anémie ferriprive"},
 {code:"N39.0",en:"Urinary tract infection, site not specified",fr:"Infection des voies urinaires"},
 {code:"A09",en:"Acute infectious gastroenteritis",fr:"Gastro-entérite aiguë infectieuse"},
 {code:"J45.9",en:"Asthma, unspecified",fr:"Asthme, sans précision"},
 {code:"R07.9",en:"Chest pain, unspecified",fr:"Douleur thoracique, sans précision"},
];

// Medicines, laboratory tests and imaging examinations come from the hospital's governed catalogues (M30 formulary and terminology, M11 test
// configuration, M12 offered examinations), through the same pickers as the full workbenches. Nothing clinical is built into this drawer.
type LabTest={testCode:string;display?:string;specimenTypeCode?:string;status?:string;requiredAnalytes?:unknown};
const PRIORITY_WORDS:Record<string,{en:string;fr:string}>={
 ROUTINE:{en:"Routine",fr:"Normale"},URGENT:{en:"Urgent",fr:"Urgente"},ASAP:{en:"As soon as possible",fr:"Dès que possible"},STAT:{en:"Immediate (STAT)",fr:"Immédiate"},
};
const plain=(code:string)=>code.replaceAll("_"," ").replaceAll("-"," ").toLowerCase().replace(/^./,c=>c.toUpperCase());

// Owner's patient-readable sig preview (7-8 Dec design). These are display words for standard abbreviations only; the codes themselves come
// from the governed terminology picker. An unknown code is shown as itself, never guessed.
const FREQ_TEXT:Record<string,{en:string;fr:string}>={
 OD:{en:"once daily",fr:"1 fois par jour"},
 BD:{en:"twice daily",fr:"2 fois par jour"},
 TDS:{en:"three times daily",fr:"3 fois par jour"},
 QDS:{en:"four times daily",fr:"4 fois par jour"},
 PRN:{en:"as needed",fr:"si besoin"},
 STAT:{en:"immediately (single STAT dose)",fr:"immédiatement (dose unique)"},
};
/** The prescribing form before anything is chosen; it returns to this after every sending. */
const EMPTY_RX={entry:"",version:"",formulation:"",priority:"routine",dose:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",freqSystem:"",freqCode:"",asNeeded:false,
 duration:"",durationSystem:"",durationUnit:"",qty:"",qtySystem:"",qtyUnit:"",indication:"",notes:"",takeHome:false};
/** The boxes of the day (morning, afternoon, evening, night) before anything is typed in them. */
const NO_BOXES=["","","",""];
/** Routes a patient takes by mouth themselves: the instructions say "Take"; every other route says "Give". */
const TAKEN=["ORAL","PO","SUBLINGUAL","BUCCAL"];

const RECORD_WORDS={
 en:{vitals:"Vital signs (latest)",notes:"Clinical notes",labs:"Laboratory",imaging:"Imaging",referrals:"Referrals",appointments:"Follow-up appointments",
  none:"None recorded.",unread:"Not read: this section could not be loaded.",critical:"critical finding",noResult:"no verified result yet",at:"at"},
 fr:{vitals:"Constantes (dernières)",notes:"Notes cliniques",labs:"Laboratoire",imaging:"Imagerie",referrals:"Orientations",appointments:"Rendez-vous de suivi",
  none:"Aucun enregistrement.",unread:"Non lu : cette section n’a pas pu être chargée.",critical:"résultat critique",noResult:"pas encore de résultat vérifié",at:"à"},
} as const;
/** The rest of the printed summary: every list the chart holds, in the order of the record. A list that could not be read says so. */
function recordSections(record:DrawerRecord,fr:boolean):Section[]{
 const w=RECORD_WORDS[fr?"fr":"en"];
 const block=<T,>(title:string,rows:T[]|null,line:(r:T)=>string):Section=>rows?.length?{type:"notes",title,items:rows.map(line)}:{type:"text",title,text:rows===null?w.unread:w.none};
 return [
  block(w.vitals,record.vitals,v=>`${v.label}: ${v.value}${v.at?" ("+v.at+")":""}`),
  block(w.notes,record.notes,n=>`${n.title} — ${n.status}`),
  block(w.labs,record.labs,l=>`${l.test} — ${l.state}${l.results?": "+l.results:" ("+w.noResult+")"}`),
  block(w.imaging,record.imaging,i=>`${i.study} — ${i.state}${i.critical?" ("+w.critical+")":""}`),
  block(w.referrals,record.referrals,r=>`${r.urgency} · ${r.side} — ${r.status}${r.at?" ("+r.at+")":""}`),
  block(w.appointments,record.appointments,a=>`${a.when||"—"} · ${a.where} — ${a.status}`)
 ];
}

/** The same content on the screen, before it is printed. */
function PaperContent({doc,lang}:{doc:PrintDoc;lang:"en"|"fr"}){
 const cell=(v:unknown):string=>v===null||v===undefined||v===""?"—":typeof v==="object"&&"text" in v?cell(v.text)+("note" in v&&v.note?" ("+cell(v.note)+")":""):typeof v==="object"?say(v as {en:string;fr:string},lang):String(v);
 const facts=(rows:[unknown,unknown][])=><dl className="cvw-doc-meta">{rows.map(([k,v],i)=><div key={i}><dt>{cell(k)}</dt><dd>{cell(v)}</dd></div>)}</dl>;
 return <article className="cvw-doc-sheet" data-paper-content=""><h3 className="cvw-doc-title">{say(doc.title,lang)}</h3>{facts(doc.subject??[])}
  <div className="cvw-doc-body">{doc.sections.map((s,i)=><section className="cvw-doc-section" key={i}>{"title" in s&&s.title&&<strong>{say(s.title,lang)}</strong>}
   {s.type==="text"?<p>{say(s.text,lang)}</p>:s.type==="notes"?<ul>{s.items.map((x,n)=><li key={n}>{say(x,lang)}</li>)}</ul>
    :s.type==="table"?s.rows.length?<ol>{s.rows.map((r,n)=><li key={n}><strong>{cell(r[0])}</strong>{r.slice(1).map((c,k)=>{const h=s.columns[k+1];return <span key={k}><br/>{cell(typeof h==="object"&&"label" in h?h.label:h)}: {cell(c)}</span>;})}</li>)}</ol>:<p>{cell(s.empty)}</p>:null}
  </section>)}</div></article>;
}

/** What the consultation page shares with these forms: the same choices, the same commands and the same retry protection, whichever place sends them. */
export type ConsultationDesk={
 busy:boolean;
 /** What the last command sent from the page answered; null while a form is open (the form says it itself). */
 said:{ok:boolean;msg:string}|null;
 dx:{code:string;display:string;certainty:string;choose:(code:string,display:string)=>void;setCertainty:(v:string)=>void;send:()=>Promise<boolean>;/** The search in the hospital's ICD-10 list, shared by the page and the form. */list:Icd10Search};
 lab:{catalog:LabTest[]|null|"failed";/** Reads a list that could not be read again. */retry:()=>void;selected:string[];toggle:(code:string)=>void;send:()=>Promise<boolean>};
 img:{exam:{exam:OfferedExam;display:string}|null;choose:(exam:{exam:OfferedExam;display:string}|null)=>void;question:string;setQuestion:(v:string)=>void};
 /** The medicine only: dose, route, allergies and interactions are answered in the prescribing form. */
 rx:{choose:(entry:string,version:string,formulation:string,name?:string)=>void};
};

export function ConsultationDrawers({
 note,children,kind,locale,patient,again,fill,paperKind,onClose,onVitalsSaved,onNoteSaved,onDxSaved,onRxSaved,onLabSaved,onImgSaved
}:{
 /** The doctor's note of this visit, the one the page writes in: the form edits the same note, never a second one. */
 note:VisitNoteDesk;
 /** The page's own cards, drawn with the shared desk. */
 children?:(desk:ConsultationDesk)=>ReactNode;
 kind:DrawerKind;
 locale:"en"|"fr";
 patient:DrawerPatient;
 /** "Prescribe again": the earlier prescription whose values fill the prescribing form; `turn` tells two presses apart. */
 again?:{orderId:string;turn:number}|null;
 /** "Order again" for the laboratory or imaging; read once, when it arrives. */
 fill?:OrderFill|null;
 /** Only this paper is offered: the prescription printed again from the Orders page. */
 paperKind?:"rx";
 onClose:()=>void;
 /** The bedside vitals form (M06-S01) recorded a set for this visit. */
 onVitalsSaved?:()=>void;
 onNoteSaved:(note:{id:string;status:string;title:string;confidential:boolean})=>void;
 onDxSaved:(dx:{diagnosisId:string;code:string;display:string;certainty:string;role:string;status:string})=>void;
 onRxSaved:(rx:{orderId:string;medication:string;doseLine:string;status:string;priority:string;openStop:boolean;reviewRequired:boolean;updatedAt:string})=>void;
 onLabSaved:(ord:{orderId:string;status:string;priority:string;tests:string[];specimenStatus:string|null;requestedAt:string})=>void;
 onImgSaved:(req:{requestId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;priority:string;lifecycleState:string;screeningState:string})=>void;
}){
 const fr=locale==="fr";
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{ok:boolean;msg:string}|null>(null);
 // The answer stands at the top of the drawer and the button at its foot: the answer is brought into view, so that a refused press never looks dead.
 const answer=useRef<HTMLDivElement>(null);

 // SOAP Note state
 // The title is the author's own words; no English default is stored in the record (I18N-11).
 const [noteTitle,setNoteTitle]=useState("");
 const [subjective,setSubjective]=useState("");
 const [objective,setObjective]=useState("");
 const [assessment,setAssessment]=useState("");
 const [plan,setPlan]=useState("");
 const [confidential,setConfidential]=useState(false);

 // Diagnosis state
 const [dxSearch,setDxSearch]=useState(""),icd=useIcd10(ICD10_PRESETS),[unlisted,setUnlisted]=useState("");
 const [labQuery,setLabQuery]=useState("");
 const [dxCode,setDxCode]=useState("");
 const [dxDisplay,setDxDisplay]=useState("");
 const [dxCertainty,setDxCertainty]=useState("CONFIRMED");
 const [dxRole,setDxRole]=useState("PRIMARY");

 // Prescription state: same fields and coded terminology as the prescribing workbench (M08).
 const [rx,setRx]=useState(EMPTY_RX);
 /** The name of the medicine already picked on the page (or prescribed before), shown instead of asking for it again. */
 const [rxName,setRxName]=useState({entry:"",name:""});
 /** The strength written in the chosen medicine's name ("500 mg"); null when the name carries none, or more than one. */
 const strength=useMemo(()=>strengthOf(rx.entry&&rxName.entry===rx.entry?rxName.name.split(" · ")[0]:""),[rx.entry,rxName]);
 // The boxes of the day, and why they wrote nothing when they did not.
 const [boxes,setBoxes]=useState<string[]>(NO_BOXES),[boxProblem,setBoxProblem]=useState<""|"uneven"|"invalid"|"noCode"|"noUnit">("");
 // The codes of the hospital's unit, frequency and duration lists, told by their fields: the form writes only a code the list holds.
 const [rxLists,setRxLists]=useState({unit:{system:"",codes:[] as string[]},freq:{system:"",codes:[] as string[]},days:{system:"",codes:[] as string[]}});
 const tellList=(of:"unit"|"freq"|"days")=>(system:string,codes:string[])=>setRxLists(l=>l[of].system===system&&l[of].codes.length===codes.length?l:{...l,[of]:{system,codes}});
 // The quantity counted one by one (tablets) for a medicine sold in boxes; `typed` is false while the form works it out from dose, times and days.
 const [count,setCount]=useState({singles:"",typed:false});
 // The allergies this prescriber read for this prescription; a new reading is asked after every sending.
 const [allergyRead,setAllergyRead]=useState<AllergyChoice>({ready:false});const [allergyTurn,setAllergyTurn]=useState(0);
 /** The patient whose "no known allergies" was just saved here: the earlier warning "not yet assessed" is no longer true for them. */
 const [noneKnownFor,setNoneKnownFor]=useState("");
 // With no interaction list at the hospital nothing is checked: the prescriber ticks that they did it. Asked again for every prescription.
 const [ixAsk,setIxAsk]=useState<boolean|null>(null);const [ixTicked,setIxTicked]=useState(false);
 // Safety information the service could not find (named by it); the prescriber may go on with one tick. Cleared after every sending.
 const [unknownAsk,setUnknownAsk]=useState<string[]>([]);const [unknownTicked,setUnknownTicked]=useState(false);
 // The medicine matches a recorded allergy (said by the service): the prescriber writes why they go on. Cleared after every sending and with the medicine.
 const [matchAsk,setMatchAsk]=useState<AllergyMatch[]>([]);const [matchWhy,setMatchWhy]=useState("");
 // The hospital's setting does not ask for a written reason on a match (the service says so with the match). It starts as "asked", and the match
 // itself is always shown.
 const [matchWhyFree,setMatchWhyFree]=useState(false),matchRequired=!matchWhyFree;
 // A safety check held the draft and asks for a reason of the hospital's list. The choice belongs to this one draft and starts empty.
 const [stopAsk,setStopAsk]=useState<{of:"rule_reason_needed"|"interaction_override";reasons:string[];findings:StopFinding[]}|null>(null);const [ruleWhy,setRuleWhy]=useState("");const [ixWhy,setIxWhy]=useState("");
 // When the answer asks for a reason, the field for that reason stands far below it: the view goes to the field, never back up to the words.
 const asked=!feedback||feedback.ok?"":feedback.msg===notSentText("allergy_match_reason_required",fr)?"cvw-rx-match":stopAsk&&feedback.msg===notSentText(stopAsk.of,fr)?"cvw-rx-stop":"";
 useEffect(()=>{
  if(!feedback)return;
  const question=asked?document.getElementById(asked):null;
  if(question)question.scrollIntoView?.({block:"center"});else answer.current?.scrollIntoView?.({block:"nearest"});
 },[feedback,asked]);
 // A draft that waits only for a tick: sending again uses it instead of writing a second prescription.
 const unsent=useRef<{intent:string;orderId:string}|null>(null);
 const againTurn=again?.turn??0,againOrder=again?.orderId??"";
 useEffect(()=>{
  if(!againTurn||!againOrder)return;
  let live=true;setFeedback(null);
  void Promise.all([medicationCall<Record<string,unknown>>("GET","detail/"+againOrder.toLowerCase()),
   fetch("/api/content/proxy/formulary?status=APPROVED&size=100",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(r=>r.ok?r.json():null).catch(()=>null)]).then(async([d,list])=>{
   if(!live)return;
   if(!d.ok){setFeedback({ok:false,msg:fr?"L’ancienne prescription n’a pas pu être lue. Remplissez le formulaire.":"The earlier prescription could not be read. Fill in the form."});return;}
   let filled=prescribeAgain(d.data,(list as {items?:unknown}|null)?.items);
   // A long list is read by the medicine's name when the first page does not hold it.
   if(!filled.found&&typeof d.data.medicationDisplay==="string"){
    const name=d.data.medicationDisplay.split(/[ ·,(]/)[0].slice(0,60);
    const more=await fetch("/api/content/proxy/formulary?status=APPROVED&size=100&q="+encodeURIComponent(name),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(r=>r.ok?r.json():null).catch(()=>null) as {items?:unknown}|null;
    if(!live)return;
    filled=prescribeAgain(d.data,more?.items);
   }
   setRx(filled.form);setTried(false);setBoxProblem("");
   // The earlier quantity is kept as it was written, shown one by one when the medicine is sold in boxes; it is not worked out again.
   {const f=filled.form,pack=askedInSingles(f.formulation,f.qtyUnit)&&/^[1-9][0-9]{0,4}$/.test(f.qty)?sellingUnit(f.formulation):null;setCount({singles:pack?String(Number(f.qty)*pack.size):"",typed:f.qty!==""});}
   const before=d.data.medicationDisplay;setRxName({entry:filled.found&&typeof before==="string"&&before?filled.form.entry:"",name:typeof before==="string"?before:""});
   if(!filled.found)setFeedback({ok:false,msg:fr?"Choisissez de nouveau le médicament : l’ancien n’est plus dans la liste approuvée. Le reste est rempli.":"Choose the medicine again: the earlier one is no longer in the approved list. The rest is filled in."});
  });
  return()=>{live=false;};
 },[againTurn,againOrder,fr]);
 // The weight the dose is worked out for: the last one measured is proposed, and what the prescriber leaves in the field is written on the prescription.
 const [weightTyped,setWeightTyped]=useState<{of:string;value:string}|null>(null),[weightUnits,setWeightUnits]=useState<{system:string;code:string}[]>([]);
 const kg=weightUnits.find(u=>/^kg$/i.test(u.code)),weight=weightTyped?.of===patient.patientId?weightTyped.value:weightInKg(patient.weight?.value,patient.weight?.unit);
 const setRxField=<K extends keyof typeof rx>(k:K)=>(v:(typeof rx)[K])=>setRx(x=>({...x,[k]:v}));
 // Owner's live sig preview, composed only from what the prescriber entered (no default dose, route or frequency).
 const sigPreview=useMemo(()=>{
  if(!rx.dose.trim()||!rx.unitCode||!rx.routeCode||!rx.freqCode)return "";
  const f=FREQ_TEXT[rx.freqCode.toUpperCase()]?.[locale]??frequencyWords(rx.freqCode,locale);
  const r=routeWords(rx.routeCode,locale);
  const d=rx.duration.trim()&&rx.durationUnit?(fr?` pendant ${rx.duration.trim()} ${rx.durationUnit}`:` for ${rx.duration.trim()} ${rx.durationUnit}`):"";
  return (fr?`Administrer ${rx.dose.trim()} ${rx.unitCode} ${r}, ${f}`:`${TAKEN.includes(rx.routeCode.toUpperCase())?"Take":"Give"} ${rx.dose.trim()} ${rx.unitCode} ${r}, ${f}`)+(rx.asNeeded?(fr?" (si besoin)":" (as needed)"):"")+d+".";
 },[rx,locale,fr]);

 // The boxes of the day follow the dose and the frequency when those are changed in their own fields.
 useEffect(()=>{setBoxes(b=>boxesFor(b,rx.dose,rx.unitCode,strength,rx.freqCode));},[rx.dose,rx.unitCode,rx.freqCode,strength]);
 // Dose x times a day x days: the tablets of the whole treatment, written as the quantity until the prescriber writes another one (launch test D4).
 const needed=useMemo(()=>singlesNeeded({dose:rx.dose,doseUnit:rx.unitCode,strength,frequency:rx.freqCode,duration:rx.duration,durationUnit:rx.durationUnit,asNeeded:rx.asNeeded}),
  [rx.dose,rx.unitCode,rx.freqCode,rx.duration,rx.durationUnit,rx.asNeeded,strength]);
 // A medicine sold in boxes is asked in tablets and the boxes are worked out; the pharmacy, the stock and the bill still receive boxes.
 const inSingles=askedInSingles(rx.formulation,rx.qtyUnit);
 useEffect(()=>{
  if(count.typed||!rx.entry)return;
  const soldByOne=sellingUnit(rx.formulation)?.size===1&&["","UNIT"].includes(rx.qtyUnit.toUpperCase());
  if(!inSingles&&!soldByOne)return;
  const singles=needed===null?"":String(needed),qty=inSingles?String(packsFor(singles,rx.formulation)?.packs??""):singles;
  if(inSingles)setCount(c=>c.typed||c.singles===singles?c:{singles,typed:false});
  setRx(x=>x.qty===qty?x:{...x,qty});
 },[needed,count.typed,inSingles,rx.entry,rx.formulation,rx.qtyUnit]);

 // Lab state: tests of the hospital's active laboratory catalogue (M11 governed configuration).
 const [labCatalog,setLabCatalog]=useState<LabTest[]|null|"failed">(null);
 const [labSelected,setLabSelected]=useState<string[]>([]);
 const [labPriority,setLabPriority]=useState("ROUTINE");
 const [labIndication,setLabIndication]=useState("");
 const [labPaper,setLabPaper]=useState(""),[imgPaper,setImgPaper]=useState("");// the paper sheet an order is copied from
 const [labFasting,setLabFasting]=useState(false);

 // Imaging state
 const [imgExam,setImgExam]=useState<{exam:OfferedExam;display:string}|null>(null);
 const [imgPriority,setImgPriority]=useState("ROUTINE");
 const [imgQuestion,setImgQuestion]=useState("");
 const [imgContrast,setImgContrast]=useState(false);
 // Safety screening comes from the approved protocol of the modality; every answer starts empty and the outcome is chosen, never defaulted (W3-02).
 const [protocols,setProtocols]=useState<{configKey:string;content?:Record<string,unknown>}[]|null|"failed">(null);
 const [scrAnswers,setScrAnswers]=useState<Record<string,string>>({});
 const [scrOutcome,setScrOutcome]=useState(""),[scrWhy,setScrWhy]=useState("");
 const [tried,setTried]=useState(false);

 // One command id per intent: a retry of the same entries reuses it (the service records it once); changed entries are a new intent.
 const intents=useRef(intentIds());
 // The form opens with what the note already says; closing it without saving leaves the note as it was.
 const [noteSeeded,setNoteSeeded]=useState(false),noteLoading=note.state.phase==="loading",written=note.state.fields,secret=note.state.confidential;
 useEffect(()=>{
  if(kind!=="note"){setNoteSeeded(false);return;}
  if(noteSeeded||noteLoading)return;
  setNoteTitle(written.title);setSubjective(written.history);setObjective(written.examination);setAssessment(written.assessment);setPlan(written.plan);setConfidential(secret);setNoteSeeded(true);
 },[kind,noteSeeded,noteLoading,written,secret]);
 // What one form answered is not said again in the next one.
 useEffect(()=>{if(kind)setFeedback(null);},[kind]);
 // An order made again: only tests and examinations the hospital still offers are ticked; what is no longer offered is said, never sent.
 const filled=useRef<OrderFill|null>(null);
 useEffect(()=>{
  if(!fill||filled.current===fill)return;
  if(fill.tests){
   if(!Array.isArray(labCatalog))return;
   const offered=fill.tests.filter(code=>labCatalog.some(x=>x.testCode===code));
   filled.current=fill;setLabSelected(offered);
   if(!offered.length||offered.length<fill.tests.length)setFeedback({ok:false,msg:fr?"Certaines analyses de l’ancienne demande ne sont plus proposées ou n’ont pas pu être lues. Vérifiez les analyses cochées.":"Some tests of the earlier order are no longer offered or could not be read. Check the ticked tests."});
   return;
  }
  filled.current=fill;
  if(fill.exam)setImgExam(fill.exam);
  else setFeedback({ok:false,msg:fr?"Choisissez de nouveau l’examen : l’ancien n’est plus proposé ou n’a pas pu être lu.":"Choose the examination again: the earlier one is no longer offered or could not be read."});
 },[fill,labCatalog,fr]);
 const onPage=children!==undefined;
 useEffect(()=>{
  if(kind!=="img"||protocols!==null)return;
  let live=true;
  void imaging<{items?:{configKey:string;status?:string;content?:Record<string,unknown>}[]}>("GET","config/screening-protocols").then(r=>{
   if(!live)return;
   setProtocols(r.ok&&Array.isArray(r.data?.items)?r.data.items.filter(x=>!x.status||x.status==="ACTIVE"):"failed");
  });
  return()=>{live=false;};
 },[kind,protocols]);
 useEffect(()=>{
  if((kind!=="lab"&&!onPage)||labCatalog!==null)return;
  let live=true;
  void readTwice(()=>cachedGetJson("/api/lab/proxy/config/TEST",{ttlMs:0,sameMoment:true}),{stopped:()=>!live}).then(r=>{
   if(!live)return;
   const versions=r.status===200?(r.body as {versions?:LabTest[]}|null)?.versions:null;
   setLabCatalog(Array.isArray(versions)?versions.filter(v=>v.status==="ACTIVE"&&Array.isArray(v.requiredAnalytes)&&v.requiredAnalytes.length>0):"failed");
  });
  return()=>{live=false;};
 },[kind,onPage,labCatalog]);
 useEffect(()=>{
  if(kind!=="rx"||ixAsk!==null)return;
  let live=true;
  // Unreadable: the tick is not shown yet; the service says at sending whether it is needed, and then it is shown.
  void medicationCall<{status?:string}>("GET","interactionList").then(r=>{if(live)setIxAsk(r.ok&&r.data?.status==="NOT_CONFIGURED");});
  return()=>{live=false;};
 },[kind,ixAsk]);
 const show=(o:Outcome<unknown>)=>setFeedback({ok:false,msg:notSavedMessage(o,locale)});

 // Print template state
 // Only documents whose content this drawer actually holds; a certificate or request form needs an approved template (M31) and is not offered here.
 const [docKind,setDocKind]=useState<"summary"|"rx"|"lab">(paperKind??"summary");
 // What the papers say about medicines is read from the orders themselves when the print drawer opens, never from the chart's short list.
 const staff=useStaffNames();
 const [paper,setPaper]=useState<PrescriptionPaper|"reading"|"failed">("reading"),[paperTurn,setPaperTurn]=useState(0);
 useEffect(()=>{
  if(kind!=="print")return;
  let live=true;setPaper("reading");
  void readPaper(route=>medicationCall<unknown>("GET",route),patient.patientId.toLowerCase(),patient.encounterId,locale).then(p=>{if(live)setPaper(p);},()=>{if(live)setPaper("failed");});
  return()=>{live=false;};
 },[kind,patient.patientId,patient.encounterId,locale,paperTurn]);
 const paperReady=typeof paper==="object";
 const medicinesUnread=paper==="reading"?(fr?"Lecture des prescriptions…":"Reading the prescriptions…"):(fr?"Non lu : les prescriptions n’ont pas pu être chargées.":"Not read: the prescriptions could not be loaded.");
 /** A prescription is printed only when every signed order was read and there is one; the request form only when there is a request. */
 const mayPrint=docKind==="rx"?paperReady&&paper.visit.length>0:docKind==="lab"?!!patient.requests?.length:paper!=="reading"&&!patient.record?.reading;
 /** The chosen paper. It always says what is known about allergies: a missing line would read as "none". */
 const paperDoc=():PrintDoc=>{
  const who=(id:string)=>staffName(staff,id,locale),dx=patient.activeDx;
  const medicines=(title:string,lines:(p:PrescriptionPaper)=>PaperLine[]):Section=>typeof paper==="object"?paperMedicines(title,lines(paper),fr,who):{type:"text",title,text:medicinesUnread};
  const asked=fr?"Examens demandés":"Tests requested",asking=patient.requests;
  return {kind:"document",date:showDate(Date.now(),locale),
   title:docKind==="summary"?(fr?"Compte rendu de consultation":"Clinical consultation summary"):docKind==="lab"?(fr?"Demande d’examens":"Request for tests"):(fr?"Ordonnance médicale":"Medical prescription"),
   subject:[["Patient",patient.name],[fr?"Référence":"MRN / Ref",recordNumber(patient.patientId)],
    [fr?"Âge / Sexe":"Age / Sex",(patient.ageText||"—")+(patient.sex&&patient.sex!=="—"?` · ${patient.sex}`:"")],
    [fr?"Localisation":"Location",patient.wardBed],
    [fr?"Allergies documentées":"Documented Allergies",patient.allergies.length?paperAllergy(patient.allergies.join(", "),true):patient.allergyGap?paperAllergy(patient.allergyGap,true):fr?"Aucune allergie connue":"No known allergies"]],
   sections:docKind==="rx"?[medicines(fr?"Médicaments prescrits":"Prescribed medicines",p=>p.visit)]
    :docKind==="lab"?[asking?.length?{type:"table",title:asked,columns:[{label:fr?"Examen":"Test",width:34},{label:fr?"Priorité":"Priority",width:14},{label:fr?"Demandé le":"Asked on",width:18},{label:fr?"Renseignements cliniques":"Clinical information",width:34}],rows:asking.map(q=>[{text:q.what,strong:true},q.priority,q.at,q.indication])}
     :{type:"text",title:asked,text:!asking?(fr?"Non lu : les demandes n’ont pas pu être chargées.":"Not read: the requests could not be loaded."):(fr?"Aucun examen demandé pendant cette consultation.":"No test was requested in this visit.")}]
    :[dx?.length?{type:"notes",title:fr?"Diagnostics actifs":"Active diagnoses",items:dx.map(d=>d.code+" — "+d.display)}:{type:"text",title:fr?"Diagnostics actifs":"Active diagnoses",text:dx===null?(fr?"Non lu : les diagnostics n’ont pas pu être chargés.":"Not read: the diagnoses could not be loaded."):(fr?"Aucun diagnostic actif enregistré.":"No active diagnosis recorded.")},
     medicines(fr?"Traitements en cours / prescrits":"Active / Prescribed Medications",p=>[...p.visit,...p.others]),...(patient.record?recordSections(patient.record,fr):[])],
   signs:[{label:fr?"Signature du médecin praticien":"Attending Physician Signature"}],
   footLines:[fr?"Département de Médecine Clinique · Dossier Patient Officiel":"Department of Clinical Medicine · Official Patient Record",
    fr?"Document officiel scellé · Medicuria HIS · non valable sans signature.":"Official Sealed Hospital Document · Medicuria HIS · not valid without a signature."],
   record:{kind:docKind==="rx"?"PRESCRIPTION":docKind==="lab"?"TEST_REQUEST":"CONSULTATION_SUMMARY",ref:patient.encounterId}};
 };

 /**
  * The medicine of the form is chosen, changed or taken away ("Change"), from the page or from the list in the form: one way in, so nothing of the
  * medicine before can stay (launch test D1, D2). Its dose, unit, route, frequency, duration and quantity go, and with them every answer given to a
  * safety check and the draft those answers belonged to: the next sending is a new prescription and the service checks it again from the start.
  * The allergies are read and ticked again, because the tick says that this medicine was checked against them. The reason for prescribing is the
  * patient's, so it stays. Unit and route are then written from the new medicine by their own fields.
  */
 function changeMedicine(entry:string,version:string,formulation:string,name=""){
  setRxName({entry:name&&entry?entry:"",name:entry?name:""});
  if(entry===rx.entry&&version===rx.version)return;
  unsent.current=null;setTried(false);setUnknownAsk([]);setUnknownTicked(false);setMatchAsk([]);setMatchWhy("");setMatchWhyFree(false);setStopAsk(null);setRuleWhy("");setIxWhy("");setIxTicked(false);
  setFeedback(null);setBoxes(NO_BOXES);setBoxProblem("");setCount({singles:"",typed:false});
  if(rx.entry&&(name||!entry))setAllergyTurn(n=>n+1);
  setRx(x=>({...EMPTY_RX,entry,version,formulation,indication:x.indication}));
 }
 /** The boxes of the day write the dose and the frequency, only with codes the hospital's lists hold. Uneven numbers write nothing: one order carries one dose. */
 function writeBoxes(values:string[]){
  setBoxes(values);
  const b=dayBoxes(values);
  if(b.invalid||b.uneven){setBoxProblem(b.invalid?"invalid":"uneven");return;}
  if(b.each===null||!strength){setBoxProblem("");return;}
  const unit=heldCode(rxLists.unit.codes,strength.codes),freq=heldCode(rxLists.freq.codes,TIMES_CODES[b.times]);
  if(!unit||!freq){setBoxProblem(unit?"noCode":"noUnit");return;}
  setBoxProblem("");
  setRx(x=>({...x,dose:doseOfBoxes(b.each,strength),unitSystem:rxLists.unit.system,unitCode:unit,freqSystem:rxLists.freq.system,freqCode:freq}));
 }
 /** Tablets typed for a medicine sold in boxes: the boxes the pharmacy hands over are worked out, rounded up. */
 function writeSingles(value:string){
  setCount({singles:value,typed:true});
  const packs=packsFor(value.trim(),rx.formulation);
  setRx(x=>({...x,qty:packs?String(packs.packs):""}));
 }
 const desk:ConsultationDesk={busy,said:kind?null:feedback,
  dx:{code:dxCode,display:dxDisplay,certainty:dxCertainty,choose:(code,display)=>{setDxCode(code);setDxDisplay(display);setFeedback(null);},setCertainty:setDxCertainty,send:()=>recordDx(),list:icd},
  lab:{catalog:labCatalog,retry:()=>setLabCatalog(null),selected:labSelected,toggle:code=>{setFeedback(null);setLabSelected(prev=>prev.includes(code)?prev.filter(x=>x!==code):[...prev,code]);},send:()=>sendLab()},
  img:{exam:imgExam,choose:x=>{setImgExam(x);setScrAnswers({});setScrOutcome("");setScrWhy("");if(!x)setImgQuestion("");},question:imgQuestion,setQuestion:setImgQuestion},
  // Another medicine starts from an empty form: a dose, route or duration written for the one before is never carried over.
  rx:{choose:changeMedicine}};
 // The page keeps the same place in the tree with and without an open form, so nothing written on it is lost when one opens.
 const page=children?.(desk)??null;
 if(!kind)return <>{page}{null}</>;

 async function submitNote(e:React.FormEvent){
  e.preventDefault();
  if(busy)return;
  if(!noteTitle.trim()||!subjective.trim()){setFeedback({ok:false,msg:fr?"Saisissez le titre et la partie subjective de la note.":"Enter the note title and the subjective section."});return;}
  const long=tooLong(fr?"fr":"en",fr?"Anamnèse":"History",subjective.trim(),4096);if(long){setFeedback({ok:false,msg:long});return;}
  setBusy(true);setFeedback(null);
  try{
   // The one note of this visit: the form's text replaces the page's, and is saved with the page's own protection against lost replies.
   note.set({title:noteTitle,history:subjective,examination:objective,assessment,plan,confidential},{save:false});
   const saved=await note.flush(),now=note.current();
   if(!saved||!now.noteId){
    if(now.phase==="conflict")setFeedback({ok:false,msg:fr?"Cette note a été modifiée ailleurs. Fermez ce formulaire et choisissez sur la page quel texte garder.":"This note was changed elsewhere. Close this form and choose on the page which text to keep."});
    else if(now.phase==="signed")setFeedback({ok:false,msg:fr?"Cette note est signée : elle ne change plus.":"This note is signed: it no longer changes."});
    else show(now.refusal?.kind==="refused"?{kind:"refused",status:now.refusal.status,code:now.refusal.code}:{kind:"unknown",status:now.refusal?.status??0});
    return;
   }
   onNoteSaved({id:now.noteId,status:"DRAFT",title:noteTitle.trim(),confidential});
   setFeedback({ok:true,msg:fr?"Note enregistrée comme brouillon dans le dossier du patient.":"Note saved as a draft in the patient's chart."});
  }finally{setBusy(false);}
 }

 async function submitDx(e:React.FormEvent){e.preventDefault();await recordDx();}
 /** Records the chosen diagnosis. true only when the service confirmed it. */
 async function recordDx():Promise<boolean>{
  if(busy||!dxCode.trim()||!dxDisplay.trim())return false;
  setBusy(true);setFeedback(null);
  // A code that is not on the hospital's list is asked about once; the doctor decides, and a second press records it. The edition is kept only for a code on the list.
  const code=dxCode.trim(),listed=await icd.check(code).catch(()=>null);
  if(listed==="off"&&unlisted!==code){
   setUnlisted(code);setBusy(false);
   setFeedback({ok:false,msg:fr?`Le code ${code} n’est pas dans la liste CIM-10 de l’hôpital. Vérifiez-le, ou enregistrez encore une fois pour le garder ainsi.`:`Code ${code} is not in the hospital’s ICD-10 list. Check it, or record once more to keep it as it is.`});
   return false;
  }
  const version=listed&&listed!=="off"?listed.version:null;
  const body={patientId:patient.patientId.toLowerCase(),codeSystem:"ICD-10",code,display:dxDisplay.trim(),certainty:dxCertainty,role:dxRole,...(version?{codeVersion:version}:{})};
  const intent="dx "+patient.encounterId+" "+JSON.stringify(body),commandId=intents.current.id(intent);
  try{
   const r=await bff<unknown>("diagnoses","POST","record/"+patient.encounterId.toLowerCase(),{body:{commandId,...body},idempotencyKey:commandId});
   intents.current.settle(intent,r.status);
   const o=fromResult(r,idFrom("diagnosisId"));
   if(o.kind!=="saved"){show(o);return false;}
   onDxSaved({diagnosisId:o.value,code:body.code,display:body.display,certainty:dxCertainty,role:dxRole,status:"ACTIVE"});
   setFeedback({ok:true,msg:fr?`Diagnostic ${body.code} enregistré.`:`Diagnosis ${body.code} recorded on this visit.`});
   // Recorded: the choice is empty again, so the same diagnosis is not sent a second time.
   setDxCode("");setDxDisplay("");setUnlisted("");
   return true;
  }finally{setBusy(false);}
 }

 /** The quantity shape of the prescribing contract; undefined when empty, null when invalid. */
 const quantity=(value:string,system:string,code:string)=>{const v=value.trim();if(!v&&!system&&!code)return undefined;
  return /^[0-9]{1,6}([.][0-9]{1,4})?$/.test(v)&&system.trim()&&code.trim()?{value:v,unitSystem:system.trim(),unitCode:code.trim()}:null;};
 /** Sends the prescription. Dose, route and frequency must be coded, and a quantity with its dispensing unit must be given, or the pharmacy could not
  * dispense it. The medicine service runs the allergy, interaction and dose checks. */
 async function submitRx(e:React.FormEvent){
  e.preventDefault();
  if(busy)return;
  setTried(true);
  // Every missing field is named in one go, and each is marked beside its box (launch test D6).
  const missing=missingFields(rx);
  if(missing.length){setFeedback({ok:false,msg:missingWords(missing,fr)});return;}
  // "1.000" is asked again before anything is sent: it would be kept as 1.
  const doseAsk=askClearNumber(rx.dose,fr),qtyAsk=askClearNumber(rx.qty,fr);
  if(doseAsk||qtyAsk){setFeedback({ok:false,msg:doseAsk?(fr?"Dose : ":"Dose: ")+doseAsk:(fr?"Quantité à délivrer : ":"Quantity to dispense: ")+qtyAsk});return;}
  const dose=quantity(rx.dose,rx.unitSystem,rx.unitCode),duration=quantity(rx.duration,rx.durationSystem,rx.durationUnit);
  // The pharmacy dispenses a quantity: without one the order never reaches its queue. It is counted as
  // the medicine is sold (UNIT, filled in by itself); the unit of the dose (mg, tablet) never becomes the unit to hand over: neither stock nor price is counted in it.
  if(dispenseUnitNeeded(rx.unitCode,rx.qtyUnit)){
   setFeedback({ok:false,msg:fr?"Choisissez l’unité à délivrer : ce que la pharmacie remet (unité telle que vendue : boîte, flacon), pas l’unité de dose.":"Choose the dispensing unit: what the pharmacy hands over (unit as sold: box, bottle), not the dose unit."});return;
  }
  const dispense=quantity(rx.qty,rx.qtySystem||rx.unitSystem,rx.qtyUnit||rx.unitCode);
  if(!dispense||!rx.qty.trim()||!rx.entry||!/^[1-9][0-9]*$/.test(rx.version)||!dose||duration===null||![rx.routeSystem,rx.routeCode,rx.freqSystem,rx.freqCode].every(x=>x.trim())||!rx.indication.trim()){
   setFeedback({ok:false,msg:fr?"Complétez les champs obligatoires de la prescription.":"Complete the required prescription fields."});return;
  }
  const bodyWeight=kg&&weight.trim()?quantity(weight.replace(",","."),kg.system,kg.code):undefined;
  if(bodyWeight===null){setFeedback({ok:false,msg:fr?"Le poids doit être un nombre en kilogrammes, par exemple 9.5.":"The weight must be a number in kilograms, for example 9.5."});return;}
  // Every answer the prescriber still owes is asked in one go, each beside its box (launch test D6). None is ever given on their behalf.
  const asks:string[]=[];
  if(!allergyRead.ready)asks.push(fr?"Lisez les allergies du patient et cochez que vous les avez lues avant d’envoyer.":"Read the patient's allergies and tick that you read them before sending.");
  if(unknownAsk.length&&!unknownTicked&&unsent.current)asks.push(notSentText("inputs_unknown",fr));
  if(matchAsk.length&&matchRequired&&unsent.current&&!matchReasonReady(matchWhy))asks.push(notSentText("allergy_match_reason_required",fr));
  if(ixAsk&&!ixTicked)asks.push(fr?"Cochez « J’ai vérifié les interactions avec les autres médicaments du patient », puis envoyez.":"Tick \"I checked the interactions with the patient's other medicines\", then send.");
  // The reason and the instructions are kept as one line of 390 characters: a longer one is refused, so that no instruction is lost.
  const indicationText=rx.indication.trim()+(rx.notes.trim()?" — "+rx.notes.trim():"");
  const long=tooLong(fr?"fr":"en",fr?"Indication + instructions":"Indication + notes",indicationText,390);if(long){setFeedback({ok:false,msg:long});return;}
  const order={patientId:patient.patientId.toLowerCase(),encounterId:patient.encounterId.toLowerCase(),formularyEntryId:rx.entry,formularyVersion:Number(rx.version),priority:rx.priority,
   dose,route:{system:rx.routeSystem.trim(),code:rx.routeCode.trim()},frequency:{system:rx.freqSystem.trim(),code:rx.freqCode.trim()},asNeeded:rx.asNeeded,...(patient.inBed&&rx.takeHome?{category:"DISCHARGE"}:{}),
   ...(duration?{duration}:{}),...(bodyWeight?{weight:bodyWeight}:{}),dispenseQuantity:dispense,indicationText};
  const intent="rx "+JSON.stringify(order),commandId=intents.current.id(intent);
  // A reason answers one draft only: when the prescription was changed, it is a new one and the check asks again.
  const same=unsent.current?.intent===intent;
  if(same&&stopAsk&&!(stopAsk.of==="interaction_override"?ixWhy:ruleWhy))asks.push(notSentText(stopAsk.of,fr));
  // While an answer is missing nothing is signed. For a patient with recorded allergies the draft is still written at this first press, so that the
  // service compares the medicine with them and the match is shown at once (launch test D3); with none recorded there is nothing to compare, and
  // nothing is written yet. A draft already written for these same entries is not written twice.
  if(asks.length&&(same||!patient.allergies.length)){setFeedback({ok:false,msg:asks.join(" ")});return;}
  setBusy(true);setFeedback(null);
  try{
   let o:Outcome<{orderId:string;status:string}>;
   if(unsent.current?.intent===intent)o={kind:"saved",value:{orderId:unsent.current.orderId,status:"DRAFT"}};
   else{
    const r=await medicationCall<unknown>("POST","draft",{commandId,...order});
    intents.current.settle(intent,r.status);
    o=fromResult(r,b=>{const id=idFrom("orderId")(b);return id?{orderId:id,status:typeof b.status==="string"?b.status:""}:null;});
   }
   // invalid_order: the value is on the published list, but the hospital's active medicine rules do not name it yet. "Check the entries" would send the prescriber looking for a mistake that is not theirs.
   if(o.kind==="refused"&&o.code==="invalid_order"){setFeedback({ok:false,msg:fr?"Les règles de médicaments de l’hôpital n’acceptent pas encore cette fréquence, cette unité ou cette voie. Rien n’a été enregistré. Choisissez-en une autre, ou demandez au responsable des listes de l’hôpital de l’ajouter aux règles.":"The hospital's medicine rules do not accept this frequency, unit or route yet. Nothing was saved. Choose another one, or ask the person who keeps the hospital's lists to add it to the rules."});return;}
   if(o.kind!=="saved"){show(o);return;}
   // One action: the saved draft is authorised straight away, so the pharmacy sees it. The service still decides (allergy, dose rules, interactions).
   // "answers_missing": the draft is written and read, never signed; the signing waits for the prescriber's answers.
   const sent:Awaited<ReturnType<typeof sendToPharmacy>>=asks.length?{sent:false,reason:"answers_missing"}:await sendToPharmacy(medicationCall,o.value.orderId,intents.current.id("rxsend "+o.value.orderId),allergyRead.digest,ixTicked,
    {acceptedUnknown:unknownTicked?unknownAsk:[],newId:uuidV4,allergyMatchReason:matchReasonReady(matchWhy)?matchWhy:"",ruleReason:same?ruleWhy:"",interactionReason:same?ixWhy:""});
   const missing=!sent.sent&&sent.reason==="inputs_unknown"?sent.unknown??[]:[];
   const waiting=!sent.sent&&["interaction_not_acknowledged","inputs_unknown","allergy_match_reason_required","answers_missing"].includes(sent.reason)||!sent.sent&&!!sent.reasons?.length;
   const matched=!sent.sent&&sent.reason==="allergy_match_reason_required"?sent.matches??[]:[];
   setUnknownAsk(missing);setUnknownTicked(false);
   if(matched.length)setMatchAsk(matched);else if(!waiting){setMatchAsk([]);setMatchWhy("");}
   // The allergies stay ticked while only another tick is missing; otherwise the next prescription asks both again.
   if(waiting){if(!sent.sent&&sent.reason==="interaction_not_acknowledged")setIxAsk(true);}else{setAllergyTurn(n=>n+1);setIxTicked(false);}
   // The medicine's name and the review flag are the service's: read back, never composed here.
   const d=await medicationCall<Record<string,unknown>>("GET","detail/"+o.value.orderId);
   const stopped=!sent.sent&&sent.reasons?.length&&(sent.reason==="rule_reason_needed"||sent.reason==="interaction_override")?{of:sent.reason,reasons:sent.reasons,findings:sent.reason==="rule_reason_needed"&&d.ok?stopFindings(d.data):[]} as const:null;
   const text=(k:string)=>d.ok&&typeof d.data?.[k]==="string"?d.data[k] as string:"";
   // The answer to the signature can be lost although it was recorded: what the service holds decides. While it is still a draft, or could not be
   // read, the next press goes on with this prescription instead of writing the same medicine a second time.
   const went=sent.sent||text("status")==="AUTHORIZED";
   // What the service found when it compared this medicine with the recorded allergies is shown whatever else is still asked.
   const seen=!went&&d.ok&&Array.isArray(d.data?.allergyMatches)?d.data.allergyMatches as AllergyMatch[]:[],whyAsked=d.ok&&d.data?.allergyMatchReasonRequired===true;
   if(seen.length){setMatchAsk(seen);setMatchWhyFree(!whyAsked);}
   unsent.current=!went&&(waiting||draftStillOpen(d.ok?d.data:null))?{intent,orderId:o.value.orderId}:null;
   setStopAsk(went?null:stopped);if(went||!waiting||!same){setRuleWhy("");setIxWhy("");}else if(stopped?.of==="rule_reason_needed")setRuleWhy("");else if(stopped)setIxWhy("");
   onRxSaved({orderId:o.value.orderId,medication:text("medicationDisplay"),doseLine:`${dose.value} ${dose.unitCode} · ${routeWords(order.route.code,locale)} · ${frequencyWords(order.frequency.code,locale)}`,status:text("status")||(went?"AUTHORIZED":o.value.status),priority:rx.priority,
    openStop:false,reviewRequired:d.ok&&d.data?.reviewRequired===true,updatedAt:new Date().toISOString()});
   announceQueueChanged(); // this tab and other open billing tabs
   // Not sent: what is still asked stays marked beside its box.
   setTried(!went);
   // Sent: the form is empty again, so a second press never prescribes the same medicine twice and the next medicine can be chosen at once.
   // When it was not sent, everything written stays for the next press.
   if(went){setRx(EMPTY_RX);setRxName({entry:"",name:""});setBoxes(NO_BOXES);setBoxProblem("");setCount({singles:"",typed:false});}
   const owed=!sent.sent&&sent.reason==="answers_missing"?[...asks,...(seen.length&&whyAsked&&!matchReasonReady(matchWhy)?[notSentText("allergy_match_reason_required",fr)]:[])].join(" "):"";
   setFeedback(sent.sent||went?{ok:true,msg:fr?"Prescription envoyée à la pharmacie.":"Prescription sent to the pharmacy."}:{ok:false,msg:owed||notSentText(sent.reason,fr)});
  }finally{setBusy(false);}
 }

 async function submitLab(e:React.FormEvent){e.preventDefault();await sendLab();}
 /** Sends the ticked tests to the laboratory. true only when the service confirmed the order. */
 async function sendLab():Promise<boolean>{
  if(busy)return false;
  if(!labSelected.length){setFeedback({ok:false,msg:fr?"Choisissez au moins une analyse.":"Choose at least one test."});return false;}
  const labReason=orderReason(labIndication,labPaper,300);// the laboratory takes 300 characters
  if(labReason===null){setFeedback({ok:false,msg:fr?"L’indication clinique est trop longue (300 caractères). Raccourcissez-la.":"The clinical indication is too long (300 characters). Shorten it."});return false;}
  setBusy(true);setFeedback(null);
  const order={patientId:patient.patientId.toLowerCase(),encounterId:patient.encounterId.toLowerCase(),priority:labPriority,tests:[...labSelected],
   ...(labReason?{indication:labReason}:{}),...(labFasting?{collectionConstraints:fr?"À jeun":"Fasting"}:{})};
  const intent="lab "+JSON.stringify(order),commandId=intents.current.id(intent);
  try{
   const r=await bff<unknown>("lab","POST","orders",{body:{commandId,...order},idempotencyKey:commandId});
   intents.current.settle(intent,r.status);
   const o=fromResult(r,idFrom("id"));
   if(o.kind!=="saved"){show(o);return false;}
   // A new order is REQUESTED; specimens exist only once the laboratory accepts it.
   onLabSaved({orderId:o.value,status:"REQUESTED",priority:labPriority,tests:order.tests,specimenStatus:null,requestedAt:new Date().toISOString()});
   announceQueueChanged(); // this tab and other open billing tabs
   setFeedback({ok:true,msg:fr?"Demande d’analyses envoyée au laboratoire.":"Laboratory order sent to the laboratory."});
   // Sent: the ticks and the words of this order are cleared, so the next order never repeats them.
   setLabSelected([]);setLabIndication("");setLabPaper("");setLabFasting(false);setLabPriority("ROUTINE");
   return true;
  }finally{setBusy(false);}
 }

 /** Sends the imaging request. The examination must be one the hospital offers, and every safety screening question of its protocol must be answered
  * before it leaves. */
 async function submitImg(e:React.FormEvent){
  e.preventDefault();
  if(busy)return;
  setTried(true);
  if(!imgExam){setFeedback({ok:false,msg:fr?"Choisissez un examen proposé par l’hôpital.":"Choose an examination offered by the hospital."});return;}
  const question=orderReason(imgQuestion,imgPaper,1000);
  if(question===null){setFeedback({ok:false,msg:fr?"La question clinique est trop longue (1000 caractères). Raccourcissez-la.":"The clinical question is too long (1000 characters). Shorten it."});return;}
  const protocol=Array.isArray(protocols)?protocols.find(p=>p.configKey===imgExam.exam.modalityCode):undefined;
  const questions=protocol?protocolQuestions(protocol.content,locale):[];
  if(!protocol||!imgQuestion.trim()||questions.some(q=>!(scrAnswers[q.code]??"").trim())||!(SCREEN_OUTCOMES as readonly string[]).includes(scrOutcome)){
   setFeedback({ok:false,msg:notSavedMessage({kind:"refused",status:422,code:"screening_incomplete"},locale)});return;
  }
  const askWhy=needsPregnancyReason(questions,scrAnswers,scrOutcome);
  if(askWhy&&scrWhy.trim().length<3){setFeedback({ok:false,msg:fr?"La patiente est ou pourrait être enceinte : écrivez pourquoi l’examen est autorisé, ou choisissez un autre résultat.":"The patient is or may be pregnant: write why the examination may go ahead, or choose another result."});return;}
  setBusy(true);setFeedback(null);
  const request={patientId:patient.patientId.toLowerCase(),encounterId:patient.encounterId.toLowerCase(),procedureSystem:"LOCAL",procedureCode:imgExam.exam.refCode,procedureDisplay:imgExam.display.slice(0,200),
   modalityCode:imgExam.exam.modalityCode,priority:imgPriority,indication:question,contrastRequired:imgContrast,screeningOutcome:scrOutcome,
   screeningAnswers:Object.fromEntries(questions.map(q=>[q.code,(scrAnswers[q.code]??"").trim()])),...(askWhy?{screeningConfirmReason:scrWhy.trim()}:{})};
  const intent="img "+JSON.stringify(request),commandId=intents.current.id(intent);
  try{
   const r=await imaging<unknown>("POST","requests",{commandId,...request});
   intents.current.settle(intent,r.status);
   const o=fromResult(r,idFrom("requestId"));
   if(o.kind!=="saved"){show(o);return;}
   // The accession number and the states are the service's: read back, never made up here.
   const d=await imaging<Record<string,unknown>>("GET","requests/"+o.value);
   const read=(k:string)=>d.ok&&typeof d.data?.[k]==="string"?d.data[k] as string:"";
   onImgSaved({requestId:o.value,accessionNumber:read("accessionNumber"),procedureDisplay:request.procedureDisplay,modalityCode:imgExam.exam.modalityCode,priority:imgPriority,lifecycleState:read("lifecycleState"),screeningState:read("screeningState")});
   announceQueueChanged(); // this tab and other open billing tabs
   setImgExam(null);setImgQuestion("");setImgPaper("");setImgContrast(false);setImgPriority("ROUTINE");setScrAnswers({});setScrOutcome("");setScrWhy("");setTried(false);
   setFeedback({ok:true,msg:scrOutcome==="CLEARED"?(fr?"Demande d’imagerie envoyée à la radiologie.":"Imaging request sent to radiology.")
    :(fr?"Demande d’imagerie envoyée ; la sécurité doit être revue avant la programmation.":"Imaging request sent; the safety screening must be reviewed before it can be scheduled.")});
  }finally{setBusy(false);}
 }

 const titles:Record<Exclude<DrawerKind,null>,{en:string;fr:string;icon:typeof FilePlus2}>={
  vitals:{en:"Record vitals",fr:"Saisir les constantes",icon:HeartPulse},
  note:{en:"Write SOAP Consultation Note",fr:"Rédiger une note SOAP",icon:FilePlus2},
  dx:{en:"Record ICD-10 Diagnosis",fr:"Enregistrer un diagnostic CIM-10",icon:Stethoscope},
  rx:{en:"Prescribe Medication (Rx)",fr:"Prescrire un médicament",icon:Pill},
  lab:{en:"Order Laboratory Panel",fr:"Prescrire un bilan biologique",icon:TestTube2},
  img:{en:"Order Diagnostic Imaging",fr:"Demander une imagerie médicale",icon:ScanLine},
  print:{en:"Official Patient Document & Print",fr:"Document officiel patient & Impression",icon:Printer},
 };
 // A regular medicine for a patient in a bed: its first dose waits for a round unless the prescriber says now. An as-needed or a take-home medicine has no round.
 const firstDose=patient.inBed===true&&!rx.asNeeded&&!rx.takeHome;
 // After a press on "send": what is missing, said beside its own box.
 const rxMissing:RxField[]=kind==="rx"&&tried?missingFields(rx):[];
 const rxAsk=(k:RxField)=>rxMissing.includes(k)?fieldWords(k,fr).ask:undefined;
 const rxErr=(text:string|undefined|false,of:string)=>text?<span className={"field-error "+rxLine.err} role="alert" data-rx-missing={of}>{text}</span>:null;
 const tickIt=fr?"Cochez cette ligne pour poursuivre.":"Tick this line to go on.";
 const packed=inSingles?packsFor(count.singles.trim(),rx.formulation):null;
 const HeaderIcon=titles[kind].icon;

 // Behaviour from the shared InFrontDialog (native modal: page behind inert, Tab contained, Escape and unsaved-input guard,
 // focus returned); the look is flat and token-only (consultation-overview.css, UI rules 4.1 and 4.2).
 return <>{page}<InFrontDialog host open onClose={()=>onClose()} title={fr?titles[kind].fr:titles[kind].en} lang={locale} busy={busy} saved={feedback?.ok===true}>{({requestClose,bar})=>
 <div className="cvw-drawer-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)requestClose("backdrop");}}>
  <aside className="cvw-drawer" aria-label={fr?titles[kind].fr:titles[kind].en} data-clinical-drawer={kind}>
   <header className="cvw-drawer-head">
    <div>
     <h2><HeaderIcon size={20} aria-hidden="true"/>{fr?titles[kind].fr:titles[kind].en}</h2>
     <p className="cvw-drawer-sub">{patient.name} · <BedMark/>{patient.wardBed} {`· ${fr?"Allergies :":"Allergies:"} ${patient.allergies.join(", ")||patient.allergyGap||(fr?"aucune connue":"none known")}`}</p>
    </div>
    <button type="button" className="cvw-drawer-close" onClick={()=>requestClose("close")} aria-label={fr?"Fermer":"Close"}><X size={20}/></button>
   </header>

   <div className="cvw-drawer-body">
    {feedback&&<div ref={answer} className={feedback.ok?"cvw-drawer-ok":"cvw-drawer-err"} role="status">
     {feedback.ok?<CheckCircle2 aria-hidden="true"/>:<AlertTriangle aria-hidden="true"/>}<span>{feedback.msg}</span>
    </div>}

    {/* The same vitals form as the bedside screen, opened in front of the chart at once: the visit loads behind the fields. */}
    {kind==="vitals"&&<ObservationCapture embedded={{patient:patient.patientId,encounter:patient.encounterId,lang:locale,onRecorded:onVitalsSaved}}/>}

    {kind==="note"&&<form className="cvw-form" onSubmit={submitNote}>
     {!noteSeeded&&<p role="status">{fr?"Lecture de votre note…":"Reading your note…"}</p>}
     <fieldset className="cvw-form cvw-form-plain" disabled={!noteSeeded}>
     <label>{fr?"Titre de la note":"Note title"}<input type="text" value={noteTitle} maxLength={160} onChange={e=>setNoteTitle(e.target.value)} placeholder={fr?"Note de consultation clinique":"Clinical Consultation Note"} required/></label>
     <PaperSheetLine lang={fr?"fr":"en"} disabled={busy||!noteSeeded} onAdd={line=>setSubjective(v=>withPaperLine(v,line))}/>
     <label>{fr?"Anamnèse — part des réponses du triage":"History — starts from the triage answers"}<textarea rows={3} value={subjective} maxLength={4096} onChange={e=>setSubjective(e.target.value)} placeholder={fr?"Symptômes rapportés, durée, évolution…":"Reported symptoms, onset, severity…"} required/></label>
     <label>{fr?"Objectif (Examen clinique & constantes)":"Objective (Physical exam & key vitals)"}<textarea rows={3} value={objective} maxLength={4096} onChange={e=>setObjective(e.target.value)} placeholder={fr?"Auscultation, abdomen, examen neurologique…":"Cardiopulmonary exam, abdominal findings, vitals review…"}/></label>
     <label>{fr?"Évaluation (Hypothèses & synthèse)":"Assessment (Clinical impression)"}<textarea rows={2} value={assessment} maxLength={4096} onChange={e=>setAssessment(e.target.value)} placeholder={fr?"Synthèse diagnostique et gravité…":"Working diagnosis & severity assessment…"}/></label>
     <label>{fr?"Conduite à tenir et conseils au patient":"Plan and advice to the patient"}<textarea rows={3} value={plan} maxLength={4096} onChange={e=>setPlan(e.target.value)} placeholder={fr?"Traitement prescrit, surveillance, consignes de retour…":"Orders, medications, discharge or admission plan…"}/></label>
     <label className="cvw-check"><input type="checkbox" checked={confidential} onChange={e=>setConfidential(e.target.checked)}/>{fr?"Marquer comme note confidentielle (accès restreint)":"Mark as confidential clinical note (restricted access)"}</label>
     </fieldset>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy||!noteSeeded}><FilePlus2 size={18} aria-hidden="true"/>{busy?(fr?"Enregistrement…":"Saving…"):(fr?"Enregistrer la note SOAP":"Save SOAP Note")}</button>
     </div>
    </form>}

    {kind==="dx"&&<form className="cvw-form" onSubmit={submitDx}>
     <label>{icd.source==="full"?(fr?"Rechercher un diagnostic (CIM-10)":"Search diagnosis (ICD-10)"):fr?"Diagnostics courants (liste courte)":"Common diagnoses (short list)"}
      <input type="search" maxLength={100} value={dxSearch} onChange={e=>{setDxSearch(e.target.value);icd.find(e.target.value);}} placeholder={fr?"Ex: Paludisme, I10, Diabète, Pneumonie…":"e.g. Malaria, I10, Diabetes, Pneumonia…"}/>
     </label>
     <div className="cvw-preset-list" role="group" aria-label={fr?"Diagnostics proposés":"Diagnoses offered"}>
      {typeof icd.rows==="string"?<p className="cvw-tile-meta" role="status">{icd.rows==="reading"?(fr?"Lecture de la liste…":"Reading the list…"):fr?"La liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"The list could not be read. This does not mean it is empty."}</p>:icd.rows.map(item=><button key={item.code} type="button" aria-pressed={dxCode===item.code} className={dxCode===item.code?"cvw-preset cvw-preset-active":"cvw-preset"} onClick={()=>{setDxCode(item.code);setDxDisplay(fr?item.fr:item.en);}}>
       <code>{item.code}</code><span>{fr?item.fr:item.en}</span>
      </button>)}
     </div>
     <p className="cvw-tile-meta" data-dx-source={icd.source}>{icd10Words(icd,fr)}</p>
     <div className="cvw-form-row">
      <label>{fr?"Code CIM-10":"ICD-10 Code"}<input type="text" value={dxCode} onChange={e=>setDxCode(e.target.value)} required/></label>
      <label>{fr?"Certitude":"Certainty"}<select value={dxCertainty} onChange={e=>setDxCertainty(e.target.value)}>
       <option value="CONFIRMED">{fr?"Confirmé":"Confirmed"}</option>
       <option value="PROVISIONAL">{fr?"Hypothèse principale (provisoire)":"Working (provisional)"}</option>
       <option value="SUSPECTED">{fr?"Différentiel (suspecté)":"Differential (suspected)"}</option>
      </select></label>
      <label>{fr?"Rôle":"Role"}<select value={dxRole} onChange={e=>setDxRole(e.target.value)}>
       <option value="PRIMARY">{fr?"Principal":"Primary"}</option>
       <option value="SECONDARY">{fr?"Associé":"Secondary"}</option>
       <option value="COMPLICATION">{fr?"Complication":"Complication"}</option>
      </select></label>
     </div>
     <label>{fr?"Libellé clinique":"Clinical diagnosis display"}<input type="text" value={dxDisplay} onChange={e=>setDxDisplay(e.target.value)} required/></label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}><Stethoscope size={18} aria-hidden="true"/>{busy?(fr?"Enregistrement…":"Recording…"):(fr?"Enregistrer le diagnostic":"Record Diagnosis")}</button>
     </div>
    </form>}

    {kind==="rx"&&<form className="cvw-form" noValidate onSubmit={submitRx}>
     {/* Owner's drug-allergy guard box. It says what is true today: the medicine is compared by name and family only, so the prescriber checks it. */}
     {/* The real match, said by the medicine service for this medicine, in the one critical alert, at the top (launch test D3). Gone with the medicine. */}
     {matchAsk.length>0&&<CriticalAlerts label={fr?"Allergie au médicament choisi":"Allergy to the chosen medicine"}><CriticalAlert id="rx-allergy-match" title={fr?"Ce médicament correspond à une allergie enregistrée":"This medicine matches a recorded allergy"} detail={matchLines(matchAsk,fr).join(" ; ")}/></CriticalAlerts>}
     <AllergyMatchNotice id="cvw-rx-match" plain matches={matchAsk} lang={locale} reason={matchWhy} onReason={setMatchWhy} required={matchRequired} error={tried&&matchRequired&&!matchReasonReady(matchWhy)?(fr?"Écrivez pourquoi vous le prescrivez quand même.":"Write why you prescribe it anyway."):undefined}/>
     {patient.allergies.length>0&&<div className="cvw-allergy-stop" role="note"><ShieldAlert size={20} aria-hidden="true"/><div><strong>{fr?"Contrôle Allergie–Médicament":"Drug–Allergy Safety Guard"}</strong><p>{fr?"Allergies documentées":"Documented allergies"}: {patient.allergies.join(", ")}. {fr?"Comparez-les vous-même au médicament : le système compare seulement les noms et les familles.":"Compare them with the medicine yourself: the system compares names and families only."}</p></div></div>}
     {patient.allergies.length===0&&patient.allergyGap&&noneKnownFor!==patient.patientId&&<div className="cvw-allergy-stop" role="note"><ShieldAlert size={20} aria-hidden="true"/><div><strong>{fr?"Contrôle Allergie–Médicament":"Drug–Allergy Safety Guard"}</strong><p>{patient.allergyGap}</p></div></div>}
     <AllergyReading id="cvw-rx-al" patientId={patient.patientId} lang={locale} matches={matchAsk} reloadKey={allergyTurn} onChoice={setAllergyRead} onRecorded={()=>setNoneKnownFor(patient.patientId)}/>
     {rxErr(tried&&!allergyRead.ready&&(fr?"Lisez les allergies ci-dessus et cochez leur ligne.":"Read the allergies above and tick their line."),"allergies")}
     {/* The medicine picked on the page is not asked for again; "Change" brings the search back. */}
     {rx.entry&&rxName.entry===rx.entry?<div className="cv1-dx" data-rx-chosen=""><Pill size={18} aria-hidden="true"/><strong className="cv1-line-name">{rxName.name}</strong>{strength&&<span className={rxLine.strength} data-rx-strength="">{strength.words}</span>}<button type="button" className="cvw-secondary" onClick={()=>changeMedicine("","","","")}><PenLine size={18} aria-hidden="true"/>{fr?"Changer":"Change"}</button></div>
     :<FormularyPicker id="cvw-rx-f" lang={locale} placeholder={fr?"Rechercher des médicaments…":"Search medicines…"} required entry={rx.entry} version={rx.version} error={rxAsk("medicine")} onChange={(entry,version,formulation="",name="")=>changeMedicine(entry,version,formulation,name)}/>}
     {strength&&<DayDoseBoxes id="cvw-rx-day" lang={locale} one={strength.words} values={boxes} problem={boxProblem} times={dayBoxes(boxes).times} onChange={writeBoxes}/>}
     <div className="cvw-form-row">
      <label>{fr?"Dose":"Dose"} <span aria-hidden="true">*</span><input type="text" inputMode="decimal" required aria-required="true" aria-invalid={tried&&(!/^[0-9]{1,6}([.][0-9]{1,4})?$/.test(rx.dose.trim())||!!askClearNumber(rx.dose,fr))||undefined} value={rx.dose} maxLength={12} onChange={e=>setRxField("dose")(e.target.value)}/>{rxErr(rxAsk("dose"),"dose")}</label>
     </div>
     <TerminologyPicker kind="unit" id="cvw-rx-u" lang={locale} required systemLabel={fr?"Système d’unité":"Unit system"} codeLabel={fr?"Unité":"Unit"} system={rx.unitSystem} code={rx.unitCode} preset={strength?.codes} error={rxAsk("unit")} onList={tellList("unit")} onChange={(sys,c)=>setRx(x=>{
      // The strength of the medicine ("500 mg") is written as the dose together with its own unit, never without it; when the unit is changed to
      // another one, that number goes: 500 was milligrams, not tablets (launch test D5).
      const of=strength?.codes??[],was=of.includes(x.unitCode.toUpperCase()),now=of.includes(c.toUpperCase());
      return {...x,unitSystem:sys,unitCode:c,dose:strength&&now&&x.dose===""?strength.value:strength&&was&&!now&&x.dose===strength.value?"":x.dose};})}/>
     <RoutePicker id="cvw-rx-r" lang={locale} entry={rx.entry} version={rx.version} invalid={tried} prefill error={rxAsk("route")} system={rx.routeSystem} code={rx.routeCode} onChange={(sys,c)=>setRx(x=>({...x,routeSystem:sys,routeCode:c}))} onWeightUnits={setWeightUnits}/>
     <label>{fr?"Poids (kg)":"Weight (kg)"}<input type="text" inputMode="decimal" value={weight} maxLength={8} disabled={!kg} aria-describedby="cvw-rx-kg" onChange={e=>setWeightTyped({of:patient.patientId,value:e.target.value})}/></label>
     <small id="cvw-rx-kg">{patient.weight?(fr?`Dernier poids mesuré : ${patient.weight.value} ${patient.weight.unit}, ${patient.weight.at}. Corrigez-le s’il a changé.`:`Last weight measured: ${patient.weight.value} ${patient.weight.unit}, ${patient.weight.at}. Correct it if it has changed.`)
      :patient.weightUnread?(fr?"Le poids n’a pas pu être lu. Pesez le patient ou saisissez son poids actuel.":"The weight could not be read. Weigh the patient, or type the current weight.")
      :(fr?"Aucun poids enregistré. Pesez le patient, surtout un enfant.":"No weight recorded. Weigh the patient, above all a child.")}{rx.entry&&!kg&&(fr?" Les règles de dose de l’hôpital n’acceptent pas encore de poids : il n’est pas envoyé avec l’ordonnance.":" The hospital's dose rules do not accept a weight yet: it is not sent with the prescription.")}</small>
     <TerminologyPicker kind="frequency" id="cvw-rx-q" lang={locale} required systemLabel={fr?"Système de fréquence":"Frequency system"} codeLabel={fr?"Fréquence":"Frequency"} system={rx.freqSystem} code={rx.freqCode} error={rxAsk("frequency")} onList={tellList("freq")} onChange={(sys,c)=>setRx(x=>({...x,freqSystem:sys,freqCode:c}))}/>
     {firstDose&&<FirstDoseChoice id="cvw-rx-first" lang={locale} frequency={rx.freqCode} priority={rx.priority} onPriority={setRxField("priority")}/>}
     <div className="cvw-form-row">
      <label>{fr?"Durée":"Duration"}<input type="text" inputMode="decimal" value={rx.duration} maxLength={12} aria-invalid={rxMissing.includes("duration")||undefined} onChange={e=>{const v=e.target.value;setRx(x=>{
       // A number of days is what is nearly always meant: "days" is written with the first figure when the hospital's list holds it, and goes with the last one.
       if(!v.trim())return {...x,duration:v,durationSystem:"",durationUnit:""};
       const day=x.durationUnit===""?heldCode(rxLists.days.codes,["D","DAY","DAYS"]):"";
       return day?{...x,duration:v,durationSystem:rxLists.days.system,durationUnit:day}:{...x,duration:v};});}}/>{rxErr(rxAsk("duration"),"duration")}</label>
      <label className="cvw-check"><input type="checkbox" checked={rx.asNeeded} onChange={e=>setRxField("asNeeded")(e.target.checked)}/>{fr?"Si besoin":"As needed"}</label>
      {patient.inBed&&<label className="cvw-check"><input type="checkbox" checked={rx.takeHome} onChange={e=>setRx(x=>({...x,takeHome:e.target.checked}))}/>{fr?"Pour la maison (pas pour la tournée du service)":"To take home (not for the ward round)"}</label>}
     </div>
     <TerminologyPicker kind="duration" id="cvw-rx-d" lang={locale} systemLabel={fr?"Système d’unité de durée":"Duration unit system"} codeLabel={fr?"Unité de durée":"Duration unit"} system={rx.durationSystem} code={rx.durationUnit} error={rxAsk("durationUnit")} onList={tellList("days")} onChange={(sys,c)=>setRx(x=>({...x,durationSystem:sys,durationUnit:c}))}/>
     <div className="cvw-form-row">
      {/* A medicine sold in boxes is asked in tablets; the boxes are worked out and it is boxes that are sent (launch test D4). */}
      {inSingles?<label>{fr?"Quantité à remettre, comptée à l’unité (comprimés, gélules, ampoules)":"Quantity to hand over, counted one by one (tablets, capsules, ampoules)"} <span aria-hidden="true">*</span><input id="cvw-rx-qty" type="text" inputMode="numeric" required aria-required="true" aria-invalid={rxMissing.includes("quantity")||undefined} aria-describedby="cvw-rx-packs" value={count.singles} maxLength={6} onChange={e=>writeSingles(e.target.value)}/>{rxErr(rxAsk("quantity"),"quantity")}</label>
      :<label>{(rx.qtyUnit===""||rx.qtyUnit===PACK_UNIT)&&packFieldLabel(rx.formulation,locale)||(fr?"Quantité à délivrer":"Quantity to dispense")} <span aria-hidden="true">*</span><input id="cvw-rx-qty" type="text" inputMode="decimal" required aria-required="true" aria-invalid={tried&&(!/^[0-9]{1,6}([.][0-9]{1,4})?$/.test(rx.qty.trim())||!!askClearNumber(rx.qty,fr))||undefined} aria-describedby="cvw-rx-packs" value={rx.qty} maxLength={12} onChange={e=>{setCount({singles:"",typed:e.target.value.trim()!==""});setRxField("qty")(e.target.value);}}/>{rxErr(rxAsk("quantity"),"quantity")}</label>}
     </div>
     {inSingles?<div data-rx-packs="" style={{display:"grid",gap:"var(--space-2)",justifyItems:"start"}}>
       <p id="cvw-rx-packs" role="status" className={rxLine.worked}>{(!count.typed&&needed!==null?(fr?`Calculé (dose × prises par jour × jours) : ${needed}. `:`Worked out (dose × times a day × days): ${needed}. `):"")
        +(packed?(fr?"La pharmacie remet ":"The pharmacy hands over ")+quantityInPacks(String(packed.packs),rx.formulation,locale)+".":(fr?"Les boîtes sont calculées à partir de ce nombre.":"The boxes are worked out from this number."))}</p>
       {count.typed&&needed!==null&&count.singles.trim()!==String(needed)&&<button type="button" className="cvw-secondary" onClick={()=>setCount({singles:"",typed:false})}><RefreshCw size={18} aria-hidden="true"/>{fr?`Écrire ${needed} (dose × prises par jour × jours)`:`Write ${needed} (dose × times a day × days)`}</button>}
      </div>
      :<PackQuantity id="cvw-rx-packs" quantity={rx.qty} unit={rx.qtyUnit} formulation={rx.formulation} lang={locale} onChange={v=>{setCount({singles:"",typed:true});setRxField("qty")(v);}}/>}
     <TerminologyPicker kind="unit" id="cvw-rx-n" lang={locale} preset={PACK_UNIT} systemLabel={fr?"Système d’unité à délivrer":"Dispensing unit system"} codeLabel={fr?"Unité à délivrer (ce que la pharmacie remet)":"Dispensing unit (what the pharmacy hands over)"} system={rx.qtySystem} code={rx.qtyUnit} error={rxAsk("dispenseUnit")} onChange={(sys,c)=>setRx(x=>({...x,qtySystem:sys,qtyUnit:c}))}/>
     <div className="cvw-sig-box" aria-live="polite"><strong>{fr?"Posologie lisible (Sig)":"Live Patient Sig Preview"}:</strong> {sigPreview||(fr?"Complétez dose, unité, voie et fréquence pour voir la posologie.":"Complete dose, unit, route and frequency to see the instructions.")}
      {/* Said before the signature and never a stop; a single dose needs no duration. */}
      {sigPreview&&!rx.duration.trim()&&!/^(STAT|ONCE)$/i.test(rx.freqCode)&&<p data-no-duration=""><strong>{fr?"Sans durée : jusqu’à l’arrêt par le médecin.":"No duration: until the doctor stops it."}</strong></p>}</div>
     <label>{fr?"Indication":"Indication"} <span aria-hidden="true">*</span><input type="text" required aria-required="true" aria-invalid={tried&&!rx.indication.trim()||undefined} value={rx.indication} maxLength={390} onChange={e=>setRxField("indication")(e.target.value)}/>{rxErr(rxAsk("indication"),"indication")}</label>
     {/* The diagnoses this visit already holds: one press writes one here. Never written without that press. */}
     {!rx.indication.trim()&&!!patient.activeDx?.length&&<div className="cvw-form-row" data-rx-reasons="">{patient.activeDx.slice(0,3).map(d=><button key={d.code} type="button" className="cvw-secondary" onClick={()=>setRxField("indication")(d.display.slice(0,390))}><Plus size={18} aria-hidden="true"/>{d.display}</button>)}</div>}
     <MoreDetails lang={locale} show={(rx.priority!=="routine"&&!(firstDose&&rx.priority==="asap"))||rx.notes!==""}>
      <label>{fr?"Priorité":"Priority"}<select value={rx.priority} onChange={e=>setRxField("priority")(e.target.value)}>
       {["routine","urgent","asap","stat"].map(v=><option key={v} value={v}>{PRIORITY_WORDS[v.toUpperCase()][locale]}</option>)}</select></label>
     <label>{fr?"Instructions pharmacien / patient":"Counseling / pharmacist notes"}<input type="text" value={rx.notes} maxLength={200} onChange={e=>setRxField("notes")(e.target.value)} placeholder={fr?"Ex: Prendre au milieu des repas…":"e.g. Take with meals, complete full course…"}/></label>
     </MoreDetails>
     {stopAsk&&<StopReason key={stopAsk.of} id="cvw-rx-stop" lang={locale} findings={stopAsk.findings} allergies={patient.allergies} reasons={stopAsk.reasons} value={stopAsk.of==="interaction_override"?ixWhy:ruleWhy} onChange={stopAsk.of==="interaction_override"?setIxWhy:setRuleWhy} invalid={tried}/>}
     {unknownAsk.length>0&&<label className="cvw-check" htmlFor="cvw-rx-unknown"><input id="cvw-rx-unknown" type="checkbox" checked={unknownTicked} onChange={e=>setUnknownTicked(e.target.checked)}/>{unknownTick(unknownAsk,fr)}</label>}
     {rxErr(tried&&unknownAsk.length>0&&!unknownTicked&&tickIt,"unknown")}
     {ixAsk&&<label className="cvw-check" htmlFor="cvw-rx-ix"><input id="cvw-rx-ix" type="checkbox" required checked={ixTicked} onChange={e=>setIxTicked(e.target.checked)}/>{fr?"J’ai vérifié les interactions avec les autres médicaments du patient (l’hôpital n’a pas de liste d’interactions : le système n’a rien vérifié)":"I checked the interactions with the patient's other medicines (the hospital has no interaction list: the system checked nothing)"}</label>}
     {rxErr(tried&&!!ixAsk&&!ixTicked&&tickIt,"interactions")}
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}><Pill size={18} aria-hidden="true"/>{busy?(fr?"Envoi…":"Sending…"):(fr?"Prescrire et envoyer à la pharmacie":"Prescribe and send to pharmacy")}</button>
     </div>
     <p className="cvw-tile-meta">{fr?"À l’envoi, le système applique les règles de dose de l’hôpital, pour les médicaments qui en ont une, et contrôle les interactions de la liste de l’hôpital.":"On sending, the system applies the hospital’s dose rules, for the medicines that have one, and checks the hospital’s interaction list."}</p>
    </form>}

    {kind==="lab"&&<form className="cvw-form" onSubmit={submitLab}>
     {labCatalog===null?<p role="status">{fr?"Chargement du catalogue d’analyses…":"Loading the test catalogue…"}</p>
      :labCatalog==="failed"?<p className="cvw-drawer-err" role="alert"><AlertTriangle size={18} aria-hidden="true"/><span>{fr?"Le catalogue d’analyses n’a pas pu être lu ; cela ne signifie pas qu’il est vide.":"The test catalogue could not be read; this does not mean it is empty."}</span><button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>setLabCatalog(null)}><RefreshCw size={18} aria-hidden="true"/>{fr?"Réessayer":"Try again"}</button></p>
      :!labCatalog.length?<p className="cvw-drawer-err" role="note"><AlertTriangle size={18} aria-hidden="true"/><span>{fr?"Aucune analyse n’est encore approuvée dans le catalogue du laboratoire. Demandez au responsable du laboratoire de l’ajouter.":"No test has been approved in the laboratory catalogue yet. Ask the laboratory manager to add it."}</span></p>
      :<fieldset className="cvw-panel-checks">
       <legend>{fr?"Analyses du catalogue de l’hôpital":"Tests from the hospital catalogue"}</legend>
       <input type="search" value={labQuery} maxLength={100} onChange={e=>setLabQuery(e.target.value)} placeholder={fr?"Rechercher des analyses de laboratoire…":"Search laboratory tests…"} aria-label={fr?"Rechercher des analyses de laboratoire":"Search laboratory tests"}/>
       {labCatalog.filter(p=>labSelected.includes(p.testCode)||!labQuery.trim()||((p.display??"")+" "+p.testCode).toLowerCase().includes(labQuery.trim().toLowerCase())).map(p=>{
        const checked=labSelected.includes(p.testCode);
        return <label key={p.testCode} className={checked?"cvw-check-card cvw-check-card-on":"cvw-check-card"}>
         <input type="checkbox" checked={checked} onChange={()=>setLabSelected(prev=>checked?prev.filter(x=>x!==p.testCode):[...prev,p.testCode])}/>
         <span><strong>{p.display||plain(p.testCode)}</strong>{p.specimenTypeCode?" · "+plain(p.specimenTypeCode):""}</span>
        </label>;
       })}
      </fieldset>}
     <label>{fr?"Indication clinique":"Clinical indication"}<input type="text" value={labIndication} onChange={e=>setLabIndication(e.target.value)} placeholder={fr?"Ex: Fièvre persistante 72h, suspicion paludisme…":"e.g. Persistent fever 72h, rule out anaemia/infection…"}/></label>
     {labPaper&&<p role="status">{labPaper} <button type="button" className="button-secondary" onClick={()=>setLabPaper("")}><X aria-hidden="true"/>{fr?"Pas depuis le papier":"Not from paper"}</button></p>}
     <MoreDetails lang={locale} show={labPriority!=="ROUTINE"||labFasting}>
     <div className="cvw-form-row">
      <label>{fr?"Priorité":"Priority"}<select value={labPriority} onChange={e=>setLabPriority(e.target.value)}>
       {["ROUTINE","URGENT","ASAP","STAT"].map(v=><option key={v} value={v}>{PRIORITY_WORDS[v][locale]}</option>)}
      </select></label>
      <label className="cvw-check cvw-check-end"><input type="checkbox" checked={labFasting} onChange={e=>setLabFasting(e.target.checked)}/>{fr?"Patient à jeun requis":"Fasting specimen required"}</label>
     </div>
     <label>{fr?"Sang":"Blood"}<input type="search" disabled aria-describedby="cvw-blood-why" placeholder={fr?"Commander du sang ou un test de compatibilité…":"Order blood or cross-match…"}/></label>
     <small id="cvw-blood-why">{fr?"Non connecté : la demande de sang passe par le formulaire Demande de sang.":"Not connected: blood is requested from the Blood request form."}</small>
      <PaperSheetLine beside lang={fr?"fr":"en"} disabled={busy} onAdd={line=>setLabPaper(line)}/>
     </MoreDetails>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy||!labSelected.length}><TestTube2 size={18} aria-hidden="true"/>{busy?(fr?"Envoi…":"Ordering…"):(fr?`Envoyer les demandes (${labSelected.length})`:`Send requests (${labSelected.length})`)}</button>
     </div>
    </form>}

    {kind==="img"&&<form className="cvw-form" onSubmit={submitImg}>
     <OfferedImagingPicker lang={locale} placeholder={fr?"Rechercher des examens et radiographies…":"Search scans and X-rays…"} value={imgExam?.exam.refCode??""} onPick={(exam,display)=>{setImgExam({exam,display});setScrAnswers({});setScrOutcome("");setScrWhy("");}}/>
     {/* This form knows the examinations of the hospital's list only. One that is not listed is written on the full request form, with this patient and visit. */}
     {!imgExam&&<p className="cvw-note-meta"><PatientTaskLink screen="M12-S02" patient={patient.patientId} encounter={patient.encounterId}>{fr?"L’examen n’est pas dans la liste : l’écrire dans la demande complète":"The examination is not in the list: write it on the full request"}</PatientTaskLink></p>}
     <label>{fr?"Priorité":"Priority"}
      <select value={imgPriority} onChange={e=>setImgPriority(e.target.value)}>
       {["ROUTINE","URGENT","STAT"].map(v=><option key={v} value={v}>{PRIORITY_WORDS[v][locale]}</option>)}
      </select>
     </label>
     <label className="cvw-check"><input type="checkbox" checked={imgContrast} onChange={e=>setImgContrast(e.target.checked)}/>{fr?"Produit de contraste demandé":"Contrast requested"}</label>
     {(()=>{
      if(protocols===null)return <p role="status">{fr?"Chargement des questions de sécurité…":"Loading the safety-screening questions…"}</p>;
      if(protocols==="failed")return <p className="cvw-drawer-err" role="alert"><AlertTriangle size={18} aria-hidden="true"/><span>{fr?"Les questions de sécurité n’ont pas pu être chargées. La demande ne peut pas être envoyée sans elles.":"The safety-screening questions could not be loaded. The request cannot be sent without them."}</span><button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>setProtocols(null)}><RefreshCw size={18} aria-hidden="true"/>{fr?"Réessayer":"Try again"}</button></p>;
      if(!imgExam)return <p className="form-note">{fr?"Choisissez d’abord l’examen : ses questions de sécurité s’afficheront.":"Choose the examination first: its safety questions will appear."}</p>;
      const protocol=protocols.find(p=>p.configKey===imgExam.exam.modalityCode);
      if(!protocol)return <p className="cvw-drawer-err" role="alert"><AlertTriangle size={18} aria-hidden="true"/><span>{fr?"Aucun questionnaire de sécurité approuvé pour cette modalité. Le responsable d’imagerie doit en approuver un avant toute demande.":"No approved safety-screening questionnaire for this modality. The imaging lead must approve one before it can be requested."}</span></p>;
      const questions=protocolQuestions(protocol.content,locale);
      return <fieldset className="cvw-panel-checks">
       <legend>{fr?"Liste de contrôle sécurité radiologie : répondez à chaque question":"Radiology Safety Screening Checklist: answer every question"}</legend>
       {questions.map((q,i)=>{const missing=tried&&!(scrAnswers[q.code]??"").trim();return <label key={q.code}>{q.label} <span aria-hidden="true">*</span>
        {asksPregnancy(q)?<select id={"cvw-scr-"+i} required aria-required="true" aria-invalid={missing||undefined} value={scrAnswers[q.code]??""} onChange={e=>setScrAnswers(prev=>({...prev,[q.code]:e.target.value}))}>
          <option value="">{fr?"Choisir…":"Choose…"}</option>{PREGNANCY_ANSWERS.map(([k,en,f])=><option key={k} value={k}>{fr?f:en}</option>)}</select>
         :<input id={"cvw-scr-"+i} type="text" required aria-required="true" aria-invalid={missing||undefined} maxLength={1000} value={scrAnswers[q.code]??""} onChange={e=>setScrAnswers(prev=>({...prev,[q.code]:e.target.value}))}/>}
        {missing&&<small role="alert">{fr?"Réponse requise.":"Answer required."}</small>}</label>;})}
       <label>{fr?"Résultat du dépistage":"Screening result"} <span aria-hidden="true">*</span>
        <select required aria-required="true" aria-invalid={tried&&!scrOutcome||undefined} value={scrOutcome} onChange={e=>setScrOutcome(e.target.value)}>
         <option value="">{fr?"Choisir…":"Choose…"}</option>
         <option value="CLEARED">{fr?"Autorisé":"Cleared"}</option>
         <option value="NOT_CLEARED">{fr?"Non autorisé":"Not cleared"}</option>
         <option value="UNKNOWN">{fr?"Inconnu":"Unknown"}</option>
         <option value="REFERRED_TO_REVIEWER">{fr?"Adressé pour revue":"Referred for review"}</option>
        </select>
        <small>{fr?"Tout résultat autre que « Autorisé » envoie la demande en revue de sécurité.":"Any result other than Cleared sends the request to safety review."}</small>{tried&&!scrOutcome&&<small role="alert">{fr?"Réponse requise.":"Answer required."}</small>}</label>
       {needsPregnancyReason(questions,scrAnswers,scrOutcome)&&<label>{fr?"Pourquoi l’examen est autorisé alors que la patiente est ou pourrait être enceinte":"Why the examination may go ahead although the patient is or may be pregnant"} <span aria-hidden="true">*</span>
        <input type="text" required aria-required="true" aria-invalid={tried&&scrWhy.trim().length<3||undefined} maxLength={500} value={scrWhy} onChange={e=>setScrWhy(e.target.value)}/>{tried&&scrWhy.trim().length<3&&<small role="alert">{fr?"Réponse requise.":"Answer required."}</small>}</label>}
      </fieldset>;
     })()}
     <label>{fr?"Question clinique au radiologue":"Clinical question for radiologist"} <span aria-hidden="true">*</span><textarea rows={2} required aria-required="true" value={imgQuestion} onChange={e=>setImgQuestion(e.target.value)} placeholder={fr?"Ex: Recherche foyer infectieux basal droit…":"e.g. Rule out right lower lobe consolidation or pleural effusion…"}/></label>
     <PaperSheetLine beside lang={fr?"fr":"en"} disabled={busy} onAdd={line=>setImgPaper(line)}/>{imgPaper&&<p role="status">{imgPaper} <button type="button" className="button-secondary" onClick={()=>setImgPaper("")}><X aria-hidden="true"/>{fr?"Pas depuis le papier":"Not from paper"}</button></p>}
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy||!Array.isArray(protocols)}><ScanLine size={18} aria-hidden="true"/>{busy?(fr?"Envoi…":"Submitting…"):(fr?"Envoyer à la radiologie":"Send to radiology")}</button>
     </div>
    </form>}

    {kind==="print"&&<div className="cvw-form">
     {!paperKind&&<div className="cvw-form-row">
      <label>{fr?"Modèle de document hospitalier":"Hospital Document Template"}
       <select value={docKind} onChange={e=>setDocKind(e.target.value as "summary"|"rx"|"lab")}>
        <option value="summary">{fr?"Compte rendu de consultation":"Clinical Consultation Summary"}</option>
        <option value="rx">{fr?"Ordonnance médicale ambulatoire":"Outpatient Medical Prescription"}</option>
        <option value="lab">{fr?"Bon de demande d’examens (laboratoire et imagerie)":"Request Form (laboratory and imaging)"}</option>
        {/* A certificate is a signed document of the record: it is written, signed and printed under Clinical documents. */}
        <option value="certificate" disabled>{fr?"Certificat médical / Arrêt de travail (à créer dans Documents cliniques)":"Medical Certificate / Sick Leave (create it in Clinical documents)"}</option>
       </select>
      </label>
     </div>}
      {docKind==="rx"&&paper==="failed"&&<p className="cvw-drawer-err" role="alert"><AlertTriangle size={18} aria-hidden="true"/><span>{medicinesUnread} <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>setPaperTurn(n=>n+1)}>{fr?"Réessayer":"Try again"}</button></span></p>}
      {docKind==="rx"&&paperReady&&(paper.waiting>0||paper.stopped>0||paper.others.length>0)&&<p className="form-note" role="status" data-paper-left-out="">{[
       paper.waiting>0?(fr?`${paper.waiting} non signée(s)`:`${paper.waiting} not signed`):"",
       paper.stopped>0?(fr?`${paper.stopped} suspendue(s) ou bloquée(s)`:`${paper.stopped} on hold or stopped`):"",
       paper.others.length>0?(fr?`${paper.others.length} d’une autre consultation`:`${paper.others.length} from another visit`):""].filter(Boolean).join(" · ")}{fr?" : absente(s) de cette ordonnance.":": not on this prescription."}</p>}
      <PaperContent doc={paperDoc()} lang={locale}/>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={()=>requestClose("close")}><X size={18} aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
      <button type="button" className="cvw-primary cvw-inline-btn" disabled={!mayPrint||patient.nameReading} onClick={()=>printDocument(paperDoc(),locale)}><Printer size={18} aria-hidden="true"/>{fr?"Imprimer / Exporter PDF":"Print / Export PDF"}</button>
     </div>
    </div>}
   </div>
   {bar}
  </aside>
 </div>}</InFrontDialog></>;
}
