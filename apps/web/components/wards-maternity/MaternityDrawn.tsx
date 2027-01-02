"use client";
/**
 * The drawn maternity screens (14-wards-maternity.html: "Antenatal care", "Labour ward",
 * "Births and newborns", "Newborn records") on the services that exist today:
 *  - antenatal list = obstetrics/gynaecology specialty episodes (M17 OBGYN package, read
 *    through the specialty proxy; opening an episode hands it to M17-P01-S03);
 *  - maternity beds = the maternity ward(s) of the M04 bed board (occupancy + board reads),
 *    labelled as ward beds — there is no labour-state service, so nobody is shown as
 *    "in labour" from bed data alone;
 *  - births/newborn notes are recorded on the OBGYN treatment screen (M17-P01-S02, whose
 *    groups include the delivery summary and newborn APGAR care) and the blank forms are
 *    the maternity printables, labelled as blank forms.
 * Pregnancies, antenatal visits, labours, partograph readings, births, birth notifications
 * and newborn records are read and written through the maternity service (V524,
 * /api/maternity/proxy, rides the M10 gate). The caesarean call, the check after birth and the
 * newborn care items save through V900. A separate newborn registration is not a form: the record
 * opens when a live birth is recorded. Nothing here invents a
 * pregnancy, a dilation, a fetal heart or a birth.
 */
