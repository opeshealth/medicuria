"use client";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {useCurrencyName} from "../../lib/billing-and-cashier/currency-name";
import {uuidV4} from "../../lib/uuid";
import {Activity,AlertTriangle,ArrowRightLeft,Ban,BedDouble,BedSingle,Check,ClipboardCheck,Clock,FileText,HeartPulse,LayoutGrid,List,LogOut,Pill,Printer,Search,ShieldCheck,UserPlus,Wallet} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {TransferCommandsPanel} from "../encounters/EncounterCommands";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {CareChartLink} from "../care-chart/CareChartLink";
import {readSavedWard,saveWard} from "../../lib/beds/ward-memory";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ConfirmDialog,PatientBanner,StateMessage,TabList,useConfirmDialog,type TabItem} from "../dashboards/kit";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {projectionNotice,readNotice,type BedProjection} from "../../lib/beds/projection-status";
import {equipmentInfo,resolveWardInfo} from "../../lib/beds/ward-directory";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {CensusPanel,DispositionPanel} from "./AdtPanel";
import {WardAdminPanel} from "./WardAdminPanel";
import {WardRoundsPanel} from "./WardRoundsPanel";
import {DetailPanel} from "../ui/DetailPanel";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";
import {ChartCard,ChartGrid,DrawnHead,ListTools,NotYet,PrintRow,drawnStyles,listIn,printButton} from "../nursing/NursePage";
import {Bars,type ChartRow} from "../dashboards/nurse/NurseCharts";

export type Screen="M04-S04"|"M04-S05";
type Locale="en"|"fr";
type Ward={
 wardId:string;
 ward:string;
 wardNumber?:string;
 name:string;
 specialty?:string;
 floor?:string;
 wing?:string;
 roundingHours?:number|null;
 bedsInService:number;
 bedsOutOfService:number;
 occupied:number;
 free:number;
};
type BedMeta={
 evs:"CLEAN"|"DIRTY"|"IN_PROGRESS";
 iso:"NONE"|"CONTACT"|"DROPLET"|"AIRBORNE";
 cohort:"ANY"|"F"|"M";
 acuity:"STANDARD"|"HIGH"|"CRITICAL";
 expectedDischarge:string;
};
type Bed={
 bedId:string;
 bed:string;
 room?:string;
 status:string;
 revision:number;
 assignmentId:string|null;
 encounterId:string|null;
 patientId:string|null;
 assignedAt:string|null;
 equipment?:string[];
 meta?:Partial<BedMeta>|null;
 /** Revision of the bed's markers on the server (0 = none yet); sent back so a concurrent change is refused, not overwritten. */
 metaRevision?:number;
 lastRoundAt?:string|null;
 lastRoundBy?:string|null;
 nextRoundDueAt?:string|null;
 lastNews2?:number|null;
 clearance?:{
  cleared:boolean;
  netPayableMinor:number;
  unbilledWipMinor:number;
  billedDueMinor:number;
  depositsHeldMinor:number;
  accountId?:string|null;
  currency:string;
 };
};

const ISO_LABEL:Record<BedMeta["iso"],{en:string;fr:string}>={NONE:{en:"none",fr:"aucun"},CONTACT:{en:"contact",fr:"contact"},DROPLET:{en:"droplet",fr:"gouttelettes"},AIRBORNE:{en:"airborne",fr:"air"}};
/** One money format on the bed board: grouped digits in the screen's language, then the hospital's name for the currency (M19 setting "currency_display_names", else the ISO code). XAF has no minor unit. */
const money=(minor:number,currency:string,lang:"en"|"fr",name:(code:string)=>string)=>new Intl.NumberFormat(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:0}).format(minor)+" "+name(currency);
const DEFAULT_META:BedMeta={evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:""};

const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M04-S04",en:"Bed board",fr:"Tableau des lits"},
 {id:"M04-S05",en:"Transfer coordination",fr:"Coordination des transferts"}];