import type {ReactNode} from "react";
import {useBloodGroups} from "../../lib/blood-bank/use-blood-group";
import {toldGroupWords} from "../../lib/blood-bank/blood-group-words.mjs";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {Baby,BedDouble,Check,ClipboardCheck,DoorClosed,Download,HeartPulse,PencilLine,Printer,TriangleAlert,Undo2} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {bff} from "../../lib/clinical-bff";
import {stateLabel} from "../../lib/clinical/server-message";
import {facilityClock,facilityDayOf,facilityInstant,showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {apgarLow,babyNeedsLook,dueDateFromLastPeriod,latestVisit,motherNeedsLook,newbornDetails} from "../../lib/maternity/birth-reading";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useHospitalWords} from "../../lib/triage/use-hospital-words";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {resolveWardInfo} from "../../lib/beds/ward-directory";
import {api,type Row as EpisodeRow} from "../../lib/specialty/client";
import {handOffEpisode} from "../../lib/specialty/task-context";
import {readBoards} from "../../lib/beds/read-boards";
import {PatientCombobox,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {OutsideShell,useBedsPage,useRefusedScreen} from "../app-shell/ShellControls";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import {paperTable,printNurse,printNurseList} from "../nursing/NursePrintSheet";
import type {Cell} from "../print/print-doc";
import {Card,Cols,Empty,Head,Kpis,Line,SearchBox,Table,cx,tileGridClass} from "../drawn-work/DrawnWork";
import {FormDialog,Kv,pick} from "../drawn-work/DrawnKit";
import {w14} from "../drawn-work/words14";
import {maternityForm,type MaternityFormKey} from "./maternity-forms";
import {cardBody,cardLine,cardProblem,cardPrompts} from "../../lib/maternity/antenatal-card";
import {maternity,readRefusal,refusal,type Birth,type Labour,type Newborn,type NewbornCare,type NewbornCareItem,type Page,type PostnatalCheck,type Pregnancy,type Reading,type Visit} from "../../lib/maternity/client";
import {newIntentKey} from "../../lib/clinical-bff";
import {mayRead,useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import type {FieldSpec} from "../drawn-work/DrawnKit";
import {WARD_ROUTES,wardViewPath,type MaternityView} from "./ward-routes";
import {WardShell} from "./WardShell";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {ChildHealth,ChildVaccinesDue} from "./ChildHealth";
import {MaternityPaidFirst} from "./MaternityPaidFirst";
import {ListButtons} from "../drawn-support/ListButtons";

const T={
 en:{title:"Maternity",sub:"Antenatal care, the maternity ward, births and newborns",
  language:"Language",langLabel:"Language / Langue",
  anc:"Antenatal care",ancSub:"Obstetrics episodes registered at this hospital",
  woman:"Woman",status:"Status",since:"Episode start",nextDue:"Next follow-up due",followupsDue:"Follow-ups due",open:"Open",
  registerPregnancy:"Register a pregnancy",registerHint:"Enrolment opens the specialty enrolment screen; the episode then appears here.",
  search:"Search this list",noAnc:"No obstetrics episode is registered yet.",nameMissing:"Name not available",
  printList:"Print list",exportList:"Export",
  labour:"Labour ward — maternity beds",labourSub:"Women on the maternity ward, from the bed board. Bed data alone does not say who is in labour.",
  bed:"Bed",patient:"Patient",state:"State",sinceBed:"Since",occupied:"Occupied",free:"Free",noBeds:"No bed is shown for this ward.",noWard:"No maternity ward is set up yet. A labour can still be recorded: write the bed by hand. An administrator adds the ward and its beds on the bed board.",bedsDenied:"Your job does not read the bed board. The labour records above are complete without it.",
  openBoard:"Open the bed board",openInpatients:"Open inpatients",
  births:"Births and newborns",birthsSub:"A birth is recorded from the woman's row on the Labour ward. The blank forms can be printed here.",
  birthRecord:"Delivery record (assessment & treatment)",birthRecordHint:"Obstetrics treatment screen: delivery summary, blood loss, newborn APGAR and immediate newborn care.",
  partographForm:"Partograph worksheet (blank form)",birthRegisterForm:"Delivery and birth register (blank form)",birthNoticeForm:"Birth notification (blank form)",
  blankForm:"Blank form — printing it does not record a birth.",
  registers:"Registers and reports",registersNote:"The birth register, the admission and discharge register and the daily census are printed under Registers and reports.",
  loading:"Loading…",dark:"Specialty (obstetrics) clinics are not switched on at this hospital. Ask your administrator.",
  denied:"You do not have access to these records. Ask your administrator.",signin:"Sign in to continue.",
  unavailable:"This list could not be loaded. Nothing was changed.",retry:"Try again",bedsFailed:"The maternity beds could not be loaded."},
 fr:{title:"Maternité",sub:"Soins prénatals, service de maternité, naissances et nouveau-nés",
  language:"Langue",langLabel:"Language / Langue",
  anc:"Soins prénatals",ancSub:"Épisodes d’obstétrique enregistrés dans cet hôpital",
  woman:"Patiente",status:"État",since:"Début de l’épisode",nextDue:"Prochain suivi dû",followupsDue:"Suivis dus",open:"Ouvrir",
  registerPregnancy:"Enregistrer une grossesse",registerHint:"L’inscription ouvre l’écran d’inscription en spécialité ; l’épisode apparaîtra alors ici.",
  search:"Rechercher dans cette liste",noAnc:"Aucun épisode d’obstétrique n’est encore enregistré.",nameMissing:"Nom non disponible",
  printList:"Imprimer la liste",exportList:"Exporter",
  labour:"Salle d’accouchement — lits de maternité",labourSub:"Les femmes du service de maternité, d’après le tableau des lits. Le lit seul ne dit pas qui est en travail.",
  bed:"Lit",patient:"Patiente",state:"État",sinceBed:"Depuis",occupied:"Occupé",free:"Libre",noBeds:"Aucun lit n’est affiché pour ce service.",noWard:"Aucun service de maternité n’est encore créé. Un travail peut déjà être noté : écrivez le lit à la main. Un administrateur ajoute le service et ses lits sur le tableau des lits.",bedsDenied:"Votre poste ne lit pas le tableau des lits. Les dossiers de travail ci-dessus sont complets sans lui.",
  openBoard:"Ouvrir le tableau des lits",openInpatients:"Ouvrir les patients hospitalisés",
  births:"Naissances et nouveau-nés",birthsSub:"Une naissance se note depuis la ligne de la patiente en salle de travail. Les formulaires vierges s’impriment ici.",
  birthRecord:"Dossier d’accouchement (évaluation et traitement)",birthRecordHint:"Écran de traitement obstétrical : résumé de l’accouchement, pertes sanguines, APGAR et soins immédiats du nouveau-né.",
  partographForm:"Feuille de partogramme (formulaire vierge)",birthRegisterForm:"Registre d’accouchement et de naissance (formulaire vierge)",birthNoticeForm:"Avis de naissance (formulaire vierge)",
  blankForm:"Formulaire vierge — l’imprimer n’enregistre aucune naissance.",
  registers:"Registres et rapports",registersNote:"Le registre des naissances, le registre des admissions et le recensement journalier s’impriment sous Registres et rapports.",
  loading:"Chargement…",dark:"Les consultations de spécialité (obstétrique) ne sont pas activées dans cet hôpital. Adressez-vous à votre administrateur.",
  denied:"Vous n’avez pas accès à ces dossiers. Adressez-vous à votre administrateur.",signin:"Connectez-vous pour continuer.",
  unavailable:"Cette liste n’a pas pu être chargée. Rien n’a été modifié.",retry:"Réessayer",bedsFailed:"Les lits de maternité n’ont pas pu être chargés."},
} as const;

type WardRow={wardId:string;ward:string;name?:string;specialty?:string;wardNumber?:string;floor?:string;wing?:string;roundingHours?:number|null};
type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;assignedAt:string|null;meta?:{evs?:string}|null;waitsForCleaning?:boolean};
type MatWard={ward:WardRow;beds:BedRow[]};
type Phase="loading"|"ready"|"dark"|"denied"|"unauth"|"unavailable";
/** The reads under one open record. A failed one is said on its card: an empty list would read as "nothing was done". */
type RecordRead="checks"|"care"|"readings"|"visits"|"after";
/** The four lists of the maternity service, and the one each page stands on: a list of another page that fails never makes this page red. */
type MatList="pregnancies"|"labours"|"births"|"newborns";
const MAT_LISTS:MatList[]=["pregnancies","labours","births","newborns"];
const LIST_OF:Record<MaternityView,MatList>={anc:"pregnancies",labour:"labours",births:"births",newborn:"newborns"};

function csv(name:string,head:string[],rows:(string|number)[][]){
 const esc=(v:string|number)=>`"${String(v).replaceAll('"','""')}"`;
 const body=[head,...rows].map(r=>r.map(esc).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
}

/** Maternity: antenatal visits, labour ward, births and newborns. */
export function MaternityDrawn({view="anc",id}:{view?:MaternityView;id?:string}={}){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(); const t=T[locale];
 const ownCare=useHospitalWords("newbornCare");   // the hospital's own steps after the standard ones
 // The three pages belong to the specialty module: no link to them when the hospital switched it off.
 const bedsPage=useBedsPage(),noSpecialty=!useModuleOn("M17"),noEnrolment=useRefusedScreen("M17-S02")||noSpecialty,noVisitScreen=useRefusedScreen("M17-P01-S03")||noSpecialty,noBirthScreen=useRefusedScreen("M17-P01-S02")||noSpecialty;
 const [ancPhase,setAncPhase]=useState<Phase>("loading");
 const [episodes,setEpisodes]=useState<EpisodeRow[]>([]);
 const [query,setQuery]=useState("");
 const [matWards,setMatWards]=useState<MatWard[]|null>(null);
 const [bedsFailed,setBedsFailed]=useState(false),[bedsDenied,setBedsDenied]=useState(false);
 /** The drawn printouts: antenatal card, partograph, birth notification, baby wristband, birth register. */
 type DocKind="anc"|"parto"|"birthcert"|"babyband"|"birthreg";
 const [form,setForm]=useState<MaternityFormKey|null>(null);
 const [intent,setIntent]=useState("");
 /** The row whose button opened the form: that woman, birth or baby is chosen already. */
 const [formFor,setFormFor]=useState("");
 /** When the open form was opened: the time it proposes for a birth or a reading. */
 const [opened,setOpened]=useState(()=>new Date().toISOString());
 const [pregList,setPreg]=useState<Pregnancy[]>([]);
 /** The woman picked above the list: hers are asked by patient, because the list holds only the 200 newest pregnancies. ofWoman is null until that answer came. An open episode asks the same way when that list is cut and she is not in it. */
 const [pregWoman,setPregWoman]=useState(""),[ofWoman,setOfWoman]=useState<{patient:string;items:Pregnancy[]}|null>(null),pregWomanNow=useRef("");
 const preg=useMemo(()=>{const more=(ofWoman?.items??[]).filter(p=>!pregList.some(x=>x.pregnancyId===p.pregnancyId));return more.length?[...pregList,...more]:pregList;},[pregList,ofWoman]);
 const [labours,setLabours]=useState<Labour[]>([]);
 const [births,setBirths]=useState<Birth[]>([]);
 const [newborns,setNewborns]=useState<Newborn[]>([]);
 const [visits,setVisits]=useState<Visit[]>([]);
 const [labourSel,setLabourSel]=useState<string|null>(null);
 const [readings,setReadings]=useState<Reading[]>([]);
 const mayMat=useMayRead("maternity");
 /** Why a list could not be read, list by list, and the lists that were read once: before that, nothing is called empty. */
 const [listErr,setListErr]=useState<Partial<Record<MatList,string>>>({}),[listRead,setListRead]=useState<Partial<Record<MatList,true>>>({});
 const matErr=listErr[LIST_OF[view]]??(view==="newborn"?listErr.births:undefined)??null,matRead=!!listRead[LIST_OF[view]]&&(view!=="newborn"||!!listRead.births);
 const [mayWrite,setMayWrite]=useState(true);
 const [reads,setReads]=useState<Partial<Record<RecordRead,"loading"|"failed">>>({});
 const [birthSel,setBirthSel]=useState<string|null>(null);
 /** The woman picked for "Register a pregnancy" when no specialty episode is open, the period of the birth lists, and lists cut at their page. */
 const [pregPatient,setPregPatient]=useState("");
 const [pregQuery,setPregQuery]=useState("");
 const [period,setPeriod]=useState<{from:string;to:string}>({from:"",to:""});
 const [cut,setCut]=useState<string[]>([]);
 const [pregChecks,setPregChecks]=useState<PostnatalCheck[]>([]);
 const [bedNote,setBedNote]=useState<string|null>(null);
 /** What the last save did, said on the page once the form is closed (MA9: after "Record the birth" the woman just disappeared from the list). */
 const [saved,setSaved]=useState<{text:string;birth?:string;low?:boolean}|null>(null);
 const [checks,setChecks]=useState<PostnatalCheck[]>([]);
 const [care,setCare]=useState<NewbornCare[]>([]);
 const [careBusy,setCareBusy]=useState<string|null>(null);
 const [careErr,setCareErr]=useState<string|null>(null);
 // The woman and the birth open now: a slow answer about the one before is never shown under the next.
 const labourNow=useRef<string|null>(null),birthNow=useRef<string|null>(null);labourNow.current=labourSel;birthNow.current=birthSel;
 const mark=useCallback((state:"loading"|"failed"|undefined,...keys:RecordRead[])=>setReads(r=>({...r,...Object.fromEntries(keys.map(k=>[k,state]))})),[]);
 // quiet: a background read. When it fails, what is on the page stays.
 const loadBirth=useCallback(async(birth:string|null,quiet=false)=>{
  if(!birth){setChecks([]);setCare([]);mark(undefined,"checks","care");return;}
  if(!quiet)mark("loading","checks","care");
  const [x,y]=await Promise.all([maternity<{items:PostnatalCheck[]}>("GET","births/"+birth+"/checks"),maternity<{items:NewbornCare[]}>("GET","births/"+birth+"/care")]);
  if(birthNow.current!==birth)return;
  if(x.ok){setChecks(x.data.items??[]);mark(undefined,"checks");}else if(!quiet)mark("failed","checks");
  if(y.ok){setCare(y.data.items??[]);mark(undefined,"care");}else if(!quiet)mark("failed","care");
 },[mark]);
 useEffect(()=>{setChecks([]);setCare([]);void loadBirth(birthSel);},[birthSel,loadBirth]);
 const loadMat=useCallback(async(lang:"en"|"fr")=>{
  // A job without the right to read maternity asks for nothing: the page says so, never "no record".
  if(!mayRead("maternity")){const no=lang==="fr"?"Votre poste ne peut pas lire les dossiers de maternité. L’équipe de maternité les tient.":"Your job may not read the maternity records. The maternity team keeps them.";
   setListErr(Object.fromEntries(MAT_LISTS.map(k=>[k,no])));setMayWrite(false);return;}
  const days:Record<string,string>={};if(period.from)days.from=period.from;if(period.to)days.to=period.to;
  const [a,b,c,d]=await Promise.all([maternity<Page<Pregnancy>>("GET","pregnancies"),maternity<Page<Labour>>("GET","labours"),
   maternity<Page<Birth>>("GET","births",{query:days}),maternity<Page<Newborn>>("GET","newborns",{query:days})]);
  setCut([a,b,c,d].flatMap((x,i)=>x.ok&&x.data.truncated?[MAT_LISTS[i]]:[]));
  if(a.ok)setPreg(a.data.items??[]);if(b.ok)setLabours(b.data.items??[]);if(c.ok)setBirths(c.data.items??[]);if(d.ok)setNewborns(d.data.items??[]);
  const answers=[a,b,c,d];
  setListRead(old=>({...old,...Object.fromEntries(MAT_LISTS.filter((_,i)=>answers[i].ok).map(k=>[k,true]))}));
  setMayWrite(![a,b,c,d].some(x=>x.ok&&x.data.mayWrite===false));
  setListErr(Object.fromEntries(answers.flatMap((x,i)=>x.ok?[]:[[MAT_LISTS[i],readRefusal(lang,x)]])));
 },[period]);
 const loadWoman=useCallback(async(patient:string,lang:"en"|"fr")=>{
  if(!patient){setOfWoman(null);return;}
  const r=await maternity<Page<Pregnancy>>("GET","pregnancies",{query:{patientId:patient}});
  if(pregWomanNow.current!==patient)return;
  if(r.ok)setOfWoman({patient,items:r.data.items??[]});else setListErr(e=>({...e,pregnancies:readRefusal(lang,r)}));
 },[]);
 const episodeWoman=view==="anc"&&id&&cut.includes("pregnancies")?episodes.find(x=>x.id===id)?.patient_ref??"":"";
 const askWoman=episodeWoman&&!pregList.some(p=>p.patientId===episodeWoman)?episodeWoman:pregWoman;pregWomanNow.current=askWoman;
 useEffect(()=>{setOfWoman(null);void loadWoman(askWoman,locale);},[askWoman,loadWoman,locale]);
 const loadReadings=useCallback(async(labour:string|null,quiet=false)=>{
  if(!labour){setReadings([]);mark(undefined,"readings");return;}
  if(!quiet)mark("loading","readings");
  const r=await maternity<{items:Reading[]}>("GET","labours/"+labour+"/readings");
  if(!r.ok){if(!quiet&&labourNow.current===labour)mark("failed","readings");return;}
  if(labourNow.current===labour)setReadings(r.data.items??[]);else return;
  mark(undefined,"readings");
 },[mark]);
 // The beds too: one taken meanwhile is no longer offered. A timed read without an answer keeps the beds already shown.
 const bedsAgain=useRef<()=>Promise<void>|null>(()=>null);
 // The labour ward and the births change under many hands: read again on the common beat, never under an open form.
 useAutoRefresh(()=>{if(form)return;return Promise.all([loadMat(locale),askWoman?loadWoman(askWoman,locale):null,labourSel?loadReadings(labourSel,true):null,birthSel?loadBirth(birthSel,true):null,bedsAgain.current()]);},mayMat);

 const loadAnc=useCallback(async()=>{
  if(!mayRead("specialty")){setAncPhase("denied");return;}
  setAncPhase("loading");
  const r=await api<EpisodeRow[]>("GET","list",{query:{limit:100,package:"OBGYN"}});
  if(r.ok){setEpisodes(Array.isArray(r.data)?r.data:[]);setAncPhase("ready");return;}
  setAncPhase(r.status===401?stayOpen("ready","unauth"):r.status===403?"denied":r.status===503&&r.error==="module_not_authorized"?"dark":"unavailable");
 },[]);
 const loadBeds=useCallback(async(lang:"en"|"fr",quiet=false)=>{
  if(!quiet){setBedsFailed(false);setBedsDenied(false);}
  const occ=await bff<{wards:WardRow[]}>("beds","GET","occupancy");
  if(!occ.ok){if(quiet&&occ.status!==401&&occ.status!==403)return;setBedsFailed(true);setBedsDenied(occ.status===403);setMatWards([]);return;}
  const mats=(occ.data.wards??[]).filter(w=>resolveWardInfo(w,lang).specialty==="MATERNITY");
  const boards=await readBoards(mats.map(w=>w.wardId),id=>bff<{beds:BedRow[]}>("beds","GET","board/"+id));
  if(quiet&&boards.some(b=>b===null))return;
  setBedsFailed(boards.some(b=>b===null));setBedsDenied(false);
  setMatWards(mats.map((w,i)=>({ward:w,beds:boards[i]??[]})));
 },[]);
 bedsAgain.current=()=>loadBeds(locale,true);
 useEffect(()=>{void loadAnc();},[loadAnc]);
 useEffect(()=>{void loadBeds(locale);},[loadBeds,locale]);
 useEffect(()=>{void loadMat(locale);},[loadMat,locale]);
 useEffect(()=>{setReadings([]);void loadReadings(labourSel);},[loadReadings,labourSel]);
 const ancEpisode=view==="anc"&&id?episodes.find(x=>x.id===id):undefined;
 const ancPreg=view==="anc"&&id?preg.find(p=>p.pregnancyId===id)??(ancEpisode?preg.find(p=>p.patientId===ancEpisode.patient_ref):undefined):undefined;
 // The pregnancy on the page now: an answer about the woman before is dropped.
 const pregNow=useRef<string|undefined>(undefined);pregNow.current=ancPreg?.pregnancyId;
 const loadVisits=useCallback(async(pregnancy:string)=>{
  mark("loading","visits");
  const r=await maternity<{items:Visit[]}>("GET","pregnancies/"+pregnancy+"/visits");if(pregNow.current!==pregnancy)return;
  if(r.ok){setVisits(r.data.items??[]);mark(undefined,"visits");}else mark("failed","visits");
 },[mark]);
 const loadAfter=useCallback(async(pregnancy:string)=>{
  mark("loading","after");
  const r=await maternity<Page<PostnatalCheck>>("GET","pregnancies/"+pregnancy+"/checks");if(pregNow.current!==pregnancy)return;
  if(r.ok){setPregChecks(r.data.items??[]);mark(undefined,"after");}else mark("failed","after");
 },[mark]);
 const ancPregId=ancPreg?.pregnancyId;
 useEffect(()=>{setVisits([]);setPregChecks([]);if(ancPregId){void loadVisits(ancPregId);void loadAfter(ancPregId);}},[ancPregId,loadVisits,loadAfter]);
 const matIds=useMemo(()=>[...preg.map(p=>p.patientId),...labours.map(x=>x.patientId),...births.map(b=>b.motherPatientId)],[preg,labours,births]);
 const matIdentities=usePatientIdentities(matIds),bloodOf=useBloodGroups(preg.length>0);
 const matWho=(ref:string)=>matIdentities[ref]?.name?patientLabel(matIdentities[ref],locale):t.nameMissing;
 const activeLabours=labours.filter(x=>x.state==="ACTIVE");
 const openForm=(k:MaternityFormKey,about="")=>{setSaved(null);setIntent(newIntentKey());setOpened(new Date().toISOString());setPregPatient("");setFormFor(about);setForm(k);};
 // What a save said belongs to the page it was said on.
 useEffect(()=>{setSaved(null);},[view,id]);
 // A button on another list names the labour, the birth or the pregnancy (&id=) and the form it is for (&do=): both open at once, one time.
 const asked=useRef("");
 useEffect(()=>{
  if(!id){asked.current="";return;}
  if(!matRead||asked.current===view+id)return;
  if(view==="labour"&&labours.some(x=>x.labourId===id&&x.state==="ACTIVE"))setLabourSel(id);
  if((view==="births"||view==="newborn")&&births.some(b=>b.birthId===id))setBirthSel(id);
  asked.current=view+id;
  const full=new URL(fullAddress().href),act=full.searchParams.get("do");
  // The form is asked for one time. Without this a refresh after saving opened an empty form again, and a second visit or reading could be written.
  if(act){full.searchParams.delete("do");window.history.replaceState(window.history.state,"",full.pathname+full.search+full.hash);}
  if(!mayWrite)return;
  if(view==="labour"&&act==="reading"&&labours.some(x=>x.labourId===id&&x.state==="ACTIVE"))openForm("reading");
  if(view==="labour"&&act==="caesarean"&&labours.some(x=>x.labourId===id&&x.state==="ACTIVE"&&!x.theatreCalledAt))openForm("caesarean");
  if(view==="anc"&&act==="visit"&&ancPreg&&!ancPreg.closedAt)openForm("visit");
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[id,view,matRead,mayWrite,labours,births,ancPreg]);

 const identities=usePatientIdentities(episodes.map(e=>e.patient_ref));
 const bedPatients=useMemo(()=>matWards?.flatMap(m=>m.beds.flatMap(b=>b.patientId?[b.patientId]:[]))??[],[matWards]);
 const bedIdentities=usePatientIdentities(bedPatients);
 const who=(ref:string)=>identities[ref]?.name?patientLabel(identities[ref],locale):t.nameMissing;
 const bedWho=(ref:string|null)=>ref?(bedIdentities[ref]?.name?patientLabel(bedIdentities[ref],locale):t.nameMissing):"—";
 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  return q?episodes.filter(e=>who(e.patient_ref).toLowerCase().includes(q)||e.status.toLowerCase().includes(q)):episodes;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[episodes,query,identities,locale]);
 const ancRows=shown.map(e=>[who(e.patient_ref),stateLabel(e.status,locale),e.episode_start?showTime(e.episode_start):"—",e.next_followup_due??"—",String(e.followups_due??0)]);
 const occupiedTotal=(matWards??[]).reduce((n,m)=>n+m.beds.filter(b=>b.assignmentId).length,0);
 const freeTotal=(matWards??[]).reduce((n,m)=>n+m.beds.filter(b=>!b.assignmentId&&b.status!=="OUT_OF_SERVICE").length,0);
 /** A number that was not read is a dash, never a zero. */
 const bedCount=(n:number)=>matWards===null?"…":bedsFailed?"—":n;
 const openPregnancies=pregList.filter(p=>!p.delivered&&!p.closedAt).length;

 const printBtn=<button type="button" className="button-secondary b" disabled={ancPhase!=="ready"} aria-haspopup="dialog" onClick={()=>printNurseList(t.anc,[t.woman,t.status,t.since,t.nextDue,t.followupsDue],ancRows,locale)}><Printer aria-hidden="true"/><span>{t.printList}</span></button>;
 const exportBtn=<button type="button" className="button-secondary b" disabled={ancPhase!=="ready"} onClick={()=>csv("antenatal-care.csv",[t.woman,t.status,t.since,t.nextDue,t.followupsDue],ancRows)}><Download aria-hidden="true"/><span>{t.exportList}</span></button>;
 const boardLink=<Link className="button-secondary b" href={bedsPage.href}><BedDouble aria-hidden="true"/><span>{bedsPage.board?t.openBoard:t.openInpatients}</span></Link>;
const w=(s:string)=>w14(locale,s);
  const why=(en:string,fr:string)=>pick(locale,en,fr);
  /** Said wherever a list stops at its page, so nobody takes it for the whole register. */
  const cutWords=why("Only the 200 most recent are shown. Older records exist: choose a period.","Seuls les 200 plus récents sont affichés. Il existe des dossiers plus anciens : choisissez une période.");
  const cutNote=(k:string)=>cut.includes(k)?<p className="fnote" role="status">{cutWords}</p>:null;
  const periodFilter=<div className="cx-bar fil"><label className="fsel" htmlFor="mat-from"><span style={{whiteSpace:"nowrap",flex:"none"}}>{why("From","Du")}</span><DateInput id="mat-from" type="date" value={period.from} max={period.to||undefined} onChange={e=>setPeriod(p=>({...p,from:e.target.value}))}/></label>
   <label className="fsel" htmlFor="mat-to"><span style={{whiteSpace:"nowrap",flex:"none"}}>{why("To","Au")}</span><DateInput id="mat-to" type="date" value={period.to} min={period.from||undefined} onChange={e=>setPeriod(p=>({...p,to:e.target.value}))}/></label></div>;
  const notRecorded=why("Not recorded","Non renseigné");
  /** The blood bank's verified group first; what the woman told is marked as told. */
  const groupOf=(p:Pregnancy)=>toldGroupWords(p.bloodGroup,bloodOf(p.patientId),locale,notRecorded);
  const groupCell=(p:Pregnancy)=>{const g=groupOf(p);return <span data-told-group={g.warn?"differs":undefined}>{g.warn&&<TriangleAlert className="icon-sm" aria-hidden="true"/>}{g.text}</span>;};
  /** Shown instead of a record's list while it is read, or when it could not be. */
  const readNote=(k:RecordRead,again:()=>void)=>reads[k]==="loading"?<StateMessage kind="loading" message={t.loading} lang={locale}/>:reads[k]==="failed"?
   <StateMessage kind="unavailable" message={why("This list could not be read. This does not mean there are none.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’il n’y en a pas.")} lang={locale} onRetry={again} retryLabel={t.retry}/>:null;
  const formOpener=(k:MaternityFormKey,icon:typeof Baby,primary?:boolean)=>{if(!mayWrite)return null;const s=maternityForm(k,locale);const I=icon;
   return <button type="button" className={(primary?"button-primary":"button-secondary")+" b"} aria-haspopup="dialog" style={{minBlockSize:"var(--control-height)",whiteSpace:"nowrap"}} onClick={()=>openForm(k)}><I aria-hidden="true"/><span>{s.title}</span></button>;};
  /** Forms with no service yet keep their drawn fields and say so; the others save through the maternity service. */
  const unconnected:Partial<Record<MaternityFormKey,string>>={};
  /** The drawn "Issue the record number" step (V902): the clerk confirms the number the service issued at the live birth, once the
   * midwife has checked the mother and the tag, with the details as recorded or corrected. The number is never typed. */
  const toConfirm=newborns.filter(x=>x.tagApplied&&x.motherChecked&&!x.confirmedAt);
  const newbornSel=toConfirm.find(x=>x.birthId===birthSel);
  const labourSelected=labours.find(x=>x.labourId===labourSel);
  /** The labour a form is about. One that ended meanwhile is asked for again, so that a late twin can still be added. */
  const labourOpen=labourSelected?.state==="ACTIVE"?labourSel:null;
  const birthSelected=births.find(b=>b.birthId===birthSel);
  /** Day, clock and instant in the hospital's time zone, not the computer's. */
  const localDate=(iso:string)=>facilityDayOf(iso)??"",localTime=(iso:string)=>facilityClock(iso);
  const instantOf=(day:string,clock:string)=>facilityInstant(day,clock)??new Date(day+"T"+clock).toISOString();
  /** The beds a woman in labour can be given on this page: in service, free and clean, or already held by a woman of the pregnancy list. */
  const bedChoices=(matWards??[]).flatMap(m=>m.beds.filter(b=>b.status!=="OUT_OF_SERVICE"&&(b.assignmentId?preg.some(p=>p.patientId===b.patientId):!(b.waitsForCleaning??((b.meta?.evs??"CLEAN")!=="CLEAN"))))
   .map(b=>({key:b.bedId,wardId:m.ward.wardId,label:(((matWards??[]).length>1?(m.ward.ward+" "):"")+b.bed).slice(0,40),patientId:b.patientId})));
  const sel=(name:string,label:string,opts:[string,string][]):FieldSpec=>({name,label,type:"select",required:true,options:opts,
   // The row that was pressed, else the only possible answer, is chosen already; the list stays to change it.
   value:opts.some(o=>o[0]===formFor)?formFor:opts.length===1?opts[0][0]:undefined});
  /** The moment typed in a form; null when it was left at the moment the form opened, which the service then records itself. */
  const at=(v:Record<string,string>,was:string):string|null=>v.date===localDate(was)&&v.time===localTime(was)?null:instantOf(v.date,v.time);
  const timed=(base:FieldSpec[],iso:string)=>base.map(f=>f.name==="date"?{...f,value:localDate(iso)}:f.name==="time"?{...f,value:localTime(iso)}:f);
  const fieldsFor=(k:MaternityFormKey,base:FieldSpec[]):FieldSpec[]=>{
   if(k==="pregnancy"&&!ancEpisode)return base.filter(f=>f.name!=="record"&&f.name!=="age"); // the woman is picked above the fields
   if(k==="background")return base.map(f=>({...f,value:!ancPreg?f.value:f.name==="edd"?ancPreg.dueDate??"":f.name==="blood"?ancPreg.bloodGroup??"":f.name==="risk"?ancPreg.risk??"":f.value}));
   if(k==="reading")return labourOpen?timed(base,opened):[sel("labourId",w("Woman"),activeLabours.map(x=>[x.labourId,matWho(x.patientId)+" · "+x.bed])),...timed(base,opened)];
   if(k==="correct"&&birthSelected)return timed(base,birthSelected.bornAt).map(f=>f.name==="sex"?{...f,value:birthSelected.babySex}:f.name==="weight"?{...f,value:String(birthSelected.weightGrams)}:f);
   if(k==="pregnancy")return base.map(f=>f.name==="record"?{...f,value:ancEpisode?who(ancEpisode.patient_ref):""}:f.name==="age"?{...f,required:false}:f);
   if(k==="labstart")return [sel("pregnancyId",w("Woman"),preg.filter(p=>!p.delivered&&!p.closedAt&&!activeLabours.some(x=>x.pregnancyId===p.pregnancyId)).map(p=>[p.pregnancyId,matWho(p.patientId)+(p.dueDate?" · "+w("Due date")+" "+showDate(p.dueDate,locale):"")])),
    // A bed of the hospital's own maternity wards: the free ones, and the beds these women already hold. Typed only when no board can be read.
    ...base.map(f=>f.name==="bed"&&bedChoices.length?{...f,type:"select" as const,options:bedChoices.map(b=>[b.key,b.label+(b.patientId?" · "+matWho(b.patientId):"")] as [string,string])}:f)];
   if(k==="birth"){
    // One more baby found after the labour was closed: chosen on purpose from the labours started in the last four days.
    const recent=labours.filter(x=>x.state==="DELIVERED"&&Date.now()-Date.parse(x.startedAt)<4*86400000);
    const names=(x:Labour)=>matWho(x.patientId)+" · "+x.bed+((x.babies??0)>0?" · "+why("baby ","bébé ")+((x.babies??0)+1):"");
    const extra:FieldSpec[]=[{name:"again",label:why("One more baby of a finished delivery","Un bébé de plus après un accouchement terminé"),type:"checkbox"}];
    const all=timed(base,opened);
    return labourOpen?all:[sel("labourId",w("Woman"),[...activeLabours,...recent].map(x=>[x.labourId,names(x)+(x.state==="DELIVERED"?" · "+why("finished","terminé"):"")])),...all,...(recent.length?extra:[])];}
   if(k==="caesarean"&&!labourOpen)return [sel("labourId",w("Woman"),activeLabours.map(x=>[x.labourId,matWho(x.patientId)+" · "+x.bed])),...base];
   if(k==="pncheck"&&view!=="anc"&&!birthSel)return [sel("birthId",w("Mother"),births.map(b=>[b.birthId,matWho(b.motherPatientId)+" · "+showTime(b.bornAt)])),...base];
   if(k==="newbornRegister"){const nb=newbornSel&&newbornDetails(newbornSel);
    const filled=base.map(f=>({...f,value:!nb?f.value:f.name==="date"?localDate(nb.bornAt):f.name==="time"?localTime(nb.bornAt):f.name==="sex"?nb.sex:f.name==="weight"?String(nb.weightGrams):f.value}));
    return nb?filled:[sel("newbornId",w("Baby"),toConfirm.map(x=>[x.newbornId,x.babyRecordNo+" · "+matWho(x.motherPatientId)])),...filled];}
   if(k==="notify")return [sel("birthId",w("Mother"),births.filter(b=>!b.notified).map(b=>[b.birthId,matWho(b.motherPatientId)+" · "+showTime(b.bornAt)])),...base];
   if(k==="tag")return [sel("newbornId",w("Baby"),newborns.map(n=>[n.newbornId,n.babyRecordNo+" · "+matWho(n.motherPatientId)])),
    {name:"motherChecked",label:why("Mother's band checked against the baby","Bracelet de la mère vérifié avec le bébé"),type:"checkbox"},
    {name:"tagApplied",label:why("Baby's tag applied","Bracelet du bébé posé"),type:"checkbox"},...base];
   return base;
  };
  const n=(v:string)=>v===""?null:Number(v);
  /** MA7: the bed of a woman admitted in labour is given by the maternity service itself, in the step that saves the labour (her visit is opened there
   *  when she has none). This only tells the admissions desk which ward was asked when a rule of the hospital leaves the bed to somebody else. */
  const tellDesk=async(patient:string,encounter:string,choice:{wardId:string;label:string}):Promise<boolean>=>{
   const reason=why("In labour","En travail")+" · "+w("Bed")+" "+choice.label;
   const d=await bff("beds","POST","admission-request/"+encounter.toLowerCase(),{idempotencyKey:intent,body:{commandId:intent,patientId:patient.toLowerCase(),wardId:choice.wardId,reason}});
   return d.ok;};
  /** What the service answered about the bed, in words; null when the bed is hers already or was only typed. */
  const bedWords=(admission:string|undefined,waitsFor:string|undefined,label:string,told:boolean):string|null=>{
   const desk=told?why(" The admissions desk has her on its list."," Les admissions l’ont sur leur liste."):why(" Tell the admissions desk."," Prévenez les admissions.");
   if(admission==="BED_TAKEN")return why("Bed "+label+" is taken on the bed board.","Le lit "+label+" est pris sur le tableau des lits.");
   if(admission==="ALREADY_IN_BED")return why("She already holds another bed. Request a transfer to move her to this one.","Elle occupe déjà un autre lit. Demandez un transfert pour la déplacer vers celui-ci.");
   if(admission==="REQUESTED")return (waitsFor==="second_person"?why("The labour is saved and her admission is requested. This hospital asks for a second person to approve an admission: the bed is given after that.","Le travail est enregistré et son admission est demandée. Cet hôpital demande une deuxième personne pour approuver une admission : le lit est attribué ensuite.")
    :waitsFor==="consent_required"?why("The labour is saved and the bed is kept for her. The consent to admission is not recorded yet: the bed is given once it is.","Le travail est enregistré et le lit lui est réservé. Le consentement à l’admission n’est pas encore noté : le lit est attribué ensuite.")
    :why("The labour is saved and the bed is kept for her. You have no right to place a patient in this ward: the ward manager places her.","Le travail est enregistré et le lit lui est réservé. Vous n’avez pas le droit de placer une patiente dans ce service : le responsable du service la place."))+desk;
   if(admission==="NOT_TAKEN")return why("The labour is saved, but the bed is NOT taken on the bed board. Tell the admissions desk.","Le travail est enregistré, mais le lit n’est PAS pris sur le tableau des lits. Prévenez les admissions.");
   return null;};
  const submit=async(k:MaternityFormKey,v:Record<string,string>):Promise<string|null>=>{
   const post=(path:string,body:Record<string,unknown>)=>maternity<unknown>("POST",path,{body,commandId:intent});
   const need=why("Open a woman's record first.","Ouvrez d'abord le dossier d'une patiente.");
   let r;
   switch(k){
    case "pregnancy":{const woman=ancEpisode?.patient_ref??pregPatient;if(!woman)return why("Choose the woman first.","Choisissez d’abord la patiente.");
     r=await post("pregnancies",{patientId:woman.toLowerCase(),gravida:n(v.g),para:n(v.p),dueDate:v.edd||dueDateFromLastPeriod(v.lmp??"")||null,bloodGroup:v.blood||null});break;}
    case "background":if(!ancPreg)return need;if(!v.hiv)return pick(locale,"Fill in: ","Renseignez : ")+w("HIV");
     r=await post("pregnancies/"+ancPreg.pregnancyId+"/background",{expectedVersion:ancPreg.backgroundVersion,hivStatus:v.hiv,risk:v.risk||null,dueDate:v.edd||dueDateFromLastPeriod(v.lmp??"")||null,bloodGroup:v.blood||null});break;
    case "visit":{if(!ancPreg)return need;
     // MA2: the antenatal card boxes go with the visit; an empty box is sent as empty, never as a value.
     const wrong=cardProblem(v,locale);if(wrong)return wrong;
     r=await post("pregnancies/"+ancPreg.pregnancyId+"/visits",{bloodPressure:v.bp,weightKg:n(v.weight),fundalHeightCm:n(v.fundal??""),fetalHeartRate:n(v.fhr??""),note:v.note||null,nextVisitOn:v.next,...cardBody(v)});break;}
    case "labstart":{
     const choice=bedChoices.find(b=>b.key===v.bed),woman=preg.find(p=>p.pregnancyId===v.pregnancyId)?.patientId;
     if(choice?.patientId&&choice.patientId!==woman)return why("Another woman holds this bed. Choose another bed.","Une autre patiente occupe ce lit. Choisissez un autre lit.");
     // MA7: a free bed of the bed board is sent as the bed itself. The service opens or continues her visit, admits her and gives the bed in the
     // step that saves the labour; a bed that is taken or held meanwhile refuses the whole step, so nothing is half saved and another bed is chosen.
     const takes=choice&&!choice.patientId?choice:undefined;
     r=await post("labours",{pregnancyId:v.pregnancyId,bed:choice?.label??v.bed,membranes:v.membranes,
      ...(takes?{bedId:takes.key.toLowerCase(),admissionReason:(why("In labour","En travail")+" · "+w("Bed")+" "+takes.label).slice(0,200)}:{})});
     if(r.ok){
      const adm=r.data as {admission?:string;admissionWaitsFor?:string;encounterId?:string}|null;
      const told=adm?.admission==="REQUESTED"&&!!woman&&!!takes&&typeof adm.encounterId==="string"&&await tellDesk(woman,adm.encounterId,takes);
      setBedNote(takes?bedWords(adm?.admission,adm?.admissionWaitsFor,takes.label,told):null);
      // The bed board of this page shows her bed at once.
      if(takes)void loadBeds(locale);
     }else if(takes)void loadBeds(locale); // the bed was taken or held meanwhile: the list of beds is read again
     break;}
    case "reading":{const lab=labourOpen??v.labourId;if(!lab)return need;r=await post("labours/"+lab+"/readings",{dilationCm:n(v.cm),fetalHeartRate:n(v.fhr),contractionsPer10Min:n(v.contr),bloodPressure:v.bp,note:v.note||null,takenAt:at(v,opened)});if(r.ok&&lab!==labourSel)setLabourSel(lab);break;}
    case "birth":{const lab=labourOpen??v.labourId;if(!lab)return need;
     r=await post("labours/"+lab+"/birth",{mode:v.how,outcome:v.outcome,babySex:v.sex,weightGrams:n(v.weight),apgar1:n(v.a1),apgar5:n(v.a5),bloodLossMl:n(v.loss),placentaComplete:v.placenta==="1",perineum:v.perineum||null,
      bornAt:at(v,opened),lastBaby:v.more!=="1",additionalBaby:v.again==="1"});break;}
    case "pregend":if(!ancPreg)return need;r=await post("pregnancies/"+ancPreg.pregnancyId+"/closure",{reason:v.reason,note:v.note||null});break;
    case "closure":if(!labourSel)return need;r=await post("labours/"+labourSel+"/closure",{reason:v.reason,note:v.note||null});break;
    case "withdraw":if(!labourSel)return need;r=await post("labours/"+labourSel+"/caesarean-withdrawal",{reason:v.why});break;
    case "correct":if(!birthSelected)return need;r=await post("births/"+birthSelected.birthId+"/correction",{bornAt:at(v,birthSelected.bornAt)??birthSelected.bornAt,babySex:v.sex,weightGrams:n(v.weight),reason:v.why});break;
    case "caesarean":{const lab=labourOpen??v.labourId;if(!lab)return need;r=await post("labours/"+lab+"/caesarean",{indication:v.why});break;}
    case "pncheck":{const seen={mother:v.mother,baby:v.baby,bloodLossMl:n(v.loss??""),bloodPressure:v.bp||null,pulse:n(v.pulse??""),temperatureC:n(v.temp??"")};
     if(view==="anc"){if(!ancPreg)return need;r=await post("pregnancies/"+ancPreg.pregnancyId+"/checks",seen);break;}
     const bid=birthSel??v.birthId;if(!bid)return need;r=await post("births/"+bid+"/checks",seen);if(r.ok&&bid!==birthSel)setBirthSel(bid);break;}
    case "newbornRegister":{const nb=newbornSel??toConfirm.find(x=>x.newbornId===v.newbornId);if(!nb)return need;
     // Unchanged date and time send the instant back as it stands, so "corrected" reflects a real change only.
     const was=newbornDetails(nb).bornAt,bornAt=at(v,was)??was;
     r=await post("newborns/"+nb.newbornId+"/confirmation",{bornAt,sex:v.sex,weightGrams:n(v.weight),babyName:v.baby||null,reasonCode:v.reason});break;}
    case "notify":r=await post("births/"+v.birthId+"/notification",{});break;
    case "tag":if(v.motherChecked!=="1"&&v.tagApplied!=="1")return why("Tick what was done: the mother's band, the baby's tag.","Cochez ce qui a été fait : le bracelet de la mère, celui du bébé.");
     r=await post("newborns/"+v.newbornId+"/tag-check",{motherChecked:v.motherChecked==="1",tagApplied:v.tagApplied==="1"});break;
    default:return null;
   }
   if(!r.ok)return refusal(locale,r);
   // A pregnancy older than the list is only in her own answer: read again too, or the next save would use its old version.
   setForm(null);await Promise.all([loadMat(locale),askWoman?loadWoman(askWoman,locale):null]);if(k==="reading"||k==="birth")await loadReadings(k==="birth"&&v.more!=="1"?null:labourSel);if((k==="birth"&&v.more!=="1")||k==="closure")setLabourSel(null);
   if(k==="pncheck"){if(view==="anc"&&ancPreg)await loadAfter(ancPreg.pregnancyId);else await loadBirth(birthSel);}
   if(k==="visit"&&ancPreg)await loadVisits(ancPreg.pregnancyId);
   // Said on the page once the form is closed. A birth names what comes next; a low Apgar score at five minutes is said in red (MA9).
   const born=k==="birth"?r.data as Partial<Birth>|null|undefined:undefined;
   setSaved(k==="birth"?{text:why("Birth recorded.","Naissance enregistrée."),birth:typeof born?.birthId==="string"?born.birthId:"",low:!/still/i.test(born?.outcome??v.outcome)&&apgarLow(born?.apgar5??n(v.a5))}
    :k==="labstart"?{text:why("Admitted in labour.","Admise en travail.")}:k==="reading"?{text:why("Reading saved.","Relevé enregistré.")}:k==="visit"?{text:why("Visit saved.","Visite enregistrée.")}:null);
   return null;
  };
  const tab=(k:MaternityView)=>WARD_ROUTES.maternity+"?view="+k;
  const headFor:Record<MaternityView,{title:string;sub:string;icon:typeof Baby}>={
   anc:{title:w("Antenatal care"),sub:w("Each pregnancy and its visits."),icon:Baby},
   labour:{title:w("Labour ward"),sub:w("Women in labour and the partograph."),icon:HeartPulse},
   births:{title:w("Births and newborns"),sub:w("Every birth, the baby and the mother after birth."),icon:Baby},
   newborn:{title:w("Newborn records"),sub:w("A record number for each baby, checked against the mother."),icon:Baby}};
  /** A form whose list of women or babies is empty: why it is empty, and the page of the step that comes first. */
  const firstStep=(k:MaternityFormKey):ReactNode=>{
   const say=(from:MatList,en:string,fr:string,to?:MaternityView)=><p className="fnote" role="status">{listErr[from]?why("The list for this form could not be read. Close it and press Try again.","La liste de ce formulaire n’a pas pu être lue. Fermez-le et appuyez sur Réessayer."):!listRead[from]?t.loading:why(en,fr)}
    {to&&listRead[from]&&to!==view&&<> <Link className="lnk" href={tab(to)} onClick={()=>setForm(null)}>{headFor[to].title}</Link></>}</p>;
   if(k==="labstart"&&!preg.some(p=>!p.delivered&&!p.closedAt&&!activeLabours.some(x=>x.pregnancyId===p.pregnancyId)))
    return say("pregnancies","No woman with an open pregnancy can be admitted here yet. Register the pregnancy first, under Antenatal care; this also holds for a woman who arrives in labour.","Aucune patiente avec une grossesse ouverte ne peut encore être admise ici. Enregistrez d’abord la grossesse, sous Soins prénatals ; cela vaut aussi pour une patiente qui arrive en travail.","anc");
   if(["reading","caesarean","birth"].includes(k)&&!labourOpen&&!(k==="birth"?fieldsFor(k,[])[0]?.options?.length:activeLabours.length))
    return say("labours","No woman is in labour here yet. Admit her in labour first, on the Labour ward page.","Aucune femme n’est encore en travail ici. Admettez-la d’abord en travail, sur la page Salle de travail.","labour");
   if(k==="notify"&&!births.some(b=>!b.notified))return say("births","No birth waits for its notification.","Aucune naissance n’attend sa déclaration.");
   if(k==="pncheck"&&view!=="anc"&&!birthSel&&!births.length)return say("births","No birth is recorded yet: record the birth first.","Aucune naissance n’est encore enregistrée : notez d’abord la naissance.");
   if(k==="tag"&&!newborns.length)return say("newborns","No newborn record yet. It opens when a live birth is recorded.","Aucun dossier de nouveau-né. Il s'ouvre lorsqu'une naissance vivante est enregistrée.");
   return undefined;
  };
  const formDialog=form&&(()=>{const s=maternityForm(form,locale);const off=unconnected[form];
   const intro=form!=="newbornRegister"?undefined:newbornSel?w("Baby record number")+": "+newbornSel.babyRecordNo+" · "+why("issued by the service; confirm or correct the details.","délivré par le service ; confirmez ou corrigez les détails."):
    toConfirm.length===0?why("No record number waits for confirmation: the midwife checks the mother and the tag first.","Aucun numéro n'attend de confirmation : la sage-femme vérifie d'abord la mère et le bracelet."):
    why("The record number is issued by the service; confirm or correct the details.","Le numéro est délivré par le service ; confirmez ou corrigez les détails.");
   return <FormDialog title={s.title} intro={intro} ok={s.ok} fields={fieldsFor(form,s.fields)} lang={locale} close={w("Close")} notConnected={off}
    notice={form==="pregnancy"&&!ancEpisode?<PatientCombobox id="mat-woman" value={pregPatient} onChange={setPregPatient} lang={locale} label={w("Woman")}/>:
     form==="withdraw"&&labourSelected?.theatreToldAt?<p className="fnote">{why("Theatre already has this request. Call theatre too, so that the team stands down.","Le bloc a déjà reçu cette demande. Appelez aussi le bloc pour que l’équipe soit prévenue.")}</p>:firstStep(form)} onSubmit={off?undefined:(v)=>submit(form,v)} onClose={()=>setForm(null)}/>;})();
  const matError=matErr?<StateMessage kind={mayMat?"unavailable":"denied"} message={matErr} lang={locale} onRetry={mayMat?()=>void loadMat(locale):undefined} retryLabel={t.retry}/>:null;
  const checkMother=why("Check the mother now","Voir la mère maintenant");
  // One red alert component for every reading outside the hospital's limits. The service judges each reading against the hospital's own settings
  // (maternity.pressure.*, maternity.partograph.*) and stamps "alert" on it; no limit is kept here.
  const checkBaby=why("Low Apgar score at 5 minutes: the baby needs help now","Score d’Apgar bas à 5 minutes : le bébé a besoin d’aide maintenant");
  const checkLabour=why("Labour reading outside the limits: see the mother and the baby now","Relevé de travail hors limites : voir la mère et le bébé maintenant");
  const checkVisit=why("Antenatal visit outside the limits: a doctor must see her now","Visite prénatale hors limites : un médecin doit la voir maintenant");
  const highRisk=why("High risk: last visit outside the limits","Risque élevé : dernière visite hors limites");
  const babyAlerts=births.filter(b=>babyNeedsLook(b,Date.now()));
  const labourAlerts=activeLabours.filter(x=>x.lastAlert);
  const visitAlerts=preg.filter(p=>p.lastVisitAlert&&!p.delivered&&!p.closedAt);
  /** The visit that decides the risk of the open record: the latest one. Before the service names it on the pregnancy, the visits read here do. */
  const lastVisit=latestVisit(visits),ancHigh=!!ancPreg&&!ancPreg.delivered&&!ancPreg.closedAt&&(lastVisit?!!lastVisit.alert:!!ancPreg.lastVisitAlert);
  const riskOf=(p:Pregnancy,high:boolean):ReactNode=>high?<span><span className="pill urg">{highRisk}</span>{p.risk?" "+p.risk:""}</span>:(p.risk??"—");
  const readingWords=(fhr:number|null|undefined,bp:string|null|undefined)=>[fhr==null?"":w("Fetal heart")+" "+fhr+"/min",bp?w("Pressure")+" "+bp:""].filter(Boolean).join(" · ");
  /** What the last save did; a birth leads on to the newborn's care. */
  const savedNote=saved&&<div data-maternity-saved="">
   {saved.low&&view!=="births"&&<CriticalAlerts label={checkBaby}><CriticalAlert id={"apgar-saved-"+(saved.birth??"")} title={checkBaby} detail={why("Call for help, keep the baby warm and breathing, and tell the doctor.","Appelez de l’aide, gardez le bébé au chaud et veillez à sa respiration, et prévenez le médecin.")}/></CriticalAlerts>}
   <p className="fnote" role="status">{saved.text}{saved.birth!==undefined&&<> <Link className="lnk" href={tab("births")+(saved.birth?"&id="+encodeURIComponent(saved.birth):"")} onClick={()=>{if(saved.birth)setBirthSel(saved.birth);setSaved(null);}}>{w("Newborn care")}</Link></>}</p>
  </div>;
  const motherAlerts=births.filter(b=>motherNeedsLook(b,Date.now()));
  const printBtnFor=(k:DocKind,label:string)=><button key={k} type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>printDoc(k,label)}><Printer aria-hidden="true"/><span>{label}</span></button>;
  /** Register number, the hospital's patient record number, the name, and which baby of several. */
  const babyLine=(b:Birth)=>[b.babyRecordNo,b.babyPatientNumber&&why("Patient record ","Dossier patient ")+b.babyPatientNumber,b.babyName,(b.babyNumber??1)>1||b.lastBaby===false?why("baby ","bébé ")+(b.babyNumber??1):null].filter(Boolean).join(" · ")||"—";
 const printDoc=(doc:DocKind,title:string)=>{
   const midwife={label:why("Midwife","Sage-femme")},sexOf=(b:Birth)=>w(b.babySex==="F"?"Female":"Male"),facts=(rows:[string,Cell][])=>({type:"facts" as const,rows});
   if(doc==="anc"&&ancPreg)return printNurse({title,subject:[[w("Woman"),{text:matWho(ancPreg.patientId),strong:true}],["G / P",ancPreg.gravida+" / "+ancPreg.para]],signs:[midwife],
    sections:[facts([[w("Due date"),ancPreg.dueDate?showDate(ancPreg.dueDate,locale):notRecorded],[w("Blood group"),groupOf(ancPreg).text],[w("HIV"),ancPreg.hivStatus?stateLabel(ancPreg.hivStatus,locale):null],[w("Risk"),ancPreg.risk]]),
     paperTable([w("Date"),w("Weeks"),w("Pressure"),w("Weight"),w("Fundal height"),w("Fetal heart"),why("Tests and prevention","Examens et prévention"),w("Note")],visits.map(x=>[showTime(x.visitedAt),x.gestationWeeks,x.bloodPressure,x.weightKg,x.fundalHeightCm,x.fetalHeartRate,[cardLine(x,locale),...cardPrompts(x,locale)].filter(Boolean).join(" · "),x.note]),why("Visits","Consultations"))]},locale);
   if(doc==="parto"&&labourSelected){const inOrder=[...readings].sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt));
    return printNurse({title,subject:[[w("Woman"),{text:matWho(labourSelected.patientId),strong:true}],[w("Bed"),labourSelected.bed]],signs:[midwife],
     sections:[facts([[w("Since"),showTime(labourSelected.startedAt)],[w("Membranes"),stateLabel(labourSelected.membranes,locale)]]),
      ...(inOrder.length?[{type:"chart" as const,kind:"line" as const,title:w("Dilation")+" (cm)",points:inOrder.map(x=>({label:showTime(x.recordedAt),value:Number(x.dilationCm)}))}]:[]),
      paperTable([w("Time"),w("Dilation"),w("Fetal heart"),w("Contractions per 10 min"),w("Pressure")],readings.map(x=>[showTime(x.recordedAt),x.dilationCm+" cm",x.fetalHeartRate,x.contractionsPer10Min,x.bloodPressure]),why("Readings","Relevés"))]},locale);}
   if(doc==="birthcert"&&birthSelected)return printNurse({title,number:birthSelected.babyRecordNo??undefined,subject:[[w("Mother"),{text:matWho(birthSelected.motherPatientId),strong:true}],[w("Baby"),babyLine(birthSelected)]],
    warnings:[why("This document is not a birth certificate.","Ce document n'est pas un acte de naissance.")],signs:[midwife,{label:why("Parent","Parent")}],
    sections:[facts([[w("Date"),showTime(birthSelected.bornAt)],[w("Sex"),sexOf(birthSelected)],[w("Weight (g)"),birthSelected.weightGrams],[w("How"),stateLabel(birthSelected.mode,locale)],[w("Outcome"),stateLabel(birthSelected.outcome,locale)]])]},locale);
   if(doc==="babyband"&&birthSelected)return printNurse({kind:"receipt",paper:"80mm",title,subject:[[w("Baby"),{text:babyLine(birthSelected),strong:true}],[w("Mother"),{text:matWho(birthSelected.motherPatientId),strong:true}]],
    sections:[facts([[w("Sex"),sexOf(birthSelected)],[w("Weight (g)"),birthSelected.weightGrams],[why("Born","Né(e)"),showTime(birthSelected.bornAt)]])]},locale);
   if(doc==="birthreg")return printNurse({kind:"list",title,period:period.from||period.to?[period.from,period.to].map(d=>d?showDate(d+"T12:00:00Z",locale):"…").join(" – "):undefined,warnings:cut.includes("births")?[cutWords]:undefined,signs:[midwife,{label:why("Director","Directeur")}],
    sections:[paperTable(["N°",w("Mother"),w("Date"),w("Sex"),{label:w("Weight (g)"),align:"right"},w("Outcome")],births.map(b=>[{text:b.babyRecordNo,note:babyLine(b).split(" · ").filter(x=>x!==b.babyRecordNo&&x!=="—").join(" · ")||undefined},matWho(b.motherPatientId),showTime(b.bornAt),sexOf(b),b.weightGrams,stateLabel(b.outcome,locale)]))]},locale);
  };
  const recordCare=async(item:string)=>{
   if(!birthSel)return;setCareBusy(item);setCareErr(null);
   const r=await maternity<unknown>("POST","births/"+birthSel+"/care",{body:{care:item},commandId:newIntentKey()});
   setCareBusy(null);if(!r.ok){setCareErr(refusal(locale,r));return;}await loadBirth(birthSel);
  };
  const CARE_ITEMS:[NewbornCareItem,string][]=[["VITAMIN_K","Vitamin K"],["EYE_CARE","Eye care"],["BREASTFEEDING","Breastfeeding started"],["BCG","BCG"],["POLIO_0","Polio dose 0"],["HEPATITIS_B","Hepatitis B dose"]];
  // A step taken off the hospital's list since still shows on the birth it was done for.
  const careRows:[string,string][]=[...CARE_ITEMS.map(([k,label]):[string,string]=>[k,w(label)]),...ownCare.map((o):[string,string]=>[o.code,locale==="fr"?o.fr:o.en])];
  for(const c of care)if(!careRows.some(([k])=>k===c.care))careRows.push([c.care,c.care]);
  const careCard=<Card id="mat-ncare" title={w("Newborn care")}>
   {birthSelected&&<Line>{matWho(birthSelected.motherPatientId)+" · "+showTime(birthSelected.bornAt)+(birthSelected.babyRecordNo?" · "+birthSelected.babyRecordNo:"")}</Line>}
   {readNote("care",()=>void loadBirth(birthSel))}
   {reads.care?null:!birthSelected?<Empty>{why("Open a birth to record the newborn care.","Ouvrez une naissance pour noter les soins du nouveau-né.")}</Empty>:
    birthSelected.outcome!=="LIVE_BIRTH"?<Empty>{w("Stillbirth")}</Empty>:
    <Table caption={w("Newborn care")} cols={[w("Care"),w("Done"),""]} rows={careRows.map(([k,label])=>{const done=care.find(c=>c.care===k);
     return {key:k,cells:[label,done?showTime(done.doneAt):<span key="s" className="pill warn">{w("To do")}</span>,
      done||!mayWrite?"":<button key="b" type="button" className="button-secondary b" disabled={careBusy!==null} aria-busy={careBusy===k} onClick={()=>void recordCare(k)}><Check aria-hidden="true"/>{w("Record")}</button>]};})}/>}
   {careErr&&<StateMessage kind="unavailable" message={careErr} lang={locale}/>}
  </Card>;
  const checkCols=[w("Time"),w("Mother"),w("Baby"),w("Blood loss (mL)"),w("Pressure"),why("Mother's pulse","Pouls de la mère"),why("Mother's temperature (°C)","Température de la mère (°C)")];
  const checkRows=(xs:PostnatalCheck[])=>xs.map(c=>({key:c.checkId,cells:[showTime(c.checkedAt),c.alert?<span key="m"><span className="pill warn">{checkMother}</span> {c.mother}</span>:c.mother,c.baby,c.bloodLossMl==null?"—":String(c.bloodLossMl),c.bloodPressure??"—",c.pulse==null?"—":String(c.pulse),c.temperatureC==null?"—":String(c.temperatureC)]}));
  const checksCard=<Card id="mat-pnc" title={w("Mother and baby after birth")} actions={formOpener("pncheck",ClipboardCheck)}>
   {readNote("checks",()=>void loadBirth(birthSel))}
   {reads.checks?null:checks.length===0?<Empty>{birthSelected?w("No check yet."):why("Open a birth to see its checks.","Ouvrez une naissance pour voir ses contrôles.")}</Empty>:
    <Table caption={w("Mother and baby after birth")} cols={checkCols} rows={checkRows(checks)}/>}
  </Card>;
  const hd=headFor[view];
  /** The list is cut and the pregnancy of this address is not in it: nobody may read that as "none registered" and register it twice. */
  const notInList=view==="anc"&&!!id&&!ancPreg&&cut.includes("pregnancies")&&!(ancEpisode&&ofWoman?.patient===ancEpisode.patient_ref);
  return <div lang={locale} data-maternity-drawn="" data-maternity-view={view}><WardShell>
   <Head variant="stock" icon={hd.icon} title={hd.title} sub={hd.sub} actions={<>{boardLink}
    <OutsideShell><label className="fsel" htmlFor="mat-lang"><span>{t.language}</span><select id="mat-lang" aria-label={t.langLabel} value={locale} onChange={e=>setLocale(e.target.value as "en"|"fr")}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></>}/>

   {view==="anc"&&!id&&<>
    {visitAlerts.length>0&&<CriticalAlerts label={checkVisit}>{visitAlerts.map(p=><CriticalAlert key={p.pregnancyId} id={"visit-"+p.pregnancyId} title={checkVisit}
     detail={matWho(p.patientId)+(p.dueDate?" · "+w("Due date")+" "+showDate(p.dueDate,locale):"")} href={tab("anc")+"&id="+encodeURIComponent(p.pregnancyId)} actionLabel={w("Open")}/>)}</CriticalAlerts>}
    <Kpis label={t.anc} items={[
     {key:"anc",icon:Baby,label:t.anc,value:listRead.pregnancies?openPregnancies+(cut.includes("pregnancies")?"+":""):listErr.pregnancies?"—":"…"},
     {key:"occ",icon:HeartPulse,label:t.occupied,value:bedCount(occupiedTotal),tone:occupiedTotal?"warn":undefined},
     {key:"free",icon:BedDouble,label:t.free,value:bedCount(freeTotal)}]}/>
    <Card id="mat-preg" title={why("Pregnancies","Grossesses")} actions={formOpener("pregnancy",ClipboardCheck,true)}>
     {matError}{cutNote("pregnancies")}
     <div className="cx-bar fil"><SearchBox value={pregQuery} onChange={setPregQuery} label={t.search}/></div>
     <PatientCombobox id="mat-preg-woman" value={pregWoman} onChange={setPregWoman} lang={locale} label={why("Find a woman among all pregnancies, also older ones","Chercher une patiente parmi toutes les grossesses, même anciennes")}/>
     <Table caption={why("Pregnancies","Grossesses")} cols={[w("Woman"),"G / P",w("Due date"),w("Blood group"),w("Risk"),""]} rows={preg.filter(p=>!pregWoman||p.patientId.toLowerCase()===pregWoman.toLowerCase()).filter(p=>!pregQuery.trim()||matWho(p.patientId).toLowerCase().includes(pregQuery.trim().toLowerCase())).map(p=>({key:p.pregnancyId,cells:[
      <b key="w">{matWho(p.patientId)}</b>,p.gravida+" / "+p.para,(p.dueDate?showDate(p.dueDate,locale):notRecorded),<span key="g">{groupCell(p)}</span>,<span key="r">{riskOf(p,!!p.lastVisitAlert&&!p.delivered&&!p.closedAt)}</span>,
      <span key="o" className="cx-row">{mayWrite&&!p.delivered&&!p.closedAt&&<Link className="button-primary b" style={{whiteSpace:"nowrap"}} href={tab("anc")+"&do=visit&id="+encodeURIComponent(p.pregnancyId)}><Baby aria-hidden="true"/><span>{w("Antenatal visit")}</span></Link>}
       <Link className="button-secondary b" style={{whiteSpace:"nowrap"}} href={tab("anc")+"&id="+encodeURIComponent(p.pregnancyId)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link></span>]}))}/>
     {pregWoman&&ofWoman?.patient===pregWoman&&ofWoman.items.length===0&&<Empty>{why("No pregnancy is registered for this woman.","Aucune grossesse n’est enregistrée pour cette patiente.")}</Empty>}
     {matRead&&!pregWoman&&preg.length===0&&!matErr&&<Empty>{why("No pregnancy is registered yet.","Aucune grossesse n’est encore enregistrée.")}</Empty>}
    </Card>
    {/* The specialty list needs its own right and module; without them the pregnancies above are the whole page. */}
    {ancPhase!=="denied"&&ancPhase!=="dark"&&<section className="cx-card cx-list" aria-labelledby="mat-anc">
     <div className="cx-bar fil"><h2 id="mat-anc">{t.anc}</h2><small>{t.ancSub}</small></div>
     <div className="cx-bar fil">
      <SearchBox value={query} onChange={setQuery} label={t.search}/>
      <span className="cx-count" role="status">{shown.length} / {episodes.length}</span>
     </div>
     <div className="cx-row" style={{paddingInline:14}}>
      {!noEnrolment&&<Link className="button-secondary b" href={screenPath("M17-S02")}><ClipboardCheck aria-hidden="true"/><span>{why("Specialty enrolment","Inscription en spécialité")}</span></Link>}
      {printBtn}{exportBtn}
     </div>
     {!noEnrolment&&<Line>{t.registerHint}</Line>}
     {ancPhase==="loading"&&<StateMessage kind="loading" message={t.loading} lang={locale}/>}
     {ancPhase==="unauth"&&<StateMessage kind="login" message={t.signin} lang={locale} action={<a href="/login">{locale==="fr"?"Se connecter":"Sign in"}</a>}/>}
     {ancPhase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} lang={locale} onRetry={()=>void loadAnc()} retryLabel={t.retry}/>}
     {ancPhase==="ready"&&(shown.length===0?<Empty>{t.noAnc}</Empty>:<Table caption={t.anc} cols={[t.woman,t.status,t.since,t.nextDue,t.followupsDue,""]} rows={shown.map(e=>({key:e.id,cells:[
      <b key="w">{who(e.patient_ref)}</b>,stateLabel(e.status,locale),e.episode_start?showTime(e.episode_start):"—",e.next_followup_due??"—",String(e.followups_due??0),
      <Link key="o" className="button-secondary b" style={{whiteSpace:"nowrap"}} href={tab("anc")+"&id="+encodeURIComponent(e.id)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link>]}))}/>)}
    </section>}
   </>}

   {view==="anc"&&id&&(()=>{const e=ancEpisode;return <>
    <p className="crumb"><Link className="lnk" href={tab("anc")}>{w("Antenatal care")}</Link> / {ancPreg?matWho(ancPreg.patientId):e?who(e.patient_ref):"…"}</p>
    {savedNote}
    {ancHigh&&ancPreg&&<CriticalAlerts label={checkVisit}><CriticalAlert id={"visit-"+ancPreg.pregnancyId} title={checkVisit}
     detail={matWho(ancPreg.patientId)+(lastVisit?" · "+showTime(lastVisit.visitedAt)+" · "+readingWords(lastVisit.fetalHeartRate,lastVisit.bloodPressure):"")}/></CriticalAlerts>}
    {ancPreg&&!ancPreg.delivered&&!ancPreg.closedAt&&lastVisit&&cardPrompts(lastVisit,locale).map(p=><p key={p} role="note" data-visit-prompt=""><TriangleAlert className="icon-md" aria-hidden="true"/> {p} ({showTime(lastVisit.visitedAt)}, {cardLine(lastVisit,locale)})</p>)}
    <Card id="anc-bg" title={w("Background")} actions={ancPreg?<div className="cx-row">{formOpener("background",ClipboardCheck)}{!ancPreg.delivered&&!ancPreg.closedAt&&formOpener("pregend",DoorClosed)}{printBtnFor("anc",w("Antenatal card"))}</div>:notInList?undefined:formOpener("pregnancy",ClipboardCheck,true)}>
     {(e||ancPreg)&&<Kv rows={[...(e?[[t.status,stateLabel(e.status,locale)],[t.since,e.episode_start?showTime(e.episode_start):"—"],[t.nextDue,e.next_followup_due??"—"]] as [string,ReactNode][]:[]),
      ...(ancPreg?[[w("Pregnancies (gravida)"),String(ancPreg.gravida)],[w("Births (para)"),String(ancPreg.para)],[w("Due date"),(ancPreg.dueDate?showDate(ancPreg.dueDate,locale):notRecorded)],[w("Blood group"),groupCell(ancPreg)],
       [w("HIV"),ancPreg.hivStatus?stateLabel(ancPreg.hivStatus,locale):"—"],[w("Risk"),riskOf(ancPreg,ancHigh)],...(ancPreg.closedAt?[[why("Closed","Close"),showTime(ancPreg.closedAt)+" · "+(maternityForm("pregend",locale).fields[0].options?.find(o=>o[0]===ancPreg.closeReason)?.[1]??"")+(ancPreg.closeNote?" · "+ancPreg.closeNote:"")]]:[])] as [string,ReactNode][]:[])]}/>}
     {matError}
     {matRead&&notInList&&!matErr&&<Line>{why("This pregnancy is not among the 200 most recent. Go back to Antenatal care and choose the woman there.","Cette grossesse n’est pas parmi les 200 plus récentes. Revenez au Suivi prénatal et choisissez-y la patiente.")}</Line>}
     {matRead&&!ancPreg&&!notInList&&!matErr&&<Line>{why("No pregnancy is registered for this woman yet.","Aucune grossesse n'est encore enregistrée pour cette patiente.")}</Line>}
    </Card>
    {ancPreg&&<MaternityPaidFirst pregnancyId={ancPreg.pregnancyId} lang={locale} recorded={visits.length}/>}
    <Card id="anc-visits" title={w("Visits")} actions={<div className="cx-row">{ancPreg&&!ancPreg.closedAt&&formOpener("visit",Baby,true)}{e&&!noVisitScreen&&<Link className="button-secondary b" href={screenPath("M17-P01-S03")} onClick={()=>handOffEpisode(e.id)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link>}</div>}>
     <Table caption={w("Visits")} cols={[w("Date"),w("Weeks"),w("Pressure"),w("Weight"),w("Fundal height"),w("Fetal heart"),why("Tests and prevention","Examens et prévention"),w("Note"),w("Next")]} rows={visits.map(x=>({key:x.visitId,cells:[
      showTime(x.visitedAt),x.gestationWeeks==null?"—":String(x.gestationWeeks),x.alert?<span key="p"><span className="pill urg">{why("Check now","À vérifier")}</span> {x.bloodPressure}</span>:x.bloodPressure,String(x.weightKg),x.fundalHeightCm==null?"—":String(x.fundalHeightCm),x.fetalHeartRate==null?"—":String(x.fetalHeartRate),<span key="c">{cardLine(x,locale)||"—"}{cardPrompts(x,locale).map(p=><span key={p} style={{display:"block"}}><span className="pill warn">{p}</span></span>)}</span>,x.note??"—",x.nextVisitOn?showDate(x.nextVisitOn,locale):"—"]}))}/>
     {ancPreg&&readNote("visits",()=>void loadVisits(ancPreg.pregnancyId))}
     {!reads.visits&&visits.length===0&&!notInList&&<Empty>{ancPreg?why("No visit is recorded yet.","Aucune visite n'est encore enregistrée."):why("Register the pregnancy to record visits.","Enregistrez la grossesse pour noter les visites.")}</Empty>}
    </Card>
    {ancPreg&&<Card id="anc-after" title={why("After a birth elsewhere","Après un accouchement ailleurs")} actions={formOpener("pncheck",HeartPulse)}>
     <small>{why("For a woman who gave birth outside this hospital. A birth in this hospital is followed under Births and newborns.","Pour une femme qui a accouché hors de cet hôpital. Une naissance dans cet hôpital est suivie sous Naissances et nouveau-nés.")}</small>
     {readNote("after",()=>void loadAfter(ancPreg.pregnancyId))}
     {reads.after?null:pregChecks.length===0?<Empty>{w("No check yet.")}</Empty>:<Table caption={why("After a birth elsewhere","Après un accouchement ailleurs")} cols={checkCols} rows={checkRows(pregChecks)}/>}
    </Card>}</>;})()}

   {view==="labour"&&<>
    {savedNote}
    {labourAlerts.length>0&&<CriticalAlerts label={checkLabour}>{labourAlerts.map(x=><CriticalAlert key={x.labourId} id={"labour-"+x.labourId} title={checkLabour}
     detail={matWho(x.patientId)+" · "+w("Bed")+" "+x.bed+" · "+readingWords(x.lastFetalHeartRate,x.lastBloodPressure)}
     href={tab("labour")+"&id="+encodeURIComponent(x.labourId)} actionLabel={w("Open")} onNavigate={(e)=>{e.preventDefault();setLabourSel(x.labourId);}}/>)}</CriticalAlerts>}
    <Kpis label={t.labour} items={[
     {key:"lab",icon:HeartPulse,label:w("In labour"),value:listRead.labours?activeLabours.length:listErr.labours?"—":"…",tone:"urg"},
     {key:"occ",icon:HeartPulse,label:t.occupied,value:bedCount(occupiedTotal),tone:occupiedTotal?"warn":undefined},
     {key:"free",icon:BedDouble,label:t.free,value:bedCount(freeTotal)}]}/>
    <Card id="lab-list" title={w("Labour ward")}>
     {matError}{cutNote("labours")}
     {bedNote&&<p className="fnote" role="status">{bedNote}</p>}
     <Table caption={w("Labour ward")} cols={[w("Woman"),w("Since"),w("Dilation"),w("Fetal heart"),w("State"),""]} rows={activeLabours.map(x=>({key:x.labourId,cells:[
      <b key="w">{matWho(x.patientId)}</b>,showTime(x.startedAt),x.lastDilationCm==null?"—":x.lastDilationCm+" cm",x.lastFetalHeartRate==null?"—":String(x.lastFetalHeartRate),
      <span key="s" className={cx("pill",x.lastAlert?"urg":x.theatreCalledAt&&"warn")}>{x.lastAlert?why("Check now","À vérifier"):x.theatreCalledAt?w("Sent to theatre"):stateLabel(x.state,locale)}</span>,
      <span key="o" className="cx-row">{mayWrite&&<><button type="button" className="button-primary b" style={{whiteSpace:"nowrap"}} aria-haspopup="dialog" onClick={()=>{setLabourSel(x.labourId);openForm("reading");}}><HeartPulse aria-hidden="true"/><span>{w("Labour reading")}</span></button>
        {/* A reading out of range: the call to theatre is one press away on her own row. The indication is always written by a person. */}
        {x.lastAlert&&!x.theatreCalledAt&&<button type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-haspopup="dialog" onClick={()=>{setLabourSel(x.labourId);openForm("caesarean");}}><ClipboardCheck aria-hidden="true"/><span>{w("Call for caesarean")}</span></button>}
        <button type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-haspopup="dialog" onClick={()=>{setLabourSel(x.labourId);openForm("birth");}}><Baby aria-hidden="true"/><span>{w("Record the birth")}</span></button></>}
       <button type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-pressed={labourSel===x.labourId} onClick={()=>setLabourSel(x.labourId)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></button></span>]}))}/>
     {matRead&&activeLabours.length===0&&!matErr&&<Empty>{why("No woman is in labour.","Aucune femme n'est en travail.")}</Empty>}
    </Card>
    <Card id="lab-rec" title={w("Partograph")} actions={<div className="cx-row">{formOpener("labstart",BedDouble)}{formOpener("reading",HeartPulse,true)}{formOpener("birth",Baby)}{formOpener("caesarean",ClipboardCheck)}{labourSelected?.theatreCalledAt&&formOpener("withdraw",Undo2)}{labourSelected&&formOpener("closure",DoorClosed)}{labourSelected&&printBtnFor("parto",w("Partograph"))}</div>}>
     {labourSelected&&<Line>{matWho(labourSelected.patientId)} · <BedMark/>{w("Bed")+" "+labourSelected.bed}</Line>}
     {/* What the birth team must know of the pregnancy, without leaving the partograph. */}
     {labourSelected&&listRead.pregnancies&&(()=>{const p=preg.find(x=>x.pregnancyId===labourSelected.pregnancyId);
      return <Line>{p?["G / P "+p.gravida+" / "+p.para,w("Due date")+": "+((p.dueDate?showDate(p.dueDate,locale):notRecorded)),w("Blood group")+": "+groupOf(p).text,w("HIV")+": "+(p.hivStatus?stateLabel(p.hivStatus,locale):notRecorded),w("Risk")+": "+(p.lastVisitAlert?highRisk+(p.risk?" · "+p.risk:""):p.risk??notRecorded)].join(" · "):why("Her pregnancy record is older than this list: open it under Antenatal care.","Son dossier de grossesse est plus ancien que cette liste : ouvrez-le sous Suivi prénatal.")}</Line>;})()}
     {labourSelected?.theatreCalledAt&&<Line>{w("Sent to theatre")+" · "+showTime(labourSelected.theatreCalledAt)+(labourSelected.theatreIndication?" · "+w("Indication")+": "+labourSelected.theatreIndication:"")}</Line>}
     {labourSelected?.theatreCalledAt&&<p className="fnote" role="status">{labourSelected.theatreToldAt?why("Theatre was told at ","Le bloc a été prévenu à ")+showTime(labourSelected.theatreToldAt):why("Theatre has not confirmed the request yet. Call theatre by phone too.","Le bloc n’a pas encore confirmé la demande. Appelez aussi le bloc par téléphone.")}</p>}
     {(labourSelected?.babies??0)>0&&<Line>{why("Babies already born in this labour: ","Bébés déjà nés dans ce travail : ")+labourSelected?.babies}</Line>}
     <Cols data={readings.map(x=>[showTime(x.recordedAt),Number(x.dilationCm)] as [string,number])} label={w("Partograph")}/>
     <Table caption={w("Readings")} cols={[w("Time"),w("Dilation"),w("Fetal heart"),w("Contractions per 10 min"),w("Pressure"),w("Note")]} rows={readings.map(x=>({key:x.readingId,cells:[
      showTime(x.recordedAt),x.dilationCm+" cm",x.alert?<span key="f"><span className="pill urg">{why("Check now","À vérifier")}</span> {x.fetalHeartRate}</span>:String(x.fetalHeartRate),String(x.contractionsPer10Min),x.bloodPressure,x.note??"—"]}))}/>
     {readNote("readings",()=>void loadReadings(labourSel))}
     {!reads.readings&&readings.length===0&&<Empty>{labourSelected?why("No reading is recorded yet.","Aucun relevé n'est encore enregistré."):why("Open a woman in labour to see her partograph.","Ouvrez une femme en travail pour voir son partogramme.")}</Empty>}
    </Card>
    <Card id="mat-labour" title={t.labour}>
     <small>{t.labourSub}</small>
     {matWards===null?<StateMessage kind="loading" message={t.loading} lang={locale}/>:bedsDenied?<Line>{t.bedsDenied}</Line>:bedsFailed&&matWards.length===0?<StateMessage kind="unavailable" message={t.bedsFailed} lang={locale} onRetry={()=>void loadBeds(locale)} retryLabel={t.retry}/>:
      matWards.length===0?<Line>{t.noWard}</Line>:<>{bedsFailed&&<StateMessage kind="unavailable" message={t.bedsFailed} lang={locale} onRetry={()=>void loadBeds(locale)} retryLabel={t.retry}/>}{matWards.map(m=>{const info=resolveWardInfo(m.ward,locale);
       return <div key={m.ward.wardId}><h3>{info.Icon&&<info.Icon aria-hidden="true"/>}{m.ward.name||m.ward.ward}</h3>
        {m.beds.length===0?<Empty>{t.noBeds}</Empty>:<div className="tiles">{m.beds.map(b=>{const occ=!!b.assignmentId;
         return <div key={b.bedId} className={cx("tile",b.status==="OUT_OF_SERVICE"&&"od")} data-kind={occ?"occupied":"free"}><BedDouble aria-hidden="true"/><b>{t.bed} {b.bed}</b>
          <small>{occ?t.occupied:b.status==="OUT_OF_SERVICE"?stateLabel(b.status,locale):b.waitsForCleaning?why("Free, still to clean","Libre, à nettoyer"):t.free}{b.assignedAt?" · "+t.sinceBed+" "+showTime(b.assignedAt):""}</small>
          {occ&&<small>{bedWho(b.patientId)}</small>}</div>;})}</div>}</div>;})}</>}
    </Card>
   </>}

   {view==="births"&&<>
    {savedNote}
    {babyAlerts.length>0&&<CriticalAlerts label={checkBaby}>{babyAlerts.map(b=><CriticalAlert key={b.birthId} id={"apgar-"+b.birthId} title={checkBaby}
     detail={babyLine(b)+" · "+matWho(b.motherPatientId)+" · "+showTime(b.bornAt)+" · Apgar "+(b.apgar1??"—")+" / "+b.apgar5}
     href={tab("births")+"&id="+encodeURIComponent(b.birthId)} actionLabel={w("Open")} onNavigate={(e)=>{e.preventDefault();setBirthSel(b.birthId);}}/>)}</CriticalAlerts>}
    {motherAlerts.length>0&&<CriticalAlerts label={checkMother}>{motherAlerts.map(b=><CriticalAlert key={b.birthId} id={"mother-"+b.birthId} title={checkMother}
     detail={matWho(b.motherPatientId)+" · "+showTime(b.bornAt)+" · "+(b.lastCheckAt?why("Last check ","Dernier contrôle ")+showTime(b.lastCheckAt):b.placentaComplete===false?w("Placenta complete")+": "+w("No"):w("Blood loss (mL)")+": "+b.bloodLossMl)}
     href={tab("births")} actionLabel={w("Open")} onNavigate={(e)=>{e.preventDefault();setBirthSel(b.birthId);}}/>)}</CriticalAlerts>}
    <Card id="mat-births" title={w("Births and newborns")} actions={<div className="cx-row">{formOpener("birth",Baby,true)}{formOpener("notify",Printer)}{printBtnFor("birthreg",w("Birth register"))}</div>}>
     {matError}{periodFilter}{cutNote("births")}
     <Table caption={w("Births and newborns")} cols={[w("Mother"),w("Time"),w("Baby"),w("Notified"),""]} rows={births.map(b=>({key:b.birthId,cells:[
      <b key="m">{matWho(b.motherPatientId)}</b>,showTime(b.bornAt),b.babyRecordNo?babyLine(b)+" · "+w(b.babySex==="F"?"Female":"Male")+" · "+b.weightGrams+" g":w("Stillbirth"),
      b.notified?<span key="n" className="pill">{why("Yes","Oui")}</span>:mayWrite?<button key="n" type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-haspopup="dialog" onClick={()=>openForm("notify",b.birthId)}><Printer aria-hidden="true"/><span>{why("Notify","Déclarer")}</span></button>:<span key="n" className="pill warn">{w("To do")}</span>,
      <button key="o" type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-pressed={birthSel===b.birthId} onClick={()=>setBirthSel(b.birthId)}><ClipboardCheck aria-hidden="true"/><span>{w("Open")}</span></button>]}))}/>
     {matRead&&births.length===0&&!matErr&&<Empty>{why("No birth is recorded yet.","Aucune naissance n'est encore enregistrée.")}</Empty>}
    </Card>
    {birthSelected&&<Card id="mat-birthrec" title={w("Delivery")}><Kv rows={[[w("How"),stateLabel(birthSelected.mode,locale)],[w("Outcome"),stateLabel(birthSelected.outcome,locale)],
     [w("Blood loss (mL)"),birthSelected.bloodLossMl==null?"—":String(birthSelected.bloodLossMl)],[w("Placenta complete"),birthSelected.placentaComplete==null?"—":w(birthSelected.placentaComplete?"Yes":"No")],
     [w("Perineum"),birthSelected.perineum??"—"],[w("Sex"),w(birthSelected.babySex==="F"?"Female":"Male")],[w("Weight (g)"),String(birthSelected.weightGrams)],
     ["Apgar 1 / 5",birthSelected.apgar1==null?"—":<span key="a">{birthSelected.outcome==="LIVE_BIRTH"&&apgarLow(birthSelected.apgar5)&&<><span className="pill urg">{why("Low at 5 minutes","Bas à 5 minutes")}</span> </>}{birthSelected.apgar1+" / "+(birthSelected.apgar5??"—")}</span>]]}/>
     <div className="cx-row">{printBtnFor("birthcert",w("Birth notification"))}{birthSelected.babyRecordNo&&printBtnFor("babyband",w("Baby wristband"))}{formOpener("correct",PencilLine)}</div>
     {birthSelected.correctedAt&&<Line>{why("Corrected ","Corrigé ")+showTime(birthSelected.correctedAt)+" · "+(birthSelected.correctionReason??"")}</Line>}</Card>}
    {careCard}
    {checksCard}
    <Card id="mat-forms" title={t.births}>
     <small>{t.birthsSub}</small>
     <div className={tileGridClass}>
      {!noBirthScreen&&<Link className="cx-tile" href={screenPath("M17-P01-S02")}><span aria-hidden="true"><ClipboardCheck/></span><div><b>{t.birthRecord}</b><small>{t.birthRecordHint}</small></div></Link>}
      <a className="cx-tile" href="/ui/printables/specialty-team/labor-monitoring-partograph-worksheet" target="_blank" rel="noreferrer"><span aria-hidden="true"><HeartPulse/></span><div><b>{t.partographForm}</b><small>{t.blankForm}</small></div></a>
      <a className="cx-tile" href="/ui/printables/specialty-team/delivery-and-birth-register" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><div><b>{t.birthRegisterForm}</b><small>{t.blankForm}</small></div></a>
      <a className="cx-tile" href="/ui/printables/specialty-team/birth-notification-document" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><div><b>{t.birthNoticeForm}</b><small>{t.blankForm}</small></div></a>
     </div>
    </Card>
   </>}

   {view==="newborn"&&<>
    <Card id="mat-newborn" title={w("Newborn records")} actions={<div className="cx-row">{formOpener("newbornRegister",Baby,true)}{formOpener("tag",ClipboardCheck)}
      <ListButtons l={locale} file="newborns" title={["Newborn records","Dossiers des nouveau-nés"]} cols={[["Mother record","Dossier de la mère"],["Birth date","Date de naissance"],["Baby","Bébé"],["Sex","Sexe"],["Weight (g)","Poids (g)"]]}
       rows={newborns.length?newborns.map(b=>[matWho(b.motherPatientId),showTime(b.confirmedBornAt??b.bornAt),b.babyRecordNo+(b.babyName?" · "+b.babyName:""),w((b.confirmedSex??b.sex)==="F"?"Female":"Male"),String(b.confirmedWeightGrams??b.weightGrams)]):undefined}/></div>}>
     {matError}{periodFilter}{cutNote("newborns")}
     <Table caption={w("Newborn records")} cols={[why("Mother record","Dossier de la mère"),why("Birth date","Date de naissance"),w("Baby"),w("State"),""]} rows={newborns.map(b=>({key:b.newbornId,cells:[
      matWho(b.motherPatientId),showTime(b.confirmedBornAt??b.bornAt),<b key="b">{b.babyRecordNo+(b.babyPatientNumber?" · "+why("Patient record ","Dossier patient ")+b.babyPatientNumber:"")+(b.babyName?" · "+b.babyName:"")+" · "+w((b.confirmedSex??b.sex)==="F"?"Female":"Male")+" · "+(b.confirmedWeightGrams??b.weightGrams)+" g"}</b>,
      b.confirmedAt?why("Number confirmed ","Numéro confirmé ")+showTime(b.confirmedAt)+(b.corrected?" · "+why("details corrected","détails corrigés"):""):!b.tagCheckedAt?"—":b.motherChecked&&b.tagApplied?why("Tag checked ","Bracelet vérifié ")+showTime(b.tagCheckedAt):
       <span key="t" className="pill warn">{b.motherChecked?why("Baby's tag not applied","Bracelet du bébé non posé"):why("Mother not checked","Mère non vérifiée")}</span>,
      <span key="o" className="cx-row">{mayWrite&&!b.confirmedAt&&!(b.motherChecked&&b.tagApplied)&&<button type="button" className="button-primary b" style={{whiteSpace:"nowrap"}} aria-haspopup="dialog" onClick={()=>openForm("tag",b.newbornId)}><Check aria-hidden="true"/><span>{w("Check mother and tag")}</span></button>}
       <button type="button" className="button-secondary b" style={{whiteSpace:"nowrap"}} aria-pressed={birthSel===b.birthId} onClick={()=>setBirthSel(b.birthId)}><ClipboardCheck aria-hidden="true"/><span>{w("Open")}</span></button></span>]}))}/>
     {matRead&&newborns.length===0&&!matErr&&<Empty>{why("No newborn record yet. It opens when a live birth is recorded.","Aucun dossier de nouveau-né. Il s'ouvre lorsqu'une naissance vivante est enregistrée.")}</Empty>}
    </Card>
    {careCard}
    {birthSelected?.babyPatientId?<ChildHealth key={birthSelected.babyPatientId} patientId={birthSelected.babyPatientId} lang={locale}/>:mayMat&&<ChildVaccinesDue lang={locale}/>}
    <Card id="mat-reg" title={t.registers}><Line>{t.registersNote}</Line><div className="cx-row"><Link className="button-secondary b" href={wardViewPath("registers")}><ClipboardCheck aria-hidden="true"/><span>{t.registers}</span></Link></div></Card>
   </>}
   {formDialog}
  </WardShell></div>;
}