const RELEASE=["DISCHARGED","TRANSFERRED","BED_CHANGE","ASSIGNED_IN_ERROR","DECEASED"] as const;
const dict={
 en:{inpatientsSub:"The same patients as the ward round and medication round",freeBeds:"Free",noFreeBeds:"No free bed on this ward.",carePlans:"Care plans",carePlansSub:"Written by nurses; a second nurse approves",printHandover:"Print handover sheet",printLater:"Printing the handover sheet is not available yet.",scoreChart:"Warning score",checksChart:"Checks still to do",noScores:"No warning score recorded on this ward yet.",
  language:"Language",wards:"Wards and occupancy",beds:"Beds",select:"Select ward",bed:"Bed",state:"State",occupant:"Occupant",since:"Since",patient:"Patient",chosen:"Selected bed",noBed:"No bed selected. Select a bed in the ward map above.",needStay:"Choose the patient and the stay.",needFree:"Select a free, in-service bed.",needOccupied:"Select an occupied bed.",needTarget:"Select a free destination bed.",serviceTitle:"Bed service status",free:"Free",
  occupied:"Occupied",inService:"In service",outOfService:"Out of service",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Bed information could not be loaded.",denied:"Action refused: ",success:"Saved.",invalid:"Check the entered values.",
  warning:"A bed holds one patient and a stay holds one bed. A transfer moves the patient completely or not at all.",
  assignBed:"Assign bed",releaseBed:"Release bed",assign:"Place the patient in this bed",reserve:"Reserve this bed for the admission",reserveHint:"Reserving proposes this bed for the approved admission; the patient is placed in a second step.",reserved:"The bed is reserved for this admission.",needApproval:"The admission must be approved before a bed can be reserved.",alreadyReserved:"A bed is already reserved for this admission.",reserveFailed:"The reservation could not be checked. Try again.",release:"Release the bed",reason:"Release reason",
  takeOut:"Take out of service",putIn:"Return to service",transfer:"Transfer the patient to this bed",transferReason:"Transfer reason",
  pick:"Select a bed first.",noWards:"No wards in your facility.",noBeds:"No beds in this ward.",notCertified:"Bed information is shown as recorded at your hospital.",
  lookup:"Show current bed",found:"Current bed",none:"This stay has no bed at present.",
  all:"All",dirty:"To clean",isolation:"Isolation",filterLabel:"Filter beds by status",searchBeds:"Search bed, bay or occupant",noMatchingBeds:"No beds match the active filter.",
  confirmReleaseTitle:"Confirm bed release",confirmReleaseAction:"Release bed",loading:"Loading…",confirmFor:"for",yes:"Confirm",chart:"Patient chart",vitals:"Vital signs",mar:"Medication chart",discharge:"Discharge",openFor:"Open for this patient",
  roundsTab:"Ward rounds",floorplan:"Floor plan",table:"Table",roundOverdue:"Round overdue",roundOk:"Rounded",noRoundFrequency:"Round frequency not set up",metaSynced:"Cleaning, isolation, cohort, acuity and discharge dates are synced across ward workstations.",
  bedPrep:"Bed preparation & safety",markClean:"Mark clean",selectForTransfer:"Select patient for transfer",transferReady:"Patient selected for transfer. Now select a free destination bed.",
  confirmOutTitle:"Take bed out of service",confirmOutAction:"Take out of service",
  folioBalance:"Running hospital balance",cleared:"Cleared for discharge",balanceDue:"Balance due",wipShort:"Unbilled WIP",openFolio:"Open patient folio",overrideDischarge:"Emergency override release",clearanceBlocked:"Discharge paused pending financial clearance or approved credit."},
 fr:{inpatientsSub:"Les mêmes patients que la tournée et la tournée des médicaments",freeBeds:"Libres",noFreeBeds:"Aucun lit libre dans ce service.",carePlans:"Plans de soins",carePlansSub:"Rédigés par les infirmiers ; un second infirmier approuve",printHandover:"Imprimer la feuille de relève",printLater:"L’impression de la feuille de relève n’est pas encore disponible.",scoreChart:"Score d’alerte",checksChart:"Contrôles restant à faire",noScores:"Aucun score d’alerte enregistré dans ce service pour l’instant.",
  language:"Langue",wards:"Services et occupation",beds:"Lits",select:"Choisir le service",bed:"Lit",state:"État",occupant:"Occupant",since:"Depuis",patient:"Patient",chosen:"Lit sélectionné",noBed:"Aucun lit sélectionné. Choisissez un lit dans le plan ci-dessus.",needStay:"Choisissez le patient et le séjour.",needFree:"Sélectionnez un lit libre et en service.",needOccupied:"Sélectionnez un lit occupé.",needTarget:"Sélectionnez un lit de destination libre.",serviceTitle:"État de service du lit",free:"Libre",
  occupied:"Occupé",inService:"En service",outOfService:"Hors service",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Les informations sur les lits n'ont pas pu être chargées.",denied:"Action refusée : ",success:"Enregistré.",invalid:"Vérifiez les valeurs saisies.",
  warning:"Un lit accueille un seul patient et un séjour occupe un seul lit. Un transfert déplace le patient entièrement ou pas du tout.",
  assignBed:"Attribuer un lit",releaseBed:"Libérer un lit",assign:"Placer le patient dans ce lit",reserve:"Réserver ce lit pour l’admission",reserveHint:"La réservation propose ce lit pour l’admission approuvée ; le patient est placé dans un second temps.",reserved:"Le lit est réservé pour cette admission.",needApproval:"L’admission doit être approuvée avant de réserver un lit.",alreadyReserved:"Un lit est déjà réservé pour cette admission.",reserveFailed:"La réservation n’a pas pu être vérifiée. Réessayez.",release:"Libérer le lit",reason:"Motif de sortie du lit",
  takeOut:"Mettre hors service",putIn:"Remettre en service",transfer:"Transférer le patient vers ce lit",transferReason:"Motif du transfert",
  pick:"Sélectionnez d'abord un lit.",noWards:"Aucun service dans votre établissement.",noBeds:"Aucun lit dans ce service.",notCertified:"Les informations de lit sont affichées telles qu'enregistrées dans votre établissement.",
  lookup:"Afficher le lit actuel",found:"Lit actuel",none:"Ce séjour n'a pas de lit pour le moment.",
  all:"Tous",dirty:"À nettoyer",isolation:"Isolement",filterLabel:"Filtrer les lits par état",searchBeds:"Rechercher un lit, secteur ou occupant",noMatchingBeds:"Aucun lit ne correspond au filtre actif.",
  confirmReleaseTitle:"Confirmer la libération du lit",confirmReleaseAction:"Libérer le lit",loading:"Chargement…",confirmFor:"pour",yes:"Confirmer",chart:"Dossier patient",vitals:"Signes vitaux",mar:"Feuille d'administration",discharge:"Sortie",openFor:"Ouvrir pour ce patient",
  roundsTab:"Tournées",floorplan:"Plan",table:"Tableau",roundOverdue:"Tournée en retard",roundOk:"Visité",noRoundFrequency:"Fréquence des tournées non configurée",metaSynced:"Les repères de nettoyage, d'isolement, de cohorte, d'acuité et de sortie sont synchronisés sur le service.",
  bedPrep:"Préparation & sécurité du lit",markClean:"Marquer propre",selectForTransfer:"Sélectionner pour transfert",transferReady:"Patient sélectionné pour le transfert. Choisissez maintenant un lit de destination libre.",
  confirmOutTitle:"Mettre le lit hors service",confirmOutAction:"Mettre hors service",
  folioBalance:"Encours hospitalier",cleared:"Quitus financier valide",balanceDue:"Solde à régler",wipShort:"En-cours 4181",openFolio:"Ouvrir le folio patient",overrideDischarge:"Libération d’urgence (dérogation)",clearanceBlocked:"Sortie suspendue en attente de règlement financier ou d’exonération."}
} as const;
type BedFilter="all"|"free"|"occupied"|"dirty"|"isolation"|"out";

/** The ward number is shown only when it differs from the ward code, and the name only when it differs too, so "W-07" never appears twice. */
const sameCode=(a:string|null|undefined,b:string|null|undefined)=>!!a&&!!b&&a.trim().toUpperCase()===b.trim().toUpperCase();
const wardHead=(number:string|null|undefined,code:string)=>number&&number.trim()&&!sameCode(number,code)?number.trim()+" · "+code:code;
/** L-07: a heading shows the ward name only; without a name it falls back to the number or code. */
const wardTitle=(number:string|null|undefined,code:string,name?:string|null)=>name&&name.trim()?name.trim():wardHead(number,code);
/** fixedWard: the ward page (/workforce/wards/<ward>) shows one ward only, opens on the bed grid and titles the page with the ward. */
export function BedBoard({screen,fixedWard}:{screen:Screen;fixedWard?:string}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const currencyName=useCurrencyName(lang);
 const [wards,setWards]=useState<Ward[]>([]),[ward,setWard]=useState<string>(""),[beds,setBeds]=useState<Bed[]>([]),[bed,setBed]=useState<Bed|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [source,setSource]=useState<{asOf?:string;bedProjection?:BedProjection;readAt:number}|null>(null),[tick,setTick]=useState(()=>Date.now());
 const [f,setF]=useState({encounter:"",patient:"",releaseReason:"DISCHARGED" as typeof RELEASE[number],transferReason:"BED_CHANGE" as "BED_CHANGE"|"TRANSFERRED"});
 const [bedFilter,setBedFilter]=useState<BedFilter>("all");
 const [bedQuery,setBedQuery]=useState("");
 // Patients are always a list (owner rule): the board opens on the patient list; the floor plan of empty and occupied beds stays one tab away.
 const [bedView,setBedView]=useState<"grid"|"table"|"rounds">(fixedWard?"grid":"table");
 const [evsMeta,setEvsMeta]=useState<Record<string,BedMeta>>({});
 const [confirmRelease,setConfirmRelease]=useState(false);
 const [confirmOutOfService,setConfirmOutOfService]=useState(false);
 const [clearanceBlocked,setClearanceBlocked]=useState<{route:string;body:Record<string,unknown>} | null>(null);
 const {ask,dialog}=useConfirmDialog(lang),chosenName=usePatientIdentities(uuid.test(f.patient)?[f.patient]:[]);

 const metaOf=(b:Bed):BedMeta=>{
  const local=evsMeta[b.bedId];
  return {...DEFAULT_META,...(b.meta??{}),...(local??{})};
 };

 const safetyNotesFor=(b:Bed|null)=>{
  if(!b)return "";
  const m=metaOf(b);
  const warnings:string[]=[];
  if(m.evs!=="CLEAN")warnings.push(lang==="fr"?"Lit non nettoyé":"Bed is not marked CLEAN");
  if(m.iso!=="NONE")warnings.push(lang==="fr"?`Précaution d'isolement : ${ISO_LABEL[m.iso].fr}`:`Isolation precaution: ${ISO_LABEL[m.iso].en}`);
  if(m.cohort!=="ANY")warnings.push(lang==="fr"?`Cohorte requise : ${m.cohort==="F"?"femmes":"hommes"}`:`Cohort restriction: ${m.cohort==="F"?"female":"male"}`);
  return warnings.length?` ⚠ ${warnings.join(" · ")}`:"";
 };

 const sure=(label:string)=>ask({
  title:label,
  message:label+(bed?" ("+t.bed+" "+bed.bed+")":"")+" "+t.confirmFor+" "+patientLabel(chosenName[f.patient],lang)+(lang==="fr"?" ?":"?")+safetyNotesFor(bed),
  confirmLabel:t.yes,
  tone:safetyNotesFor(bed)?"danger":"primary"
 });
 const current=screens.find(x=>x.id===screen)!;

 const setMeta=async(b:Bed,patch:Partial<BedMeta>)=>{
  // The new cleaning, isolation or cohort marker is shown only after the service confirms it (no optimistic change).
  const next={...metaOf(b),...patch};
  const r=await bff<{bedId:string;metaRevision:number;meta:BedMeta}>("beds","POST","bed-meta/"+b.bedId,{body:{expectedRevision:b.metaRevision??0,...next}});
  if(r.ok){
   const savedMeta=r.data.meta??next;const metaRevision=r.data.metaRevision;
   setEvsMeta(m=>({...m,[b.bedId]:savedMeta}));
   setBeds(list=>list.map(x=>x.bedId===b.bedId?{...x,meta:savedMeta,metaRevision}:x));
   setBed(cur=>cur?.bedId===b.bedId?{...cur,meta:savedMeta,metaRevision}:cur);
   setNotice(t.success);
  }else{
   setNotice(t.denied+serverMessage(r.error,lang));
   // Someone else changed this bed's markers: show theirs instead of overwriting them.
   if(r.status===409&&ward)void loadBeds(ward);
  }
 };

 // Ward epoch: only the reply for the ward chosen last is shown, so ward A's beds never appear under ward B.
 const bedsEpoch=useRef(0);
 const loadBeds=useCallback(async(id:string)=>{
  const epoch=++bedsEpoch.current;
  const r=await bff<{beds:Bed[]}>("beds","GET","board/"+id);
  if(epoch!==bedsEpoch.current)return;
  if(r.ok){
   setBeds(r.data.beds);
   setEvsMeta({});
   setBed(p=>r.data.beds.find(b=>b.bedId===p?.bedId)||null);
  }else{
   setBeds([]);setBed(null);setWard("");setNotice(t.denied+serverMessage(r.error,lang));
  }
 },[t.denied,lang]);

 const load=useCallback(async()=>{
  const r=await bff<{wards:Ward[];asOf?:string;bedProjection?:BedProjection}>("beds","GET","occupancy");
  if(r.ok){const readAt=Date.now();setWards(r.data.wards);setSource({asOf:r.data.asOf,bedProjection:r.data.bedProjection,readAt});setTick(readAt);setState("ready");}
  else{setWards([]);setWard("");setBeds([]);setBed(null);setSource(null);setNotice(serverMessage(r.error,lang));setState(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[lang]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const id=setInterval(()=>setTick(Date.now()),15000);return()=>clearInterval(id);},[]);
 const refresh=async()=>{await load();if(ward)await loadBeds(ward);};
 useAutoRefresh(refresh,state==="ready"&&!busy);
 const at=(d:Date)=>showTime(d,{seconds:true});
 const feed=source&&projectionNotice(source.bedProjection,lang,at),read=source&&readNotice(source.asOf,source.readAt,tick,lang,at);
 const chooseWard=async(id:string)=>{bedsEpoch.current++;autoSelected.current="";setWard(id);setBed(null);setBeds([]);if(id)saveWard(id);if(id)await loadBeds(id);};

 const initialPatientRef=useRef<string|null>(null);
 const initialWardRef=useRef<string|null>(null);
 /** The patient handed over by the screen before (in memory); the ward rounds open on that patient's bed too. */
 const [handedPatient,setHandedPatient]=useState("");
 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  const qWard=q.get("ward");
  if(fixedWard&&uuid.test(fixedWard))initialWardRef.current=fixedWard.toLowerCase();
  else if(qWard&&uuid.test(qWard))initialWardRef.current=qWard.toLowerCase();
  if(q.get("tab")==="rounds")setBedView("rounds");
  // The shared hand-over: in memory, read once; an older address with identifiers is honoured once and cleaned.
  const handed=takeActivePatient();
  const pat=handed?.patient??"",enc=handed?.encounter??"";
  if(pat){initialPatientRef.current=pat;setHandedPatient(pat);setF(s=>({...s,patient:s.patient||pat,encounter:s.encounter||enc}));}
 },[]);

 const opened=useRef(false);
 useEffect(()=>{
  if(opened.current||state!=="ready"||!wards.length)return;
  opened.current=true;
  const saved=readSavedWard();
  const target=wards.find(w=>w.wardId===initialWardRef.current)
   ??wards.find(w=>w.wardId===saved)
   ??wards.find(w=>w.occupied>0)
   ??wards[0];
  setWard(target.wardId);
  void loadBeds(target.wardId);
 },[state,wards,loadBeds]);

 useEffect(()=>{
  if(!initialPatientRef.current||!beds.length||bed)return;
  const match=beds.find(b=>b.patientId?.toLowerCase()===initialPatientRef.current);
  if(match){setBed(match);initialPatientRef.current=null;}
 },[beds,bed]);
 // Choosing a ward on the bed board opens its most urgent patient: the first occupied bed whose round is overdue, else the first occupied bed.
 // Once per ward load, never over a bed the user picked, and never on the movement screen, where a selection fills the transfer form.
 const autoSelected=useRef("");
 useEffect(()=>{
  if(screen!=="M04-S04"||!ward||!beds.length||bed||initialPatientRef.current||autoSelected.current===ward)return;
  autoSelected.current=ward;
  const now=Date.now(),stays=beds.filter(b=>b.patientId&&b.encounterId);
  const first=stays.find(b=>b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<now)??stays[0];
  if(first)setBed(first);
 },[screen,ward,beds,bed]);

 const who=usePatientIdentities(beds.flatMap(b=>b.patientId?[b.patientId]:[]));
 const bedAllergy=usePatientAllergyStatus(bed?.patientId,lang);
 const occupantOf=(b:Bed)=>b.patientId?patientLabel(who[b.patientId],lang):"—";
 const stateOf=(b:Bed)=>b.status==="OUT_OF_SERVICE"?t.outOfService:b.assignmentId?t.occupied:t.free;

 // One command id per user intent (route + target + choices); kept across retries, dropped only after a definite success.
 const intents=useRef<Record<string,string>>({});
 const commandFor=(intent:string)=>(intents.current[intent]??=uuidV4());
 const run=async(route:string,body:object,intent?:string)=>{
  if(busy)return;setBusy(true);setNotice("");setClearanceBlocked(null);
  try{
   const key=intent?commandFor(intent):undefined;
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body,...(key?{idempotencyKey:key}:{})});
   if(intent&&(r.ok||(r.status>0&&r.status<500)))delete intents.current[intent];
   if(!r.ok){
    if(r.error==="financial_clearance_required"&&route.startsWith("release/"))setClearanceBlocked({route,body:body as Record<string,unknown>});
    setNotice(t.denied+serverMessage(r.error,lang));
    return;
   }
   setNotice(t.success);
   announceQueueChanged();
   await load();if(ward)await loadBeds(ward);
   return true;
  }finally{setBusy(false);}
 };

 const stay=uuid.test(f.encounter)&&uuid.test(f.patient);
 const free=!!bed&&!bed.assignmentId&&bed.status==="IN_SERVICE";
 const assignWhy=!free?t.needFree:!stay?t.needStay:"";
 const transferWhy=!free?t.needTarget:!uuid.test(f.encounter)?t.needStay:"";
 const bedOnBoard=(b:Bed|null)=>!!b&&beds.some(x=>x.bedId===b.bedId);
 /** AC-06: reserve the selected free bed for an approved admission (encounter.propose_bed on the encounter's governed command path, at the
  *  revision just read). One command id per stay and bed, kept until the service answers. */
 const reserve=async()=>{
  if(assignWhy||!bed||!bedOnBoard(bed)){setNotice(assignWhy||t.pick);return;}
  if(busy)return;
  const base="/api/clinical/longitudinal/"+f.patient.toLowerCase()+"/"+f.encounter.toLowerCase();
  setBusy(true);setNotice("");
  try{
   const read=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(read.status!==200){setNotice(t.denied+serverMessage(read.status===403?"permission_denied":read.status===404?"not_found":"request_failed",lang));return;}
   const j=await read.json() as {patientId?:string;encounterId?:string;data?:{revision?:number;admissionApproved?:boolean;bedProposed?:boolean}};
   if(j.patientId!==f.patient.toLowerCase()||j.encounterId!==f.encounter.toLowerCase()||!Number.isSafeInteger(j.data?.revision)){setNotice(t.reserveFailed);return;}
   if(j.data?.admissionApproved!==true){setNotice(t.needApproval);return;}
   if(j.data?.bedProposed===true){setNotice(t.alreadyReserved);return;}
   const intent=["reserve",f.encounter.toLowerCase(),bed.bedId].join("|");
   const r=await fetch(base+"/adt-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({commandId:commandFor(intent),expectedRevision:j.data!.revision,operation:"encounter.propose_bed",inputs:{bedId:bed.bedId}})});
   if(r.status===200){delete intents.current[intent];setNotice(t.reserved);return;}
   let code="request_failed";try{const e=await r.json() as {error?:string};if(typeof e.error==="string")code=e.error;}catch{/* keep the generic code */}
   setNotice(t.denied+serverMessage(code,lang));
  }catch{setNotice(t.reserveFailed);}
  finally{setBusy(false);}
 };
 const assign=()=>{if(assignWhy){setNotice(assignWhy);return;}
  if(!bedOnBoard(bed)){setNotice(t.pick);return;}
  const intent=["assign",bed!.bedId,f.encounter.toLowerCase(),f.patient.toLowerCase()].join("|");
  void run("assign/"+bed!.bedId,{commandId:commandFor(intent),encounterId:f.encounter.toLowerCase(),patientId:f.patient.toLowerCase()},intent).then(ok=>{if(ok)setBedForm("");});};
 const release=()=>{if(!bed||!bed.assignmentId){setNotice(t.needOccupied);return;}
  setConfirmRelease(true);};
 const executeRelease=()=>{
  setConfirmRelease(false);
  if(!bed||!bed.assignmentId)return;
  const intent=["release",bed.assignmentId,f.releaseReason].join("|");
  void run("release/"+bed.assignmentId,{commandId:commandFor(intent),reason:f.releaseReason},intent).then(ok=>{if(ok)setBedForm("");});
 };
 const service=(inService:boolean)=>{
  if(!bed){setNotice(t.pick);return;}
  if(!inService){setConfirmOutOfService(true);return;}
  void run("service/"+bed.bedId,{expectedRevision:bed.revision,inService:true},["service",bed.bedId,bed.revision,"in"].join("|"));
 };
 const executeOutOfService=()=>{
  setConfirmOutOfService(false);
  if(!bed)return;
  void run("service/"+bed.bedId,{expectedRevision:bed.revision,inService:false},["service",bed.bedId,bed.revision,"out"].join("|"));
 };
 const transfer=()=>{if(transferWhy){setNotice(transferWhy);return;}
  if(!bedOnBoard(bed)){setNotice(t.pick);return;}
  const intent=["transfer",f.encounter.toLowerCase(),bed!.bedId,f.transferReason].join("|");
  void run("transfer/"+f.encounter.toLowerCase(),{commandId:commandFor(intent),toBedId:bed!.bedId,reason:f.transferReason},intent);};
 const lookup=async()=>{
  if(!uuid.test(f.encounter)){setNotice(t.needStay);return;}
  const r=await bff<{ward:string;bed:string}>("beds","GET","placement/"+f.encounter.toLowerCase());
  setNotice(r.ok?t.found+": "+r.data.ward+" / "+r.data.bed:r.status===404?t.none:t.denied+serverMessage(r.error,lang));
 };

 const activeWard=wards.find(w=>w.wardId===ward);
 const activeWardInfo=activeWard?resolveWardInfo(activeWard,lang):null;
 const bedKind=(b:Bed):"free"|"occupied"|"out"=>b.status==="OUT_OF_SERVICE"?"out":b.assignmentId?"occupied":"free";
 const dirtyBedsCount=beds.filter(b=>metaOf(b).evs!=="CLEAN").length;
 const isoBedsCount=beds.filter(b=>metaOf(b).iso!=="NONE").length;
 const freeCleanCount=beds.filter(b=>bedKind(b)==="free"&&metaOf(b).evs==="CLEAN").length;
 const overdueRoundsCount=beds.filter(b=>Boolean(b.patientId&&b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<tick)).length;
 const wardOccPct=activeWard&&activeWard.bedsInService>0?Math.round((activeWard.occupied/activeWard.bedsInService)*100):0;
 const wardPressure=activeWard&&activeWard.bedsInService>0&&activeWard.free===0?"full":wardOccPct>=85?"high":"ok";

 const bedTabs:TabItem<BedFilter>[]=[
  {key:"all",label:t.all,count:beds.length},
  {key:"free",label:t.free,count:beds.filter(b=>bedKind(b)==="free").length},
  {key:"occupied",label:t.occupied,count:beds.filter(b=>bedKind(b)==="occupied").length},
  {key:"dirty",label:t.dirty,count:dirtyBedsCount,urgent:dirtyBedsCount>0},
  {key:"isolation",label:t.isolation,count:isoBedsCount,urgent:isoBedsCount>0},
  {key:"out",label:t.outOfService,count:beds.filter(b=>bedKind(b)==="out").length,urgent:true}
 ];

 const q=bedQuery.trim().toLowerCase();
 const visibleBeds=beds.filter(b=>{
  const m=metaOf(b);
  if(bedFilter==="dirty"&&m.evs==="CLEAN")return false;
  else if(bedFilter==="isolation"&&m.iso==="NONE")return false;
  else if((bedFilter==="free"||bedFilter==="occupied"||bedFilter==="out")&&bedKind(b)!==bedFilter)return false;
  if(!q)return true;
  return b.bed.toLowerCase().includes(q)||(b.room??"").toLowerCase().includes(q)||occupantOf(b).toLowerCase().includes(q);
 });

 // Group visible beds by room/bay for clear spatial floor plan
 const groupedBays=useMemo(()=>{
  const map=new Map<string,Bed[]>();
  for(const b of visibleBeds){
   const key=b.room?.trim()||(lang==="fr"?"Secteur principal":"Main Bay");
   const arr=map.get(key);
   if(arr)arr.push(b);else map.set(key,[b]);
  }
  return [...map.entries()];
 },[visibleBeds,lang]);

 /** Opens the patient's work on another screen: the patient and the stay travel in memory, the address carries the screen only. */
 const bedsideLink=(target:string,patientId:string,encounterId:string|null,label:ReactNode)=>
  <PatientTaskLink key={target} screen={target} patient={patientId} encounter={encounterId} className={bb.bedsideChip}>{label}</PatientTaskLink>;

 // The chosen bed's detail opens in the detail panel over the board (full screen on a phone), never below the bed list.
 const [bedSheet,setBedSheet]=useState(false);
 // Assign and release open their forms in the detail panel: from the page actions or from the chosen bed's panel, never under the board.
 const [bedForm,setBedForm]=useState<""|"assign"|"release">("");
 const openBedForm=(kind:"assign"|"release")=>{setBedSheet(false);setBedForm(kind);};
 const selectBed=(b:Bed)=>{
  setBedSheet(true);
  setBed(b);
  if(screen==="M04-S05"&&b.patientId&&b.encounterId&&!f.encounter){
   setF(s=>({...s,patient:b.patientId!,encounter:b.encounterId!}));
  }
 };

 const chosenBedMeta=bed?metaOf(bed):null;
 const chosenBed=<>
  <p role="status">{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):""):t.noBed}</p>
  <DetailPanel open={bedSheet&&!!bed} onClose={()=>setBedSheet(false)} closeLabel={lang==="fr"?"Fermer":"Close"} wide
   title={bed?t.bed+" "+bed.bed+(bed.room?" ("+bed.room+")":""):t.noBed}>
  {bed&&<p className={styles.muted}>{stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):"")}</p>}
  {bed?.patientId&&<>
   <PatientBanner
    name={occupantOf(bed)}
    location={`${activeWard?`${wardHead(activeWardInfo?.wardNumber,activeWard.ward)} · `:""}${t.bed} ${bed.bed}`}
    demographics={bed.assignedAt?`${t.since}: ${showTime(bed.assignedAt)}`:undefined}
    allergy={bedAllergy}
    lang={lang}
   />
   <nav className={styles.actions} aria-label={t.openFor}>
    {bedsideLink("M05-S01",bed.patientId,bed.encounterId,<><FileText aria-hidden="true"/>{t.chart}</>)}
    {bedsideLink("M06-S01",bed.patientId,bed.encounterId,<><Activity aria-hidden="true"/>{t.vitals}</>)}
    {bedsideLink("M09-S01",bed.patientId,bed.encounterId,<><Pill aria-hidden="true"/>{t.mar}</>)}
    <CareChartLink patient={bed.patientId} encounter={bed.encounterId} lang={lang} className={bb.bedsideChip}/>
    {bedsideLink("M04-S06",bed.patientId,bed.encounterId,<><LogOut aria-hidden="true"/>{t.discharge}</>)}
    {bed.encounterId&&<button type="button" className={bb.bedsideChip} onClick={()=>{
     setF(s=>({...s,patient:bed.patientId!,encounter:bed.encounterId!}));
     setNotice(t.transferReady);setBedSheet(false);
    }}><ArrowRightLeft aria-hidden="true"/>{t.selectForTransfer}</button>}
    {screen==="M04-S04"&&bed.assignmentId&&<button type="button" className={bb.bedsideChip} aria-haspopup="dialog" onClick={()=>openBedForm("release")}><LogOut aria-hidden="true"/>{t.releaseBed}</button>}
   </nav>
   {bed.clearance&&<div className={bb.clearanceBox} data-cleared={bed.clearance.cleared?"true":"false"}>
    <div className={bb.clearanceMeta}>
     {bed.clearance.cleared?<ShieldCheck size={16} aria-hidden="true"/>:<AlertTriangle size={16} aria-hidden="true"/>}
     <strong>{t.folioBalance}: {money(bed.clearance.netPayableMinor,bed.clearance.currency,lang,currencyName)}</strong>
     <span>({t.wipShort}: {money(bed.clearance.unbilledWipMinor,bed.clearance.currency,lang,currencyName)})</span>
     <span>· {bed.clearance.cleared?t.cleared:t.balanceDue}</span>
    </div>
    <Link href={`${screenPath("M19-S01")}?tab=folios&patientId=${bed.patientId.toLowerCase()}${bed.clearance.accountId?`&accountId=${bed.clearance.accountId}`:""}`} className={bb.bedsideChip}>
     <Wallet size={14} aria-hidden="true"/>{t.openFolio}
    </Link>
   </div>}
  </>}
  {screen==="M04-S04"&&bed&&!bed.assignmentId&&bed.status==="IN_SERVICE"&&<div className={styles.actions}><button type="button" className="button-primary" data-bed-assign="" aria-haspopup="dialog" onClick={()=>openBedForm("assign")}><UserPlus aria-hidden="true"/>{t.assignBed}</button></div>}
  {bed&&chosenBedMeta&&<div className={bb.inspectorBox}>
   <div className={bb.inspectorHead}>
    <span>{t.bedPrep} · {bed.bed}</span>
    {chosenBedMeta.evs!=="CLEAN"&&!bed.assignmentId&&<button type="button" className={bb.bedsideChip} onClick={()=>void setMeta(bed,{evs:"CLEAN"})}><Check aria-hidden="true"/>{t.markClean}</button>}
   </div>
   <div className={bb.metaControls}>
    <label><span>{lang==="fr"?"Nettoyage":"Cleaning"}</span>
     <select aria-label={`${bed.bed} ${lang==="fr"?"Nettoyage":"Cleaning"}`} value={chosenBedMeta.evs} onChange={e=>void setMeta(bed,{evs:e.target.value as "CLEAN"|"DIRTY"|"IN_PROGRESS"})}>
      <option value="CLEAN">{lang==="fr"?"Propre":"Clean"}</option>
      <option value="DIRTY">{lang==="fr"?"À nettoyer":"To clean"}</option>
      <option value="IN_PROGRESS">{lang==="fr"?"En cours":"In progress"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Isolement":"Isolation"}</span>
     <select aria-label={`${bed.bed} ${lang==="fr"?"Isolement":"Isolation"}`} value={chosenBedMeta.iso} onChange={e=>void setMeta(bed,{iso:e.target.value as "NONE"|"CONTACT"|"DROPLET"|"AIRBORNE"})}>
      <option value="NONE">{lang==="fr"?"Aucun":"None"}</option>
      <option value="CONTACT">{lang==="fr"?"Contact":"Contact"}</option>
      <option value="DROPLET">{lang==="fr"?"Gouttelettes":"Droplet"}</option>
      <option value="AIRBORNE">{lang==="fr"?"Air":"Airborne"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Cohorte":"Cohort"}</span>
     <select aria-label={`${bed.bed} ${lang==="fr"?"Cohorte":"Cohort"}`} value={chosenBedMeta.cohort} onChange={e=>void setMeta(bed,{cohort:e.target.value as "ANY"|"F"|"M"})}>
      <option value="ANY">{lang==="fr"?"Indifférent":"Any"}</option><option value="F">{lang==="fr"?"Femme":"Female"}</option><option value="M">{lang==="fr"?"Homme":"Male"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Acuité":"Acuity"}</span>
     <select aria-label={`${bed.bed} ${lang==="fr"?"Acuité":"Acuity"}`} value={chosenBedMeta.acuity} onChange={e=>void setMeta(bed,{acuity:e.target.value as "STANDARD"|"HIGH"|"CRITICAL"})}>
      <option value="STANDARD">{lang==="fr"?"Standard":"Standard"}</option><option value="HIGH">{lang==="fr"?"Élevée":"High"}</option><option value="CRITICAL">{lang==="fr"?"Critique":"Critical"}</option>
     </select>
    </label>
   </div>
   {bed.patientId&&<label className={bb.dischargeRow}>
    <span>{lang==="fr"?"Sortie prévue":"Expected discharge"}</span>
    <input type="date" value={chosenBedMeta.expectedDischarge} onChange={e=>void setMeta(bed,{expectedDischarge:e.target.value})}/>
   </label>}
  </div>}
  </DetailPanel>
 </>;

 const stayPickers=(prefix:string)=><>
  <PatientPicker id={prefix+"-pat"} lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
  <EncounterPicker id={prefix+"-enc"} lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
 </>;

 return <section className={styles.root+" "+drawnStyles.page} lang={lang} data-screen-id={screen}>
  <DrawnHead icon={BedDouble} title={fixedWard&&activeWard?wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name):current[lang]} sub={screen==="M04-S04"?t.inpatientsSub:undefined}>
   {screen==="M04-S04"&&state==="ready"&&<div className={styles.actions}>
    <button type="button" className="button-primary" data-open-assign-bed="" aria-haspopup="dialog" onClick={()=>openBedForm("assign")}><UserPlus aria-hidden="true"/>{t.assignBed}</button>
    <button type="button" className="button-secondary" data-open-release-bed="" aria-haspopup="dialog" onClick={()=>openBedForm("release")}><LogOut aria-hidden="true"/>{t.releaseBed}</button>
   </div>}
   <OutsideShell><label className={styles.lang} htmlFor="bb-lang">{t.language}<select id="bb-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></DrawnHead>
  <p className={styles.warning} role="note">{t.warning}</p>
  <OutsideShell><nav className={styles.nav} data-workspace-peer-navigation aria-label={lang==="fr"?"Gestion des lits":"Bed management"}>{screens.map(s=><Link key={s.id} data-screen-id={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined}>{s.id==="M04-S04"?<BedDouble className="icon-md" aria-hidden="true"/>:<ArrowRightLeft className="icon-md" aria-hidden="true"/>}{s[lang]}</Link>)}</nav></OutsideShell>

  <h2>{t.wards}</h2>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<StateMessage kind="error" message={t.unavailable} onRetry={()=>void refresh()} lang={lang}/>}
  {state==="ready"&&feed&&read&&<div aria-live="polite" data-bed-projection-state={feed.state} data-bed-figures-old={read.old}>
   <p className={read.old?styles.warning:styles.notice}>{read.message}</p>
   <p className={feed.warn?styles.warning:styles.notice}>{feed.message}</p></div>}

  {/* Specialty Ward Selector Directory Cards */}
  {state==="ready"&&!fixedWard&&<div className={styles.panel}>
   {!wards.length?<p role="status">{t.noWards}</p>:<div className={bb.wardCardGrid} role="list" aria-label={t.select}>
    {wards.map(w=>{
     const info=resolveWardInfo(w,lang);
     const Icon=info.Icon;
     const pct=w.bedsInService>0?Math.round((w.occupied/w.bedsInService)*100):0;
     const pressure=w.bedsInService>0&&w.free===0?"full":pct>=85?"high":"ok";
     return <button key={w.wardId} type="button" role="listitem" className={bb.wardCard} aria-pressed={ward===w.wardId} onClick={()=>void chooseWard(w.wardId)}>
      <div className={bb.wardCardTop}>
       <span className={bb.wardCardIdent}>
        <span className={bb.wardIconBox} aria-hidden="true"><Icon size={16}/></span>
        <span>{w.ward}</span>
        {info.wardNumber&&!sameCode(info.wardNumber,w.ward)?<span className={bb.wardNumber}>{info.wardNumber}</span>:null}
       </span>
       <span className={bb.wardOccPct} data-pressure={pressure}>{pct}%</span>
      </div>
      <div className={bb.wardCardName}>{w.name}</div>
      {/* Only what ward setup holds: a specialty, floor or wing that was not set up is left out, never invented. */}
      {[info.specialtyLabel,info.floor,info.wing].some(Boolean)&&<div className={bb.wardCardLoc}>
       {[info.specialtyLabel,info.floor,info.wing].filter((v):v is string=>Boolean(v)).map((v,i)=><span key={i}>{i>0&&<span aria-hidden="true">· </span>}{v}</span>)}
      </div>}
      <div className={bb.meter} aria-hidden="true"><span style={{width:`${Math.min(100,pct)}%`}} data-pressure={pressure}/></div>
      <div className={bb.wardCardCounts}>
       <span>{w.occupied}/{w.bedsInService} {t.occupied.toLowerCase()}</span>
       <span aria-hidden="true">·</span>
       <span>{w.free} {t.free.toLowerCase()}</span>
       {w.bedsOutOfService>0&&<><span aria-hidden="true">·</span><span>{w.bedsOutOfService} OOS</span></>}
      </div>
     </button>;
    })}
   </div>}
  </div>}

  {ward&&<div className={styles.panel}>
   <div className={bb.barHeader}>
    <h2>
     {activeWardInfo&&<activeWardInfo.Icon size={20} aria-hidden="true" style={{verticalAlign:"text-bottom",marginInlineEnd:8}}/>}
     {activeWard?<>{wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name)}{activeWard.name?.trim()&&<span className="visually-hidden"> ({wardHead(activeWardInfo?.wardNumber,activeWard.ward)})</span>}</>:t.beds}
    </h2>
    <div role="tablist" aria-label={lang==="fr"?"Affichage du service":"Ward view"} className={bb.viewSwitch}>
     <button type="button" role="tab" aria-selected={bedView==="table"} className={bb.viewBtn} onClick={()=>setBedView("table")}><List className="icon-sm" aria-hidden="true"/>{t.table}</button>
     <button type="button" role="tab" aria-selected={bedView==="grid"} className={bb.viewBtn} onClick={()=>setBedView("grid")}><LayoutGrid className="icon-sm" aria-hidden="true"/>{t.floorplan}</button>
     {screen==="M04-S04"&&<button type="button" role="tab" aria-selected={bedView==="rounds"} className={bb.viewBtn} onClick={()=>setBedView("rounds")}>
      <ClipboardCheck className="icon-sm" aria-hidden="true"/>{t.roundsTab}{overdueRoundsCount>0?` (${overdueRoundsCount})`:""}
     </button>}
    </div>
   </div>

   {activeWard&&<dl className={bb.kpiStrip} aria-label={lang==="fr"?"Synthèse de l’unité":"Ward occupancy and turnover summary"}>
    <div className={bb.kpiTile} data-tone={wardPressure==="full"?"urgent":wardPressure==="high"?"warn":undefined}>
     <dt>{lang==="fr"?"Occupation du service":"Ward occupancy"}</dt>
     <dd>{wardOccPct}%</dd>
     <span className={bb.kpiSub}>{activeWard.occupied} / {activeWard.bedsInService} {t.inService.toLowerCase()}</span>
     <div className={bb.meter} aria-hidden="true"><span style={{width:`${Math.min(100,wardOccPct)}%`}} data-pressure={wardPressure}/></div>
    </div>
    <div className={bb.kpiTile}>
     <dt>{lang==="fr"?"Lits libres & propres":"Free & ready"}</dt>
     <dd>{freeCleanCount}</dd>
     <span className={bb.kpiSub}>{activeWard.free} {t.free.toLowerCase()}</span>
    </div>
    <div className={bb.kpiTile} data-tone={dirtyBedsCount>0?"warn":undefined}>
     <dt>{t.dirty}</dt>
     <dd>{dirtyBedsCount}</dd>
     <span className={bb.kpiSub}>{lang==="fr"?"À nettoyer / en cours":"Dirty / in progress"}</span>
    </div>
    <div className={bb.kpiTile} data-tone={isoBedsCount>0?"warn":undefined}>
     <dt>{t.isolation}</dt>
     <dd>{isoBedsCount}</dd>
     <span className={bb.kpiSub}>{lang==="fr"?"Précautions actives":"Active precautions"}</span>
    </div>
    <div className={bb.kpiTile} data-tone={overdueRoundsCount>0?"urgent":undefined}>
     <dt>{t.roundsTab}</dt>
     <dd>{overdueRoundsCount}</dd>
     <span className={bb.kpiSub}>{lang==="fr"?"Tournées en retard":"Overdue rounds"}</span>
    </div>
   </dl>}

   {bedView==="rounds"&&activeWard?<WardRoundsPanel
    wardId={activeWard.wardId}
    wardLabel={wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name)}
    beds={beds}
    lang={lang}
    initialPatient={handedPatient||bed?.patientId||undefined}
    onRoundRecorded={()=>loadBeds(activeWard.wardId)}
   />:<>
    {beds.length>0&&<>
     <ListTools lang={lang} query={bedQuery} onQuery={setBedQuery} shown={visibleBeds.length} total={beds.length} label={t.searchBeds} chip={bedFilter} onChip={k=>setBedFilter(k as BedFilter)} chips={bedTabs.map(x=>({id:x.key,label:x.label,count:x.count??0}))}/>
     <p className={styles.muted} role="note">{t.metaSynced}</p>
    </>}
    {!beds.length?<p role="status">{t.noBeds}</p>:!visibleBeds.length?<p role="status">{t.noMatchingBeds}</p>:bedView==="grid"?<>
     {groupedBays.map(([bayName,bayBeds])=><div key={bayName} className={bb.baySection}>
      <div className={bb.bayHeading}>
       <span>{bayName}</span>
       <span className={bb.bayCount}>{bayBeds.filter(x=>bedKind(x)==="occupied").length}/{bayBeds.length} {t.occupied.toLowerCase()}</span>
      </div>
      <div className={bb.floorplanGrid}>
       {bayBeds.map(b=>{
        const kind=bedKind(b),m=metaOf(b),isSel=bed?.bedId===b.bedId;
        const roundOverdue=Boolean(b.patientId&&b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<tick);
        return <article key={b.bedId} className={bb.bedTile} data-kind={kind} data-selected={isSel||undefined}>
         <div className={bb.bedTileHead}>
          <button className={bb.bedSelectBtn} type="button" aria-pressed={isSel} onClick={()=>selectBed(b)}><BedSingle aria-hidden="true"/><span>{b.bed}</span></button>
          <span className={bb.bedStateLabel} data-kind={kind}>{stateOf(b)}</span>
         </div>
         {b.patientId?<button type="button" className={`${bb.bedOccupant} ${bb.bedOccupantBtn}`} aria-pressed={isSel} onClick={()=>selectBed(b)}>{occupantOf(b)}</button>:<div className={bb.bedOccupant}>{occupantOf(b)}</div>}
         {b.assignedAt&&<div className={bb.bedSince}>{t.since}: {showTime(b.assignedAt)}</div>}
         {b.equipment&&b.equipment.length>0&&<div className={bb.equipLine}>
          {b.equipment.map(eq=>{const info=equipmentInfo(eq,lang);const EqIcon=info.Icon;return <span key={eq} className={bb.equipItem}><EqIcon size={12} aria-hidden="true"/>{info.label}</span>;})}
         </div>}
         {b.patientId&&<div className={bb.roundStatusLine} data-due={roundOverdue?"overdue":undefined}>
          <Clock size={12} aria-hidden="true"/>
          <span>{roundOverdue?t.roundOverdue:b.lastRoundAt?`${t.roundOk} ${showTime(b.lastRoundAt)}`:(lang==="fr"?"Aucune tournée":"No round yet")}</span>
          {!b.nextRoundDueAt&&<><span aria-hidden="true">·</span><span data-round-frequency="not-set-up">{t.noRoundFrequency}</span></>}
          {b.lastNews2!=null&&<><span aria-hidden="true">·</span><span><HeartPulse size={12} aria-hidden="true"/> NEWS2 {b.lastNews2}</span></>}
         </div>}
         {(m.iso!=="NONE"||m.acuity!=="STANDARD"||m.evs!=="CLEAN"||m.cohort!=="ANY"||Boolean(m.expectedDischarge))&&<div className={bb.flagRow}>
          {m.acuity!=="STANDARD"&&<span className={bb.flagItem} data-tone="urgent">{m.acuity==="CRITICAL"?(lang==="fr"?"Acuité critique":"Critical acuity"):(lang==="fr"?"Acuité élevée":"High acuity")}</span>}
          {m.iso!=="NONE"&&<span className={bb.flagItem} data-tone="warn">{lang==="fr"?"Isolement : ":"Isolation: "}{m.iso==="CONTACT"?"Contact":m.iso==="DROPLET"?(lang==="fr"?"Gouttelettes":"Droplet"):(lang==="fr"?"Air":"Airborne")}</span>}
          {m.evs!=="CLEAN"&&<span className={bb.flagItem}>{m.evs==="DIRTY"?(lang==="fr"?"À nettoyer":"To clean"):(lang==="fr"?"Nettoyage en cours":"Cleaning in progress")}</span>}
          {m.cohort!=="ANY"&&<span className={bb.flagItem}>{lang==="fr"?"Cohorte : ":"Cohort: "}{m.cohort}</span>}
          {m.expectedDischarge&&<span className={bb.flagItem}>{lang==="fr"?"Sortie : ":"Discharge: "}{m.expectedDischarge}</span>}
         </div>}
         {b.patientId&&<div className={bb.bedsideBar}>
          {bedsideLink("M05-S01",b.patientId,b.encounterId,<><FileText aria-hidden="true"/>{t.chart}</>)}
          {bedsideLink("M06-S01",b.patientId,b.encounterId,<><Activity aria-hidden="true"/>{t.vitals}</>)}
          {bedsideLink("M09-S01",b.patientId,b.encounterId,<><Pill aria-hidden="true"/>{t.mar}</>)}
          <CareChartLink patient={b.patientId} encounter={b.encounterId} lang={lang} className={bb.bedsideChip}/>
          {bedsideLink("M04-S06",b.patientId,b.encounterId,<><LogOut aria-hidden="true"/>{t.discharge}</>)}
         </div>}
        </article>;
       })}
      </div>
     </div>)}
    </>:<div className={"list-rows-wrap "+listIn}><table className="list-rows">
     <thead><tr><th scope="col">{t.bed}</th><th scope="col">{lang==="fr"?"Secteur":"Bay / Room"}</th><th scope="col">{t.state}</th><th scope="col">{t.occupant}</th><th scope="col">{t.since}</th><th scope="col">{t.openFor}</th></tr></thead>
     <tbody>{visibleBeds.map(b=><tr key={b.bedId} data-handed={bed?.bedId===b.bedId||undefined}><td data-label={t.bed}><button className={bb.bedSelectBtn} type="button" aria-pressed={bed?.bedId===b.bedId} onClick={()=>selectBed(b)}><BedSingle aria-hidden="true"/>{b.bed}</button></td>
      <td data-label={lang==="fr"?"Secteur":"Bay / Room"}>{b.room||"—"}</td><td data-label={t.state}>{stateOf(b)}</td><td data-label={t.occupant} data-primary="">{occupantOf(b)}</td><td data-label={t.since} data-time="">{b.assignedAt?showTime(b.assignedAt):"—"}</td>
      <td data-label={t.openFor}>{b.patientId?<div className={bb.bedsideRow}>
       {bedsideLink("M05-S01",b.patientId,b.encounterId,<><FileText aria-hidden="true"/>{t.chart}</>)}
       {bedsideLink("M06-S01",b.patientId,b.encounterId,<><Activity aria-hidden="true"/>{t.vitals}</>)}
       {bedsideLink("M09-S01",b.patientId,b.encounterId,<><Pill aria-hidden="true"/>{t.mar}</>)}
       <CareChartLink patient={b.patientId} encounter={b.encounterId} lang={lang} className={bb.bedsideChip}/>
       {bedsideLink("M04-S06",b.patientId,b.encounterId,<><LogOut aria-hidden="true"/>{t.discharge}</>)}
      </div>:"—"}</td></tr>)}</tbody></table></div>}
   </>}
  </div>}

  {screen==="M04-S04"&&state==="ready"&&activeWard&&bedView!=="rounds"&&<div data-inpatients-drawn="">
   <div className={drawnStyles.section} data-free-beds=""><b>{t.beds}</b><p>{beds.some(b=>bedKind(b)==="free")?t.freeBeds+": "+beds.filter(b=>bedKind(b)==="free").map(b=>b.bed).join(" · "):t.noFreeBeds}</p></div>
   <section className={drawnStyles.listCard} data-care-plans=""><h2>{t.carePlans}</h2><small>{t.carePlansSub}</small><NotYet lang={lang}/></section>
   <PrintRow><button type="button" className={printButton} disabled aria-describedby="bb-print-later"><Printer aria-hidden="true"/>{t.printHandover}</button><span id="bb-print-later" className="visually-hidden">{t.printLater}</span></PrintRow>
   <ChartGrid data-inpatients-charts="">
    <ChartCard title={t.scoreChart}><Bars rows={beds.filter(b=>b.patientId&&b.lastNews2!=null).map(b=>[b.bed,b.lastNews2 as number] as ChartRow)} empty={t.noScores}/></ChartCard>
    <ChartCard title={t.checksChart}><NotYet lang={lang}/></ChartCard>
   </ChartGrid>
  </div>}
  {screen==="M04-S04"&&<div className={styles.panel}>
   {chosenBed}
   <DetailPanel open={bedForm==="assign"} onClose={()=>setBedForm("")} title={t.assignBed} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
   <p role="status">{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):""):t.noBed}</p>
   {notice&&<p className={styles.notice}>{notice}</p>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(assignWhy){assign();return;}void sure(t.assign).then(ok=>{if(ok)assign();});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.assign} columns={2}>{stayPickers("bb")}</FormSection>
    <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(assignWhy)} aria-describedby={assignWhy?"bb-assign-why":undefined}><UserPlus aria-hidden="true"/>{t.assign}</button>
     <button className={act.secondary} type="button" disabled={busy||Boolean(assignWhy)} aria-describedby="bb-reserve-hint" onClick={()=>void sure(t.reserve).then(ok=>{if(ok)void reserve();})}><BedSingle aria-hidden="true"/>{t.reserve}</button></div>
    <p id="bb-reserve-hint" className={bb.roundsSub}>{t.reserveHint}</p>
    {assignWhy&&<small id="bb-assign-why">{assignWhy}</small>}
   </form>
   </DetailPanel>
   <DetailPanel open={bedForm==="release"} onClose={()=>setBedForm("")} title={t.releaseBed} closeLabel={lang==="fr"?"Fermer":"Close"}>
   <p role="status">{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):""):t.noBed}</p>
   {notice&&<p className={styles.notice}>{notice}</p>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();release();}}>
    <FormSection legend={t.release} columns={2}>
     <Field label={t.reason} lang={lang} required><select id="bb-rel" value={f.releaseReason} onChange={e=>setF(s=>({...s,releaseReason:e.target.value as typeof RELEASE[number]}))}>{RELEASE.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className={styles.actions}><button className={act.secondary+" button"} type="submit" disabled={busy||!bed?.assignmentId} aria-describedby={bed?.assignmentId?undefined:"bb-release-why"}><LogOut aria-hidden="true"/>{t.release}</button></div>
    {!bed?.assignmentId&&<small id="bb-release-why">{t.needOccupied}</small>}
    {clearanceBlocked&&<div className={bb.clearanceAlert} role="alert">
     <strong>{t.clearanceBlocked}</strong>
     <div className={styles.actions}>
      {bed?.patientId&&<Link className={bb.bedsideChip} href={`${screenPath("M19-S01")}?tab=folios&patientId=${bed.patientId.toLowerCase()}${bed.clearance?.accountId?`&accountId=${bed.clearance.accountId}`:""}`}><Wallet size={14} aria-hidden="true"/>{t.openFolio}</Link>}
      <button type="button" className={act.secondary+" button"} disabled={busy} onClick={()=>{const intent=["override",clearanceBlocked.route,JSON.stringify(clearanceBlocked.body)].join("|");void run(clearanceBlocked.route,{...clearanceBlocked.body,commandId:commandFor(intent),forceEmergencyOverride:true},intent);}}><AlertTriangle aria-hidden="true"/>{t.overrideDischarge}</button>
     </div>
    </div>}
   </form>
   </DetailPanel>
   <h3>{t.serviceTitle}</h3>
   <div className={styles.actions}><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="IN_SERVICE"||!!bed.assignmentId} onClick={()=>service(false)}><Ban aria-hidden="true"/>{t.takeOut}</button><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="OUT_OF_SERVICE"} onClick={()=>service(true)}><Check aria-hidden="true"/>{t.putIn}</button></div>
  </div>}

  {screen==="M04-S05"&&<div className={styles.panel}>
   {chosenBed}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(transferWhy){transfer();return;}void sure(t.transfer).then(ok=>{if(ok)transfer();});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.transfer} columns={2}>
     {stayPickers("tc")}
     <Field label={t.transferReason} lang={lang} required><select id="tc-reason" value={f.transferReason} onChange={e=>setF(s=>({...s,transferReason:e.target.value as "BED_CHANGE"|"TRANSFERRED"}))}>{(["BED_CHANGE","TRANSFERRED"] as const).map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(transferWhy)} aria-describedby={transferWhy?"tc-why":undefined}><ArrowRightLeft aria-hidden="true"/>{t.transfer}</button><button className={act.secondary+" button"} type="button" disabled={busy||!uuid.test(f.encounter)} onClick={()=>void lookup()}><Search aria-hidden="true"/>{t.lookup}</button></div>
    {transferWhy&&<small id="tc-why">{transferWhy}</small>}
   </form>
  </div>}

  {screen==="M04-S04"&&<WardAdminPanel lang={lang} ward={ward} onChanged={async()=>{await load();if(ward)await loadBeds(ward);}}/>}
  {screen==="M04-S04"&&<CensusPanel lang={lang}/>}
  {screen==="M04-S05"&&<TransferCommandsPanel lang={lang}/>}
  {screen==="M04-S05"&&<DispositionPanel lang={lang}/>}
  <ConfirmDialog
   open={confirmRelease&&Boolean(bed?.assignmentId)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.confirmReleaseTitle}
   message={bed?(lang==="fr"
    ?`Libérer le lit ${bed.bed} (${occupantOf(bed)}) avec le motif « ${stateLabel(f.releaseReason,lang)} » ?`
    :`Release bed ${bed.bed} (${occupantOf(bed)}) with reason "${stateLabel(f.releaseReason,lang)}"?`):""}
   confirmLabel={t.confirmReleaseAction}
   onCancel={()=>setConfirmRelease(false)}
   onConfirm={executeRelease}
  />
  <ConfirmDialog
   open={confirmOutOfService&&Boolean(bed)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.confirmOutTitle}
   message={bed?(lang==="fr"
    ?`Mettre le lit ${bed.bed} hors service ? Il ne pourra recevoir aucun patient tant qu'il ne sera pas remis en service.`
    :`Take bed ${bed.bed} out of service? No patient can be assigned until it is returned to service.`):""}
   confirmLabel={t.confirmOutAction}
   onCancel={()=>setConfirmOutOfService(false)}
   onConfirm={executeOutOfService}
  />
  {dialog}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
