"use client";
/**
 * The laboratory pages of the owner's approved drawing (6-laboratory.html) that are not one of the nine laboratory screens: results (the drawn
 * chips over the order steps), patients (of the laboratory's own orders), test catalog, quality control, equipment, reagents and inventory, reports, team and tasks, laboratory settings and stock requests. They render inside
 * LabDrawnScreen (components/lab/drawn), so every read and action goes through the same /api/lab/proxy connection, the same refusal states and the same
 * one-command-per-intent posts. Data comes only from the laboratory service; a drawn block with no read keeps its drawn place and says in
 * one quiet line that it is not available yet. No number is made up and no button pretends to work.
 */
import {currencyDisplayName,formatMinor} from "../../lib/billing-and-cashier/format";
import {useCallback,useEffect,useMemo,useState,type CSSProperties,type ReactNode} from "react";
import {Check,ChevronLeft,ChevronRight,ClipboardCheck,Clock4,FileText,Pencil,Phone,Plus,Send,X} from "lucide-react";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {escalationChoices,escalationWords,nameAlone} from "../../lib/lab/row-words";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useStaffNames} from "./lab-kit";
import {recordNumber} from "../../lib/registry/patient-search";
import {useLab,useLabList,useTestNames,rows,s,when,type Row} from "./lab-kit";
import {useSteps} from "./drawn/LabDrawnFrame";
import {Flow,criticalState,valueWords,resultLine,Who} from "./drawn/LabFlow";
import {labStatus,plainCode} from "./lab-text";
import {NOT_RELEASED,labUnreleased} from "../../lib/dashboards/doctor.mjs";
import {LAB_PAGE_TEXT,type LabPage,type LabPageText} from "./lab-pages-text";
import {LAB_REQUIRED,LAB_SECTIONS,LOCAL_CODE_SYSTEM,labSettingBody,labSettingProblems} from "../../lib/lab/settings";
import {LAB_REFERENCE_SYSTEM,OfferedLabPicker} from "./OfferedLabPicker";
import {useLabRights,useLabViewer,useMayOrderLab} from "./drawn/LabViewer";
import {QualityControl,Equipment} from "./drawn/LabQualityEquipment";
import {Reagents,Reports} from "./drawn/LabReagentsReports";
import {Team,Settings,StockRequests} from "./drawn/LabTeamSettings";
import {AnalyserResults,SentOutTests} from "./drawn/LabAnalyserSendout";
import {NotConnected} from "./drawn/NotConnected";
import {DrawnTable as Table,EmptyLine as Empty,OlderHidden,ReadLine,StaleLine} from "./lab-drawn-bits";
import {mayRead,useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import {call as billingCall} from "../../lib/billing-and-cashier/client";
import {pages as css,f as flow} from "./lab-classes";
import {SidePanel} from "./drawn/SidePanel";
import {changesOf,populationText,criticalLeftBehind,criticalText,withoutCritical,matchesTest,pageOf,rangeText,testLines,type ChangeField,type Price} from "../../lib/lab/test-list";
import {LabTestListOutput} from "./LabTestListOutput";
import {PrintListLink} from "../print-lists/PrintListLink";
import {LabPrintTable} from "./LabPrintTable";

/** The drawn column widths. A free column (1fr) never gets narrower than 160px: squeezed to nothing, a test name was printed one letter per line. */
const FREE=/(^| )1fr(?= |$)/g;
const cols=(c:string)=>({"--cols":c.replace(FREE,"$1minmax(160px,1fr)")} as CSSProperties);
/** A drawn line: one white row with the drawn column widths. */
function DrawnRow({c,children,urgent}:{c:string;children:ReactNode[];urgent?:boolean}){return <div className={urgent?css.row+" "+css.rowUrgent:css.row} style={cols(c)}>{children.map((x,i)=><div key={i}>{x}</div>)}</div>;}

export function LabDrawnPage({page}:{page:LabPage}){
 const {lang}=useLab();const t=LAB_PAGE_TEXT[lang];
 useFacilityProfile();
 switch(page){
  case "results":return <Results t={t}/>;
  case "analyser":return <AnalyserResults/>;
  case "sendout":return <SentOutTests/>;
  case "patients":return <Patients t={t}/>;
  case "catalog":return <TestCatalog t={t}/>;
  case "qc":return <QualityControl t={t}/>;
  case "equipment":return <Equipment t={t}/>;
   case "reagents":return <Reagents t={t}/>;
  case "reports":return <Reports t={t}/>;
  case "team":return <Team t={t}/>;
  case "settings":return <Settings t={t}/>;
  case "stock":return <StockRequests t={t}/>;
 }
}

// ---------------- test catalog: the hospital's laboratory settings, read from the laboratory service ----------------
const KINDS=["TEST","REFERENCE_INTERVAL","CRITICAL_LIMIT","REJECTION_REASON","ESCALATION_TIMER"] as const;
type Kind=typeof KINDS[number];
type Tab="tests"|"sampleTypes"|"ranges"|"critical"|"reasons"|"timer"|"waiting";
const TAB_KIND:Record<Exclude<Tab,"waiting">,Kind>={tests:"TEST",sampleTypes:"TEST",ranges:"REFERENCE_INTERVAL",critical:"CRITICAL_LIMIT",reasons:"REJECTION_REASON",timer:"ESCALATION_TIMER"};
type Lists=Record<Kind,Row[]|null>;

function useConfig(){
 const {get}=useLab();
 const [lists,setLists]=useState<Lists|null>(null),[failed,setFailed]=useState(false);
 const load=useCallback(async()=>{
  const found=await Promise.all(KINDS.map(k=>get<{versions:Row[]}>("config/"+k,true)));
  setLists(Object.fromEntries(KINDS.map((k,i)=>[k,found[i]&&Array.isArray(found[i]?.versions)?found[i]!.versions:null])) as Lists);
  setFailed(found.some(r=>!r));
 },[get]);
 useEffect(()=>{void load();},[load]);
 return {lists,failed,load};
}
const bounds=(r:Row)=>rangeText(r);
/**
 * What this person may do with the laboratory's settings (GET my-capabilities): propose, or approve what somebody else proposed. Unknown is
 * never "not allowed": the buttons then stay and the laboratory service decides, as it does for every command anyway.
 */
function useSettingRights():{propose:boolean;review:boolean}{
 const [may,setMay]=useState({propose:true,review:true});
 useEffect(()=>{let live=true;
  void fetch("/api/clinical/my-capabilities",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(r=>r.ok?r.json() as Promise<{capabilities?:unknown}>:null).then(v=>{
   if(live&&Array.isArray(v?.capabilities))setMay({propose:v.capabilities.includes("lab:config_propose"),review:v.capabilities.includes("lab:config_review")});}).catch(()=>{/* unknown: the service decides */});
  return()=>{live=false;};},[]);
 return may;
}
/** The words of the test list and of a change that the page's own text does not hold. */
const LIST={
 en:{unitRange:"Result lines, unit and normal range",more:"more",of:"of",previous:"Previous",next:"Next",pages:"Pages of the list",change:"Change",
  noPropose:"Your role can read these settings but not change them.",noReview:"Your role cannot approve a change.",waiting:"A change to this test is waiting for approval.",
  approver:"The laboratory manager approves it under Test Catalog, Waiting for approval. The manager may approve their own proposal unless the hospital asks for another person (Laboratory settings).",
  toFill:"Still to fill: ",toCorrect:"To correct: ",codeShape:"A code has letters, digits, dots and dashes, without spaces.",codeHelp:"The hospital's own short code, for example the one already written on your request forms. No spaces.",
  stdSystem:"Standard code list (optional)",stdCode:"Code in that list",ownCode:"None, the hospital's own code",nationalList:"Cameroon national laboratory list",otherList:"Another list",listAddress:"Name or address of the list, without spaces",stdHelp:"Leave it on the hospital's own code unless you have the official code in front of you.",
  linesHelp:"One code for each result line of the test, separated by commas. The normal range of each line is proposed after the test is approved.",sectionHelp:"Choose a section of the list, or write the hospital's own.",
  priceBy:"The billing officer proposes the price in the price list and links it to the test's code in Billing setup, Services charged automatically. The finance manager approves both.",priceLink:"Open the price list",noPrice:"no price yet",
  noCrit:"no critical limits set",critShort:"critical",onlyNoCrit:"Without critical limits",critBtn:"Critical limits",critLow:"Critical when below",critHigh:"Critical when above",
  critHelp:"A validated result below or above these values alerts the doctor, who must read it back. The value itself is critical only where you tick it below. Enter the limits your hospital approved; one side alone is allowed.",critUnitHelp:"Write the unit exactly as results are entered. In another unit no alert is raised.",
  critUnit:(u:string)=>`The normal range of this line is in ${u}. Results in ${u} would raise no critical alert with this unit.`,timerNote:"These minutes count only until the hospital saves its own in the laboratory settings. Who is told always comes from here.",noTimer:"No escalation time of your own is approved: the time in the laboratory settings applies (30 minutes unless changed), then the doctors on duty are told. To change the time, open the laboratory settings; to name another role, propose it under Escalation timer.",
  unset:{tests:"No test is set up yet, so no doctor can order one.",ranges:"No normal range is set yet: results are shown without High or Low.",critical:"No critical limit is set yet: no result can raise a critical alert. Results can still be entered, validated and released.",reasons:"No rejection reason is set yet: a sample cannot be rejected.",timer:"No escalation time of your own yet."},
  fills:"Laboratory staff propose it with the button above; the laboratory manager approves it under Waiting for approval.",waitPart:"Part of what waits for approval could not be read: more may be waiting than is shown.",waitRetire:"The proposals to retire a setting could not be read, or your job may not see them: some may be waiting.",
  isNew:"New",now:"now",unitChange:"The range in the old unit is proposed for removal at the same time. Both need approval.",oldKept:"The new range was sent. The range in the old unit is still in use: its removal was not sent.",
  critical:(u:string)=>`The critical limit of this line is in ${u}. Results in the new unit raise no critical alert until a critical limit in that unit is also approved.`,
  fields:{name:"Name",terminology:"Terminology",sample:"Sample",section:"Section",analytes:"Result lines",readyIn:"Ready in (min)",container:"Container",volume:"Volume (mL)",collect:"How to collect",unit:"Unit",range:"Range"} as Record<ChangeField,string>},
 fr:{unitRange:"Lignes de résultat, unité et valeurs normales",more:"de plus",of:"sur",previous:"Précédent",next:"Suivant",pages:"Pages de la liste",change:"Modifier",
  noPropose:"Votre rôle peut lire ces réglages mais pas les modifier.",noReview:"Votre rôle ne peut pas approuver un changement.",waiting:"Un changement de cette analyse attend une approbation.",
  approver:"Le responsable du laboratoire approuve dans Catalogue des analyses, En attente d’approbation. Le responsable peut approuver sa propre proposition, sauf si l’hôpital demande une autre personne (Paramètres du laboratoire).",
  toFill:"Reste à remplir : ",toCorrect:"À corriger : ",codeShape:"Un code contient des lettres, des chiffres, des points et des tirets, sans espace.",codeHelp:"Le code court de l’hôpital, par exemple celui déjà écrit sur vos bons d’examen. Sans espace.",
  stdSystem:"Liste de codes standard (facultatif)",stdCode:"Code dans cette liste",ownCode:"Aucune, le code de l’hôpital",nationalList:"Liste nationale des analyses du Cameroun",otherList:"Une autre liste",listAddress:"Nom ou adresse de la liste, sans espace",stdHelp:"Laissez le code de l’hôpital, sauf si vous avez le code officiel sous les yeux.",
  linesHelp:"Un code pour chaque ligne de résultat de l’analyse, séparés par des virgules. Les valeurs normales de chaque ligne se proposent après l’approbation de l’analyse.",sectionHelp:"Choisissez une section de la liste ou écrivez celle de l’hôpital.",
  priceBy:"L’agent de facturation propose le prix dans la liste des prix et le relie au code de l’analyse dans la configuration de la facturation, Services facturés automatiquement. Le responsable financier approuve les deux.",priceLink:"Ouvrir la liste des prix",noPrice:"pas encore de prix",
  noCrit:"aucune limite critique fixée",critShort:"critique",onlyNoCrit:"Sans limites critiques",critBtn:"Limites critiques",critLow:"Critique en dessous de",critHigh:"Critique au-dessus de",
  critHelp:"Un résultat validé en dessous ou au-dessus de ces valeurs alerte le médecin, qui doit le relire. La valeur elle-même n’est critique que si vous le cochez ci-dessous. Entrez les limites approuvées par votre hôpital ; un seul côté suffit.",critUnitHelp:"Écrivez l’unité exactement comme à la saisie des résultats. Dans une autre unité, aucune alerte n’est donnée.",
  critUnit:(u:string)=>`Les valeurs normales de cette ligne sont en ${u}. Avec cette unité, les résultats en ${u} ne donneraient aucune alerte critique.`,timerNote:"Ces minutes ne comptent que jusqu’à ce que l’hôpital enregistre les siennes dans les paramètres du laboratoire. La personne prévenue vient toujours d’ici.",noTimer:"Aucun délai d’escalade propre n’est approuvé : le délai des paramètres du laboratoire s’applique (30 minutes sauf changement), puis les médecins de garde sont prévenus. Pour changer le délai, ouvrez les paramètres du laboratoire ; pour un autre rôle, proposez-le dans Minuteur d’escalade.",
  unset:{tests:"Aucune analyse n’est encore configurée : aucun médecin ne peut en demander.",ranges:"Aucun intervalle normal n’est encore fixé : les résultats s’affichent sans Haut ni Bas.",critical:"Aucune limite critique n’est encore fixée : aucun résultat ne peut donner d’alerte critique. Les résultats peuvent quand même être saisis, validés et libérés.",reasons:"Aucun motif de rejet n’est encore fixé : un échantillon ne peut pas être rejeté.",timer:"Pas encore de délai d’escalade propre à l’hôpital."},
  fills:"Le personnel du laboratoire propose avec le bouton ci-dessus ; le responsable du laboratoire approuve sous En attente d’approbation.",waitPart:"Une partie de ce qui attend une approbation n’a pas pu être lue : il peut y en avoir plus que ce qui est affiché.",waitRetire:"Les propositions de retrait n’ont pas pu être lues, ou votre poste ne peut pas les voir : il peut y en avoir.",
  isNew:"Nouveau",now:"actuellement",unitChange:"Le retrait de l’intervalle dans l’ancienne unité est proposé en même temps. Les deux doivent être approuvés.",oldKept:"Le nouvel intervalle est envoyé. L’intervalle dans l’ancienne unité reste en service : son retrait n’a pas été envoyé.",
  critical:(u:string)=>`La limite critique de cette ligne est en ${u}. Les résultats dans la nouvelle unité ne déclenchent aucune alerte critique tant qu’une limite critique dans cette unité n’est pas aussi approuvée.`,
  fields:{name:"Nom",terminology:"Terminologie",sample:"Échantillon",section:"Section",analytes:"Lignes de résultat",readyIn:"Délai (min)",container:"Récipient",volume:"Volume (mL)",collect:"Comment prélever",unit:"Unité",range:"Intervalle"} as Record<ChangeField,string>},
};
const PAGE_ROWS=50;
/** The lines and the buttons under a long list: which rows of how many are on screen, so nothing is hidden without a word. */
function Pager({at,total,go,lang}:{at:{page:number;pages:number;from:number;to:number};total:number;go:(page:number)=>void;lang:"en"|"fr"}){
 const w=LIST[lang];
 return <div className={css.bar} role="group" aria-label={w.pages}><span role="status">{at.from}–{at.to} {w.of} {total}</span>
  {at.pages>1&&<><button type="button" className={css.chip} disabled={at.page===0} onClick={()=>go(at.page-1)}><ChevronLeft aria-hidden="true"/>{w.previous}</button>
   <button type="button" className={css.chip} disabled={at.page>=at.pages-1} onClick={()=>go(at.page+1)}>{w.next}<ChevronRight aria-hidden="true"/></button></>}</div>;
}
const words=(v:unknown)=>Array.isArray(v)?v.map(s).filter(Boolean):[];

/**
 * The test prices from billing (M19), read-only: the hospital's ACTIVE service tariffs of kind LAB_TEST (test code to charge code) and the
 * ACTIVE tariff prices of those charge codes. null while reading; "refused" when billing does not open its configuration to this job (the
 * drawn dash and the reason stay). Nothing is priced here: the amount is billing's own.
 */
function useLabTestPrices(lang:"en"|"fr"):Map<string,Price>|null|"refused"{
 const [v,setV]=useState<Map<string,Price>|null|"refused">(null);
 useEffect(()=>{let live=true;void (async()=>{
  // The hospital's own name and grouping, as at the cashier ("13 000 FCFA"); a row without a name shows the ISO code.
  const fmt=(minor:number,cur:string,name?:unknown):Price=>{let dp=0;try{dp=new Intl.NumberFormat("en",{style:"currency",currency:cur}).resolvedOptions().maximumFractionDigits??0;}catch{dp=0;}
   return {text:formatMinor(Math.round(minor),dp,s(name)||cur,lang),amount:(minor/10**dp).toFixed(dp),currency:cur};};
  // First the laboratory's own price read (GET lab-test-prices: LAB_TEST prices only, open to lab:read); then the full billing configuration.
  const own=await billingCall<Row[]>("GET","lab-test-prices");
  if(!live)return;
  if(own.ok&&Array.isArray(own.data)){const out=new Map<string,Price>();for(const p of own.data){const minor=Number(p.amountMinor);if(Number.isFinite(minor)&&!out.has(s(p.testCode)))out.set(s(p.testCode),fmt(minor,s(p.currency),lang==="fr"?p.currencyNameFr:p.currencyNameEn));}setV(out);return;}
  if(!mayRead("billing")){setV("refused");return;} // the full price setup is for whoever may open billing
  const [maps,prices,setup]=await Promise.all([billingCall<Row[]>("GET","config/service-tariffs"),billingCall<Row[]>("GET","config/tariff-prices"),billingCall<unknown>("GET","settings")]);
  if(!live)return;
  if(!maps.ok||!prices.ok||!Array.isArray(maps.data)||!Array.isArray(prices.data)){setV("refused");return;}
  const now=Date.now();
  const price=new Map<string,Price>();
  for(const p of prices.data){
   if(s(p.status)!=="ACTIVE")continue;
   const from=Date.parse(s(p.effective_from)),until=Date.parse(s(p.effective_until));
   if(Number.isFinite(from)&&from>now||Number.isFinite(until)&&until<=now)continue;
   const minor=Number(p.unit_price_minor);if(!Number.isFinite(minor))continue;
   // The currency's own minor unit (ISO 4217 through Intl: none for XAF, two for EUR); an unknown code shows the stored figure.
   price.set(s(p.charge_code),fmt(minor,s(p.currency),currencyDisplayName(setup.ok?setup.data:null,s(p.currency),lang)));
  }
  const out=new Map<string,Price>();
  for(const m of maps.data){if(s(m.status)==="ACTIVE"&&s(m.source_kind)==="LAB_TEST"){const x=price.get(s(m.charge_code));if(x)out.set(s(m.source_code),x);}}
  setV(out);
 })();return()=>{live=false;};},[lang]);
 return v;
}

/** The drawn words of the proposal panel (FORMS.test, range, reason, timer). A range and a limit share one form, told apart by its Kind field. */
const PROPOSE:Record<"en"|"fr",{titles:Record<Kind,string>;kind:string;send:string;sent:string}>={
 en:{titles:{TEST:"Propose a test",REFERENCE_INTERVAL:"Propose a range or critical limit",CRITICAL_LIMIT:"Propose a range or critical limit",REJECTION_REASON:"Propose a rejection reason",ESCALATION_TIMER:"Propose escalation timer"},
  kind:"Kind",send:"Send for approval",sent:"Sent for approval"},
 fr:{titles:{TEST:"Proposer une analyse",REFERENCE_INTERVAL:"Proposer un intervalle ou une limite critique",CRITICAL_LIMIT:"Proposer un intervalle ou une limite critique",REJECTION_REASON:"Proposer un motif de rejet",ESCALATION_TIMER:"Proposer un minuteur d’escalade"},
  kind:"Nature",send:"Envoyer pour approbation",sent:"Envoyé pour approbation"},
};
const STANDARD={
 en:{title:"Standard values, to be confirmed by the head of laboratory",note:"Not in force: no alert is raised with them yet. Each one names its published source. Choose the lines that suit your laboratory, send them for approval, then approve them under “Waiting for approval”. A limit your hospital entered is never replaced.",
  none:"No standard value is waiting: each listed test has a limit, or has no normal range yet (its unit comes from there).",send:"Send the chosen lines for approval",choose:"Choose",source:"Source",sent:"Sent for approval",part:"Not all lines were sent. The ones still listed were not sent:",unread:"The standard values could not be read."},
 fr:{title:"Valeurs standard, à confirmer par le responsable du laboratoire",note:"Pas en vigueur : elles ne déclenchent encore aucune alerte. Chacune nomme sa source publiée. Choisissez les lignes qui conviennent à votre laboratoire, envoyez-les pour approbation, puis approuvez-les sous « En attente d’approbation ». Une limite saisie par votre hôpital n’est jamais remplacée.",
  none:"Aucune valeur standard en attente : chaque analyse de la liste a une limite, ou n’a pas encore de valeurs normales (son unité en vient).",send:"Envoyer les lignes choisies pour approbation",choose:"Choisir",source:"Source",sent:"Envoyé pour approbation",part:"Toutes les lignes n’ont pas été envoyées. Celles encore affichées ne l’ont pas été :",unread:"Les valeurs standard n’ont pas pu être lues."}};
/** Published critical limits for the hospital's own tests, until the head of laboratory confirms them. The service lists them; each chosen line becomes an ordinary proposal. */
function StandardLimits({lang,may,why,version,done}:{lang:"en"|"fr";may:boolean;why:string;/** Changes when the hospital's limits change, so the list is read again. */version:number;done:()=>void}){
 const {get,post,busy,notSavedText}=useLab(),{toast}=useSteps(),x=STANDARD[lang];
 const [found,setFound]=useState<{limits:Row[];sources:Row[]}|null>(null),[failed,setFailed]=useState(false),[off,setOff]=useState<string[]>([]),[said,setSaid]=useState("");
 const load=useCallback(async()=>{const r=await get<{limits:Row[];sources:Row[]}>("config/standard-critical-limits",true);if(r&&Array.isArray(r.limits)){setFound(r);setFailed(false);}else setFailed(true);},[get]);
 useEffect(()=>{void load();},[load,version]);
 const key=(r:Row)=>[r.testCode,r.analyteCode,r.unit,r.ageFromDays,r.ageToDays].map(s).join("|");
 const chosen=(found?.limits??[]).filter(r=>!off.includes(key(r)));
 const send=async()=>{
  setSaid("");
  for(const r of chosen){
   const body=labSettingBody("CRITICAL_LIMIT",Object.fromEntries(Object.entries(r).map(([k,v])=>[k,s(v)])));
   if(!body||!await post("config/CRITICAL_LIMIT",body)){setSaid(x.part+" "+notSavedText());void load();done();return;}
  }
  toast(x.sent);void load();done();
 };
 if(failed)return <ReadLine failed words={x.unread} reload={()=>void load()}/>;
 if(!found)return null;
 if(!found.limits.length)return <p className={css.hint}>{x.none}</p>;
 const source=(r:Row)=>found.sources.find(q=>q.sourceRef===r.sourceRef);
 return <section aria-label={x.title}><h3>{x.title}</h3><p className={css.hint}>{x.note}</p>
  <Table label={x.title} head={[x.choose,STANDARD_HEAD[lang][0],STANDARD_HEAD[lang][1],STANDARD_HEAD[lang][2],STANDARD_HEAD[lang][3],x.source]}>
   {found.limits.map(r=>{const k=key(r),q=source(r),who=populationText(r,lang);return <tr key={k}><td><input type="checkbox" aria-label={x.choose+": "+s(r.testCode)+" "+s(r.analyteCode)+" "+who} checked={!off.includes(k)} disabled={!may} onChange={()=>setOff(o=>o.includes(k)?o.filter(y=>y!==k):[...o,k])}/></td>
    <td><b>{s(r.display)||s(r.testCode)}</b></td><td>{s(r.analyteCode)}</td><td>{s(r.unit)}</td><td><span className={css.red}>{criticalText(r,lang==="fr"?"ou":"or")}</span>{who&&<small> · {who}</small>}</td>
    <td style={{whiteSpace:"normal"}}>{q?<a href={s(q.url)} target="_blank" rel="noreferrer">{s(q.title)+", "+s(q.year)}</a>:s(r.sourceRef)}</td></tr>;})}</Table>
  {said&&<p className={css.err} role="alert">{said}</p>}
  <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy||!may||!chosen.length} title={may?undefined:why} onClick={()=>void send()}><Check aria-hidden="true"/>{x.send} ({chosen.length})</button></section>;
}
const STANDARD_HEAD={en:["Test","Result line","Unit","Critical when"],fr:["Analyse","Ligne de résultat","Unité","Critique si"]};
function TestCatalog({t}:{t:LabPageText}){
 const {lang,post,get,busy,confirm,t:lt,notSavedText}=useLab();
 const {lists,failed,load}=useConfig();
 const own=lang==="fr"?"fr":"en",w=LIST[own],may=useSettingRights();
 const [page,setPage]=useState(0);
 // Sample types is not drawn: the tab shows only where the hospital switched it on (GET lab-settings, showSampleTypesTab, off by default).
 // One person may retire a setting only where the hospital switched the second person off (retireSecondPerson); the service enforces it.
 const [sampleTypes,setSampleTypes]=useState(false),[onePerson,setOnePerson]=useState(false);
 // The laboratory settings open the escalation timer here ("?tab=timer"); the Reject form opens the rejection reasons ("?tab=reasons").
 useEffect(()=>{const asked=new URLSearchParams(window.location.search).get("tab");if(asked==="timer"||asked==="reasons")setTab(asked);},[]);
 useEffect(()=>{let live=true;void get<{showSampleTypesTab?:unknown;retireSecondPerson?:unknown}>("lab-settings",true).then(r=>{if(live){setSampleTypes(r?.showSampleTypesTab===true);setOnePerson(r?.retireSecondPerson===false);}});return()=>{live=false;};},[get]);
 const staff=useStaffNames();
 const prices=useLabTestPrices(own),billingOn=useModuleOn("M19"),mayBill=useMayRead("billing"),maySetPrice=billingOn&&mayBill; // the way to the price list, only for whoever may open billing, and while it is switched on
 const priceOf=(r:Row)=>prices instanceof Map?prices.get(s(r.testCode))?.text??"—":"—";
 // Proposals to retire (GET config/retirements): they wait on the same tab as the other proposals, for another person's decision.
 const [retiring,setRetiring]=useState<Row[]|null>(null),[retiringFailed,setRetiringFailed]=useState(false);
 const loadRetiring=useCallback(async()=>{
  const r=await get<{retirements:Row[]}>("config/retirements",true);
  if(r&&Array.isArray(r.retirements)){setRetiring(r.retirements.filter(x=>x.status==="PROPOSED"));setRetiringFailed(false);}else setRetiringFailed(true);
 },[get]);
 useEffect(()=>{void loadRetiring();},[loadRetiring]);
 const [query,setQuery]=useState("");
 const [tab,setTab]=useState<Tab>("tests"),[open,setOpen]=useState(""),[notes,setNotes]=useState<Record<string,string>>({}),[noteError,setNoteError]=useState("");
 const active=(k:Kind)=>(lists?.[k]??[]).filter(r=>r.status==="ACTIVE");
 const waiting=KINDS.flatMap(k=>(lists?.[k]??[]).filter(r=>r.status==="PROPOSED").map(r=>({kind:k,r})));
 const needle=query.trim().toLowerCase();
 // The drawn section chips: the sections the hospital's own tests carry, never a list made up here.
 const [sec,setSec]=useState("");
 const sections=[...new Set(active("TEST").map(r=>s(r.sectionCode)).filter(Boolean))];
 const found=active("TEST").filter(r=>matchesTest(r,query)&&(!sec||s(r.sectionCode)===sec));
 // Tests with a line that can never raise a critical alert, so the hospital can complete them. Known only when both lists were read.
 const [noCrit,setNoCrit]=useState(false),critsRead=!!lists?.CRITICAL_LIMIT&&!!lists.REFERENCE_INTERVAL;
 const bare=critsRead?found.filter(r=>withoutCritical(r,active("REFERENCE_INTERVAL"),active("CRITICAL_LIMIT"))):[];
 const onlyBare=noCrit&&critsRead&&tab==="tests",tests=onlyBare?bare:found;
 // A new search, section or tab starts at its first page.
 useEffect(()=>{setPage(0);},[needle,sec,tab,noCrit]);
 /** The minutes a result takes, as the drawing writes it: "2 h" when whole hours, otherwise minutes. */
 const readyText=(r:Row)=>{const m=Number(r.readyInMinutes);return !Number.isFinite(m)||m<=0?"—":m%60===0?(m/60)+" "+t.hours:m+" "+t.min;};
 const volumeText=(r:Row)=>r.volumeMl!=null&&s(r.volumeMl)!==""?s(r.volumeMl)+" mL":"";
 const testCodes=new Set(tests.map(r=>s(r.testCode)));
 const name=(r:Row)=>s(r.display)||plainCode(s(r.testCode),lang);
 // Drawn: "<7.0 or >20".
 const critical=(r:Row)=>criticalText(r,t.or)||"—";
 const who=(r:Row)=>r.proposedByMe?t.you:[...staff.people,...(staff.others??[])].find(p=>p.practitionerId.toLowerCase()===s(r.proposedBy).toLowerCase())?.displayName??t.staff;
 const value=(k:Kind,r:Row)=>k==="TEST"?s(r.testCode)+" · "+name(r):k==="REJECTION_REASON"?s(r.reasonCode)+" · "+s(r.display):k==="ESCALATION_TIMER"?Math.round(Number(r.timerSeconds)/60)+" "+t.minutes+" · "+escalationWords(s(r.escalateToRoleCode),lang==="fr"?"fr":"en")
  :s(r.testCode)+" · "+s(r.analyteCode)+" · "+(k==="CRITICAL_LIMIT"?w.critShort+" "+critical(r):bounds(r))+" "+s(r.unit);
 const [proposeKind,setProposeKind]=useState<Kind|null>(null),[proposeErr,setProposeErr]=useState("");
 const [pf,setPf]=useState<Record<string,string>>({}),[pfBad,setPfBad]=useState<string[]>([]),[otherList,setOtherList]=useState(false);
 const {toast}=useSteps();
 // Drawn: a proposal opens in the side panel; the opened test closes first, so one panel is in front.
 const [was,setWas]=useState<Row|null>(null);
 const openPropose=(kind:Kind,prefill:Record<string,string>={},from:Row|null=null)=>{setOpen("");setWas(from);setProposeKind(kind);setPf(prefill);setPfBad([]);setOtherList(false);setProposeErr("");};
 const pfSet=(k:string)=>(e:{target:{value:string}})=>{setPfBad(x=>x.filter(y=>y!==k));setPf(x=>({...x,[k]:e.target.value}));};
 /** The label of a field, for the line that says what is still to fill. */
 const pfName=(k:string)=>({testCode:t.pfTest,display:t.pfDisplay,terminologySystem:w.stdSystem,terminologyCode:w.stdCode,specimenTypeCode:t.pfSpecimen,requiredAnalytes:t.pfAnalytes,sectionCode:t.pfSection,readyInMinutes:t.pfReadyIn,containerText:t.pfContainer,volumeMl:t.pfVolume,
  collectionNote:t.pfCollect,analyteCode:t.pfAnalyte,unit:t.cols.unit,...(proposeKind==="CRITICAL_LIMIT"?{lowerBound:w.critLow+" / "+w.critHigh,upperBound:w.critHigh}:{lowerBound:t.pfLower+" / "+t.pfUpper,upperBound:t.pfUpper}),reasonCode:t.pfReason,timerMin:t.pfTimerMin,escalateToRoleCode:t.pfEscalateTo,sourceRef:t.pfSource} as Record<string,string>)[k]??k;
 const need=proposeKind?LAB_REQUIRED[proposeKind]:[];
 const pfField=(k:string,label:string,extra:Record<string,unknown>={},help="")=>
  <div key={k}><label htmlFor={"pf-"+k}>{label}{need.includes(k)?" *":""}</label><input id={"pf-"+k} className={css.input} required={need.includes(k)} aria-invalid={pfBad.includes(k)||undefined} aria-describedby={[pfBad.includes(k)&&proposeErr?"pf-said":"",help?"pf-"+k+"-help":""].filter(Boolean).join(" ")||undefined} value={pf[k]??""} autoComplete="off" spellCheck={false} maxLength={k==="sourceRef"?300:200} onChange={pfSet(k)} {...extra}/>{help&&<p id={"pf-"+k+"-help"} className={css.hint}>{help}</p>}</div>;
 /** The person changes the unit of a range in use. */
 const newUnit=proposeKind==="REFERENCE_INTERVAL"&&!!was&&was.kind==="REFERENCE_INTERVAL"&&!!(pf.unit??"").trim()&&s(was.unit)!==(pf.unit??"").trim()&&s(was.testCode)===(pf.testCode??"").trim()&&s(was.analyteCode)===(pf.analyteCode??"").trim();
 const leftBehind=proposeKind==="REFERENCE_INTERVAL"&&(pf.unit??"").trim()?criticalLeftBehind({testCode:(pf.testCode??"").trim(),analyteCode:(pf.analyteCode??"").trim(),unit:(pf.unit??"").trim()},active("CRITICAL_LIMIT")):null;
 /** The critical limit is typed in another unit than the normal range of the same line: the service matches units exactly. */
 const rangeUnits=proposeKind==="CRITICAL_LIMIT"&&(pf.unit??"").trim()?active("REFERENCE_INTERVAL").filter(r=>s(r.testCode)===(pf.testCode??"").trim()&&s(r.analyteCode)===(pf.analyteCode??"").trim()).map(r=>s(r.unit)):[];
 const otherUnit=rangeUnits.length&&!rangeUnits.includes((pf.unit??"").trim())?rangeUnits[0]:"";
 /** Range or critical limit: the values in use of the chosen kind are shown, so a normal range is never sent as a critical limit. */
 const switchKind=(k:Kind)=>{setProposeKind(k);setPfBad([]);setProposeErr("");setPf(x=>{const own=active(k).find(r=>s(r.testCode)===(x.testCode??"").trim()&&s(r.analyteCode)===(x.analyteCode??"").trim()&&s(r.unit)===(x.unit??"").trim());return {...x,lowerBound:s(own?.lowerBound),upperBound:s(own?.upperBound)};});};
 /** One line per changed value, "12–17 → 12–16", for the person who approves. */
 const changeLines=(kind:Kind,r:Row):string[]=>{
  if(kind==="REJECTION_REASON"||kind==="ESCALATION_TIMER")return [];
  const found=changesOf({...r,kind},active(kind));
  const left=kind==="REFERENCE_INTERVAL"?criticalLeftBehind(r,active("CRITICAL_LIMIT")):null;
  // A critical limit is read as "<7 or >20", never as a range that looks normal.
  const now=kind==="CRITICAL_LIMIT"?active(kind).filter(x=>s(x.testCode)===s(r.testCode)&&s(x.analyteCode)===s(r.analyteCode)):[],inUse=now.find(x=>s(x.unit)===s(r.unit))??now[0];
  return [...(found?found.map(c=>c.field==="range"&&inUse?t.kinds.CRITICAL_LIMIT+": "+critical(inUse)+" → "+critical(r):w.fields[c.field]+": "+c.from+" → "+c.to):[w.isNew]),...(left?[w.critical(s(left.unit))]:[])];
 };
 const submitPropose=async()=>{
  if(!proposeKind)return;
  const form={...pf,...(proposeKind==="ESCALATION_TIMER"?{timerSeconds:String(Math.round(Number(pf.timerMin)*60))}:{})};
  const body=labSettingBody(proposeKind,form);
  const {missing,wrong}=labSettingProblems(proposeKind,pf);
  if(!body||missing.length||wrong.length){
   setPfBad([...missing,...wrong]);
   setProposeErr([missing.length?w.toFill+missing.map(pfName).join(", ")+".":"",wrong.length?w.toCorrect+wrong.map(pfName).join(", ")+". "+w.codeShape:""].filter(Boolean).join(" ")||t.pfInvalid);
   document.getElementById("pf-"+([...missing,...wrong][0]??""))?.focus();return;}
  setProposeErr("");
  if(await post("config/"+proposeKind,body)){
   // The unit is part of a range's identity in the service: a new unit is a new range, so the one in the old unit is proposed for removal with it.
   const removed=!newUnit||await post("config/versions/"+s(was?.configId)+"/retirement",{sourceRef:body.sourceRef});
   setProposeKind(null);setPf({});setWas(null);toast(removed?PROPOSE[own].sent+". "+w.approver:w.oldKept);void load();if(newUnit)void loadRetiring();}
  else setProposeErr(notSavedText());
 };
 const proposeBtn=(label:string,kind:Kind,prefill:Record<string,string>,from:Row|null=null)=>(
  <button key={label} type="button" className={css.chip} disabled={busy||!may.propose} title={may.propose?undefined:w.noPropose} onClick={()=>openPropose(kind,prefill,from)}>{label}</button>);
 const rangeForm=(r:Row)=>({testCode:s(r.testCode),analyteCode:s(r.analyteCode),unit:s(r.unit),lowerBound:s(r.lowerBound),upperBound:s(r.upperBound),appliesToSex:s(r.appliesToSex),ageFromDays:s(r.ageFromDays),ageToDays:s(r.ageToDays),includesLower:r.includesLower===true?"true":"",includesUpper:r.includesUpper===true?"true":""});
 const forWhom=(r:Row)=>{const who=populationText(r,lang==="fr"?"fr":"en");return who?<small> · {who}</small>:null;};
 const state=<span className={css.pill+" "+css.ok}>{t.active}</span>;
 const decide=async(kind:Kind,r:Row,decision:"ACTIVATE"|"REJECT")=>{
  const id=s(r.configId),note=(notes[id]??"").trim();
  if(decision==="REJECT"&&!note){setNoteError(id);return;}
  setNoteError("");
  if(!await confirm({title:decision==="ACTIVATE"?t.approve:t.reject,message:(decision==="ACTIVATE"?t.approveConfirm:t.rejectConfirm)+" "+t.kinds[kind]+": "+value(kind,r)+[...changeLines(kind,r)].map(x=>". "+x).join(""),confirmLabel:decision==="ACTIVATE"?t.approve:t.reject,tone:decision==="ACTIVATE"?"primary":"danger"}))return;
  if(await post("config/versions/"+id+"/review",{decision,...(decision==="REJECT"?{note}:{})}))void load();
 };
 /** What a proposal would retire, in the words of its kind; a proposal carries no bounds, so the unit says which range or limit it is. */
 const retireWord=lang==="fr"?"Retirer : ":"Retire: ";
 const retireValue=(r:Row)=>retireWord+(r.kind==="TEST"?s(r.testCode)+" · "+name(r):r.kind==="REJECTION_REASON"?s(r.reasonCode)+" · "+s(r.display):[s(r.testCode),s(r.analyteCode),s(r.unit)].filter(Boolean).join(" · ")||t.kinds[r.kind as Kind]||"")+" · "+t.version+" "+s(r.version);
 const decideRetirement=async(r:Row,decision:"APPROVE"|"REJECT")=>{
  const id=s(r.retirementId),note=(notes[id]??"").trim();
  if(decision==="REJECT"&&!note){setNoteError(id);return;}
  setNoteError("");
  if(!await confirm({title:decision==="APPROVE"?t.approve:t.reject,message:retireValue(r),confirmLabel:decision==="APPROVE"?t.approve:t.reject,tone:decision==="APPROVE"?"primary":"danger"}))return;
  if(await post("config/retirements/"+id+"/review",{decision,...(decision==="REJECT"?{note}:{})})){void loadRetiring();void load();}
 };
 const ranges=(k:Kind)=>active(k).filter(r=>!needle&&!sec||testCodes.has(s(r.testCode)));
 const counts:Record<Tab,number|undefined>={tests:active("TEST").length,sampleTypes:undefined,ranges:undefined,critical:undefined,reasons:undefined,timer:undefined,waiting:waiting.length+(retiring?.length??0)};
 const chosen=active("TEST").find(r=>s(r.configId)===open);
 const retireChosen=async()=>{
  if(!chosen)return;
  // The proposal cites a source: the one of the version it would retire. Another person approves it (V1178).
  if(!await confirm({title:t.proposeRetire,message:s(chosen.testCode)+" "+name(chosen)+". "+(onePerson?(lang==="fr"?"L’analyse est retirée tout de suite.":"The test is retired at once."):lang==="fr"?"Le retrait doit ensuite être approuvé.":"The retirement must then be approved."),confirmLabel:onePerson?t.proposeRetire:PROPOSE[lang==="fr"?"fr":"en"].send,tone:"primary"}))return;
  if(onePerson){if(await post("config/versions/"+s(chosen.configId)+"/retire")){setOpen("");void load();}return;}
  if(await post("config/versions/"+s(chosen.configId)+"/retirement",{sourceRef:s(chosen.sourceRef)||s(chosen.testCode)})){setOpen("");toast(PROPOSE[lang==="fr"?"fr":"en"].sent);void loadRetiring();}
 };
 const body=():ReactNode=>{
  // A list that could not be read says so; it is never shown as empty.
  if(!lists)return <ReadLine failed={false} reload={()=>void load()}/>;
  if(tab!=="waiting"&&!lists[TAB_KIND[tab]]||tab==="waiting"&&KINDS.every(k=>!lists[k]))return <ReadLine failed reload={()=>{void load();void loadRetiring();}}/>;
  // Nothing set up yet is no fault: it says what this list is for and who fills it.
  const unset=<Empty inside>{w.unset[tab==="ranges"||tab==="critical"||tab==="reasons"||tab==="timer"?tab:"tests"]}{tab!=="timer"&&" "+w.fills}</Empty>,none=needle||sec?<Empty inside>{t.noMatch}</Empty>:unset;
  switch(tab){
   // Drawn table: code, test, section, sample, analytes, price, ready in, state, Open. Section and ready in are the hospital's own settings (V523);
   // the price is read from billing (M19 service tariffs LAB_TEST and tariff prices); a dash when billing has no price or refuses the read.
   // The owner asked to read the ranges here (22 December 2026): the drawn count of analytes is the lines themselves, the first three, the rest under Open.
   case "tests":{const at=pageOf(tests,page,PAGE_ROWS);return <><Table label={t.catalogTabs.tests} head={[t.cols.code,t.cols.test,t.cols.section,t.cols.sample,w.unitRange,t.cols.price,t.cols.readyIn,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!tests.length&&(onlyBare&&found.length>0?<Empty inside>{t.noRows}</Empty>:none)}>
     {at.rows.map(r=><tr key={s(r.configId)}><td><b>{s(r.testCode)}</b></td><td>{name(r)}</td><td>{s(r.sectionCode)?plainCode(s(r.sectionCode),lang):"—"}</td><td>{plainCode(s(r.specimenTypeCode),lang)||"—"}</td>
      <td>{(()=>{const lines=testLines(r,active("REFERENCE_INTERVAL"),active("CRITICAL_LIMIT"));return <>{lines.slice(0,3).map(l=><div key={l.analyte+l.unit}>{plainCode(l.analyte,lang)}: {lists.REFERENCE_INTERVAL?bounds(l.ref??{}):"?"} {l.unit}{critsRead&&<> · <span className={l.crit?css.red:css.muted}>{l.crit?w.critShort+" "+critical(l.crit):w.noCrit}</span></>}</div>)}{lines.length>3?<div className={css.muted}>+ {lines.length-3} {w.more}</div>:!lines.length&&"—"}</>;})()}</td><td title={prices instanceof Map?undefined:t.priceFromBilling}>{priceOf(r)}</td><td>{readyText(r)}</td><td>{state}</td>
      <td><button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setOpen(s(r.configId))}>{t.open}</button></td></tr>)}</Table>{tests.length>0&&<Pager at={at} total={tests.length} go={setPage} lang={own}/>}</>;}
   // Drawn rows: sample type, container, volume, Edit; the sample types are those of the hospital's tests, the container and volume those the tests of that type carry.
   case "sampleTypes":{const types=[...new Set(active("TEST").map(r=>s(r.specimenTypeCode)).filter(Boolean))];
    const of=(code:string,pick:(r:Row)=>string)=>[...new Set(active("TEST").filter(r=>s(r.specimenTypeCode)===code).map(pick).filter(Boolean))].join(", ")||"—";
    return types.length?<div>{types.map(code=><DrawnRow key={code} c="1fr 1fr 100px 90px">{[<b key="n">{plainCode(code,lang)}</b>,of(code,r=>s(r.containerText)),of(code,volumeText),
     <button key="e" type="button" className={css.chip} onClick={()=>openPropose("TEST",{specimenTypeCode:code})}>{t.edit}</button>]}</DrawnRow>)}</div>:<Empty>{t.noRows}</Empty>;}
   // Drawn table: test, analyte, unit, reference range, source, state, Propose change. The critical limits have their own tab.
   case "ranges":{const list=ranges("REFERENCE_INTERVAL");const at=pageOf(list,page,PAGE_ROWS);
    return <><Table label={t.catalogTabs.ranges} head={[t.cols.test,t.cols.analyte,t.cols.unit,t.cols.range,t.cols.source,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!list.length&&none}>
     {at.rows.map(r=><tr key={s(r.configId)}><td><b>{s(r.testCode)}</b></td><td>{s(r.analyteCode)}</td><td>{s(r.unit)||"—"}</td><td>{bounds(r)}{forWhom(r)}</td><td>{s(r.sourceRef)||"—"}</td><td>{state}</td><td>{proposeBtn(t.proposeChange,"REFERENCE_INTERVAL",rangeForm(r),r)}</td></tr>)}</Table>{list.length>0&&<Pager at={at} total={list.length} go={setPage} lang={own}/>}</>;}
   case "critical":{const k=TAB_KIND[tab],list=ranges(k);const at=pageOf(list,page,PAGE_ROWS);
    return <><StandardLimits lang={lang==="fr"?"fr":"en"} may={may.propose} why={w.noPropose} version={(lists?.CRITICAL_LIMIT??[]).length} done={()=>void load()}/><Table label={t.catalogTabs[tab]} head={[t.cols.test,t.cols.analyte,t.cols.unit,t.cols.criticalWhen,t.cols.source,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!list.length&&none}>
     {at.rows.map(r=><tr key={s(r.configId)}><td><b>{s(r.testCode)}</b></td><td>{s(r.analyteCode)}</td><td>{s(r.unit)||"—"}</td><td><span className={css.red}>{critical(r)}</span>{forWhom(r)}</td><td>{s(r.sourceRef)||"—"}</td><td>{state}</td><td>{proposeBtn(t.proposeChange,"CRITICAL_LIMIT",rangeForm(r),r)}</td></tr>)}</Table>{list.length>0&&<Pager at={at} total={list.length} go={setPage} lang={own}/>}</>;}
   case "reasons":{const list=active("REJECTION_REASON");
    return <Table label={t.catalogTabs.reasons} head={[t.cols.code,t.cols.reason,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!list.length&&unset}>
     {list.map(r=><tr key={s(r.configId)}><td>{s(r.reasonCode)}</td><td>{s(r.display)||plainCode(s(r.reasonCode),lang)}</td><td>{state}</td><td>{proposeBtn(t.proposeChange,"REJECTION_REASON",{reasonCode:s(r.reasonCode),display:s(r.display)})}</td></tr>)}</Table>;}
   case "timer":{const list=active("ESCALATION_TIMER");
    return <Table label={t.catalogTabs.timer} head={[t.cols.after,t.cols.escalateTo,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!list.length&&unset}>
     {list.map(r=><tr key={s(r.configId)}><td>{Math.round(Number(r.timerSeconds)/60)} {t.minutes}</td><td>{escalationWords(s(r.escalateToRoleCode),lang==="fr"?"fr":"en")}</td><td>{state}</td><td>{proposeBtn(t.proposeChange,"ESCALATION_TIMER",{timerMin:String(Math.round(Number(r.timerSeconds)/60)),escalateToRoleCode:s(r.escalateToRoleCode)})}</td></tr>)}</Table>;}
   case "waiting":return <><p className={css.hint}>{w.approver}</p>
     {/* One list that could not be read does not hide the others; it is named, so nobody takes the page for complete. */}
     {(failed||retiringFailed)&&<ReadLine failed words={failed?w.waitPart:w.waitRetire} reload={()=>{void load();void loadRetiring();}}/>}<Table label={t.catalogTabs.waiting} head={[t.cols.what,t.cols.change,t.cols.by,t.cols.source,<span key="a" className="visually-hidden">{t.cols.action}</span>]} note={!waiting.length&&!retiring?.length&&!failed&&!retiringFailed&&<Empty inside>{t.noRows}</Empty>}>
     {waiting.map(({kind,r})=>{const id=s(r.configId);return <tr key={id}><td>{t.kinds[kind]}</td><td>{value(kind,r)}{forWhom(r)}{changeLines(kind,r).map(x=><div key={x} className={css.muted} style={{whiteSpace:"normal"}}>{x}</div>)}</td><td>{who(r)}</td><td>{s(r.sourceRef)||"—"}</td>
      <td>{r.proposedByMe&&r.ownProposalAllowed!==true?<span className={css.muted}>{t.ownProposal}</span>:!may.review?<span className={css.muted}>{w.noReview}</span>:<span className={css.decide}>
       <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void decide(kind,r,"ACTIVATE")}><Check aria-hidden="true"/>{t.approve}</button>
       <input className={css.input} aria-label={t.rejectNote} placeholder={t.rejectNote} maxLength={300} value={notes[id]??""} aria-invalid={noteError===id||undefined} aria-describedby={noteError===id?"lab-note-"+id:undefined} onChange={e=>{const v=e.target.value;setNotes(x=>({...x,[id]:v}));}}/>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>void decide(kind,r,"REJECT")}><X aria-hidden="true"/>{t.reject}</button>
       {noteError===id&&<span id={"lab-note-"+id} className={css.red} role="alert">{t.needNote}</span>}</span>}</td></tr>;})}
     {(retiring??[]).map(r=>{const id=s(r.retirementId);return <tr key={id}><td>{t.kinds[r.kind as Kind]??s(r.kind)}</td><td>{retireValue(r)}</td><td>{r.proposedByMe?t.you:s(r.proposedByName)||who(r)}</td><td>{s(r.sourceRef)||"—"}</td>
      <td>{r.proposedByMe&&r.ownProposalAllowed!==true?<span className={css.muted}>{t.ownProposal}</span>:!may.review?<span className={css.muted}>{w.noReview}</span>:<span className={css.decide}>
       <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void decideRetirement(r,"APPROVE")}><Check aria-hidden="true"/>{t.approve}</button>
       <input className={css.input} aria-label={t.rejectNote} placeholder={t.rejectNote} maxLength={300} value={notes[id]??""} aria-invalid={noteError===id||undefined} aria-describedby={noteError===id?"lab-note-"+id:undefined} onChange={e=>{const v=e.target.value;setNotes(x=>({...x,[id]:v}));}}/>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>void decideRetirement(r,"REJECT")}><X aria-hidden="true"/>{t.reject}</button>
       {noteError===id&&<span id={"lab-note-"+id} className={css.red} role="alert">{t.needNote}</span>}</span>}</td></tr>;})}</Table></>;
  }
 };
 // The button at the right adds what the open tab lists: a rejection reason had no way in, and a hospital without a timer could not propose its first.
 // On the ranges and the critical limits it proposes one of those, not a test.
 const newKind:Kind=tab==="ranges"?"REFERENCE_INTERVAL":tab==="critical"?"CRITICAL_LIMIT":tab==="reasons"?"REJECTION_REASON":tab==="timer"&&!active("ESCALATION_TIMER").length?"ESCALATION_TIMER":"TEST";
 // The analytes of the opened test with their ranges and limits, all from the hospital's settings.
 const lines=chosen?testLines(chosen,active("REFERENCE_INTERVAL"),active("CRITICAL_LIMIT")):[];
 const pendingHere=chosen&&(waiting.some(x=>s(x.r.testCode)===s(chosen.testCode))||(retiring??[]).some(r=>s(r.testCode)===s(chosen.testCode)));
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.title.catalog}>{/* <total-pharmacy-lab> the drawn Test Catalog tabs (6-laboratory.html): Tests, Sample types, Reference ranges, Critical limits, Rejection reasons, Escalation timer, Waiting for approval. */}{(["tests","sampleTypes","ranges","critical","reasons","timer","waiting"] as Tab[]).filter(k=>k!=="sampleTypes"||sampleTypes).map(k=><button key={k} type="button" className={k==="critical"?css.chip+" "+css.chipCrit:css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.catalogTabs[k]}{counts[k]!==undefined&&lists?` (${counts[k]})`:""}</button>)}</div>
  {/* Drawn on every tab: the search, the section chips, then Propose new test at the right. Another person approves the proposal. */}
  <div className={css.bar}><input className={css.input+" "+css.inputWide} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.findTest} aria-label={t.findTest}/>
   {/* The hospital's own sections, from its tests; "All sections" stands there even while no test carries a section. */}
   <div className={css.inRow} role="group" aria-label={t.cols.section}>
    {["",...sections].map(x=><button key={x||"all"} type="button" className={css.chip} aria-pressed={sec===x} onClick={()=>setSec(x)}>{x?plainCode(x,lang):t.allSections}</button>)}</div>
   {tab==="tests"&&critsRead&&<button type="button" className={css.chip} aria-pressed={noCrit} onClick={()=>setNoCrit(x=>!x)}>{w.onlyNoCrit} ({bare.length})</button>}
   <span className={css.spacer}/>{tab==="critical"&&<PrintListLink list="lab-critical" className={css.chip} label={["Critical limits","Limites critiques"]}/>}{tab==="sampleTypes"&&<PrintListLink list="lab-samples" className={css.chip} label={["Tubes and samples guide","Guide des tubes et échantillons"]}/>}<LabTestListOutput lang={own} all={active("TEST")} shown={tests} filter={[query.trim(),sec?plainCode(sec,lang):"",onlyBare?w.onlyNoCrit:""].filter(Boolean).join(" · ")} refs={lists?.REFERENCE_INTERVAL?active("REFERENCE_INTERVAL"):null} crits={lists?.CRITICAL_LIMIT?active("CRITICAL_LIMIT"):null} prices={prices instanceof Map?prices:null} ready={readyText}/>
   <button type="button" className={css.chip+" "+css.chipPrimary} aria-haspopup="dialog" disabled={busy||!may.propose} title={may.propose?undefined:w.noPropose} onClick={()=>openPropose(newKind)}><Plus aria-hidden="true"/>{newKind==="TEST"?<>{t.proposeTest}</>:PROPOSE[own].titles[newKind]}</button></div>
  {tab==="tests"&&lists&&!lists.REFERENCE_INTERVAL&&<StaleLine reload={()=>void load()}/>}
  {body()}
  {tab==="timer"&&active("ESCALATION_TIMER").length>0&&<p className={css.hint}>{w.timerNote}</p>}
  {(tab==="critical"||tab==="timer")&&lists?.ESCALATION_TIMER&&!active("ESCALATION_TIMER").length&&<p className={css.hint} role="status">{w.noTimer}</p>}
  {tab==="tests"&&<p className={css.hint}>{w.priceBy}{maySetPrice&&<> <a href="/workforce/billing/billing-account?tab=prices">{w.priceLink}</a></>}</p>}
  {tab==="tests"&&prices==="refused"&&<NotConnected lang={lang==="fr"?"fr":"en"} title={t.cols.price} reason={t.priceFromBilling}/>}
  {/* Drawn: the side panel with the title of what is proposed; Send for approval. */}
  <SidePanel open={!!proposeKind} onClose={()=>setProposeKind(null)} title={proposeKind?PROPOSE[lang==="fr"?"fr":"en"].titles[proposeKind]:""} closeLabel={t.close}>{proposeKind&&<>
   {(proposeKind==="REFERENCE_INTERVAL"||proposeKind==="CRITICAL_LIMIT")&&<><label htmlFor="pf-kind">{PROPOSE[lang==="fr"?"fr":"en"].kind}</label>
    <select id="pf-kind" className={css.input} value={proposeKind} onChange={e=>switchKind(e.target.value as Kind)}>{(["REFERENCE_INTERVAL","CRITICAL_LIMIT"] as const).map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></>}
   {/* A test the hospital offers fills in the code, the name and its reference; sample type and analytes stay for the laboratory to enter. */}
   {proposeKind==="TEST"&&<OfferedLabPicker lang={lang==="fr"?"fr":"en"} value={pf.terminologySystem===LAB_REFERENCE_SYSTEM?pf.terminologyCode??"":""} onPick={(x,display)=>setPf(v=>({...v,testCode:x.refCode,display,terminologySystem:LAB_REFERENCE_SYSTEM,terminologyCode:x.refCode,sourceRef:"Cameroon national laboratory reference CM-2026-12-06 ("+x.refCode+")"}))}/>}
   <div>
    {proposeKind==="TEST"&&<>{pfField("testCode",t.pfTest,{},w.codeHelp)}{pfField("display",t.pfDisplay)}
     <div><label htmlFor="pf-terminologySystem">{w.stdSystem}</label><select id="pf-terminologySystem" className={css.input} aria-invalid={pfBad.includes("terminologySystem")||undefined} aria-describedby={pfBad.includes("terminologySystem")&&proposeErr?"pf-said pf-std-help":"pf-std-help"} value={otherList?"*":pf.terminologySystem??""} onChange={e=>{const other=e.target.value==="*",v=other?"":e.target.value;setOtherList(other);setPfBad(x=>x.filter(k=>!k.startsWith("terminology")));setPf(x=>({...x,terminologySystem:v,...(v?{}:{terminologyCode:""})}));}}>
      <option value="">{w.ownCode}</option><option value={LAB_REFERENCE_SYSTEM}>{w.nationalList}</option>{pf.terminologySystem&&!otherList&&pf.terminologySystem!==LAB_REFERENCE_SYSTEM&&<option value={pf.terminologySystem}>{pf.terminologySystem===LOCAL_CODE_SYSTEM?w.ownCode:pf.terminologySystem}</option>}<option value="*">{w.otherList}</option></select><p id="pf-std-help" className={css.hint}>{w.stdHelp}</p></div>
     {otherList&&<div><label htmlFor="pf-otherList">{w.listAddress}</label><input id="pf-otherList" className={css.input} maxLength={128} value={pf.terminologySystem??""} onChange={pfSet("terminologySystem")}/></div>}
     {(otherList||!!pf.terminologySystem&&pf.terminologySystem!==LOCAL_CODE_SYSTEM)&&pfField("terminologyCode",w.stdCode)}{pfField("specimenTypeCode",t.pfSpecimen,{list:"pf-samples"})}<datalist id="pf-samples">{[...new Set(active("TEST").map(r=>s(r.specimenTypeCode)).filter(Boolean))].map(x=><option key={x} value={x}>{plainCode(x,lang)}</option>)}</datalist>{pfField("requiredAnalytes",t.pfAnalytes,{},w.linesHelp)}{pfField("sectionCode",t.pfSection,{list:"pf-sections"},w.sectionHelp)}<datalist id="pf-sections">{[...new Set([...sections,...LAB_SECTIONS])].map(x=><option key={x} value={x}>{plainCode(x,lang)}</option>)}</datalist>{pfField("readyInMinutes",t.pfReadyIn,{type:"number",min:1,inputMode:"numeric"})}{pfField("containerText",t.pfContainer,{maxLength:80})}{pfField("volumeMl",t.pfVolume,{inputMode:"decimal"})}{pfField("collectionNote",t.pfCollect,{maxLength:400})}</>}
    {(proposeKind==="REFERENCE_INTERVAL"||proposeKind==="CRITICAL_LIMIT")&&<>{pfField("testCode",t.pfTest)}{pfField("analyteCode",t.pfAnalyte)}{pfField("unit",t.cols.unit,{},proposeKind==="CRITICAL_LIMIT"?w.critUnitHelp:"")}{pfField("lowerBound",proposeKind==="CRITICAL_LIMIT"?w.critLow:t.pfLower,{inputMode:"decimal"})}{pfField("upperBound",proposeKind==="CRITICAL_LIMIT"?w.critHigh:t.pfUpper,{inputMode:"decimal"})}{proposeKind==="CRITICAL_LIMIT"&&<><p className={css.hint}>{w.critHelp}</p>
     {([["includesLower",lang==="fr"?"La limite basse elle-même est critique (≤)":"The lower limit itself is critical (≤)"],["includesUpper",lang==="fr"?"La limite haute elle-même est critique (≥)":"The upper limit itself is critical (≥)"]] as const).map(([k,label])=><label key={k}><input type="checkbox" checked={pf[k]==="true"} onChange={e=>{const on=e.target.checked;setPf(x=>({...x,[k]:on?"true":""}));}}/> {label}</label>)}</>}</>}
    {(proposeKind==="REFERENCE_INTERVAL"||proposeKind==="CRITICAL_LIMIT")&&<><div><label htmlFor="pf-sex">{lang==="fr"?"Pour qui (facultatif)":"For whom (optional)"}</label>
     <select id="pf-sex" className={css.input} value={pf.appliesToSex??""} onChange={e=>{const v=e.target.value;setPf(x=>({...x,appliesToSex:v}));}}><option value="">{lang==="fr"?"Tous les patients":"Every patient"}</option><option value="MALE">{lang==="fr"?"Hommes":"Male"}</option><option value="FEMALE">{lang==="fr"?"Femmes":"Female"}</option></select></div>
     {pfField("ageFromDays",lang==="fr"?"À partir de l’âge de (jours, facultatif)":"From the age of (days, optional)",{inputMode:"numeric"})}{pfField("ageToDays",lang==="fr"?"Jusqu’à l’âge de (jours, facultatif)":"Up to the age of (days, optional)",{inputMode:"numeric"},lang==="fr"?"1 an = 365 jours. Un patient dont l’âge ou le sexe n’est pas noté reçoit la ligne valable pour tous.":"1 year = 365 days. A patient whose age or sex is not recorded gets the row for every patient.")}</>}
    {proposeKind==="REJECTION_REASON"&&<>{pfField("reasonCode",t.pfReason)}{pfField("display",t.pfDisplay)}</>}
    {proposeKind==="ESCALATION_TIMER"&&<>{pfField("timerMin",t.pfTimerMin,{type:"number",min:1,inputMode:"numeric"},w.timerNote)}<div><label htmlFor="pf-escalateToRoleCode">{t.pfEscalateTo} *</label><select id="pf-escalateToRoleCode" className={css.input} required aria-invalid={pfBad.includes("escalateToRoleCode")||undefined} aria-describedby={pfBad.includes("escalateToRoleCode")&&proposeErr?"pf-said":undefined} value={pf.escalateToRoleCode??""} onChange={e=>{const v=e.target.value;setPfBad(x=>x.filter(k=>k!=="escalateToRoleCode"));setPf(x=>({...x,escalateToRoleCode:v}));}}><option value="">—</option>
     {escalationChoices(pf.escalateToRoleCode??"",lang==="fr"?"fr":"en").map(x=><option key={x.code} value={x.code}>{x.words}</option>)}</select></div></>}
    {pfField("sourceRef",t.pfSource)}
   </div>
   {newUnit&&<p className={css.hint} role="status">{w.unitChange}</p>}
   {otherUnit&&<p className={css.err} role="alert">{w.critUnit(otherUnit)}</p>}
   {leftBehind&&<p className={css.err} role="alert">{w.critical(s(leftBehind.unit))}</p>}
   <p className={css.hint}>{w.approver}</p>
   {proposeErr&&<p id="pf-said" className={css.err} role="alert">{proposeErr}</p>}
   <div className={flow.acts}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void submitPropose()}><Send aria-hidden="true"/>{PROPOSE[lang==="fr"?"fr":"en"].send}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setProposeKind(null)}>{t.cancel}</button>
   </div></>}
  </SidePanel>
  <SidePanel open={!!chosen} onClose={()=>setOpen("")} title={chosen?name(chosen):t.details} closeLabel={t.close}>
   {chosen&&<>
    <div className={css.m}><b>{s(chosen.testCode)}{s(chosen.terminologyCode)&&s(chosen.terminologySystem)!==LOCAL_CODE_SYSTEM?" · "+s(chosen.terminologySystem)+" "+s(chosen.terminologyCode):""}</b><small>{[s(chosen.sectionCode)?plainCode(s(chosen.sectionCode),lang):"",plainCode(s(chosen.specimenTypeCode),lang),readyText(chosen)!=="—"?t.cols.readyIn+" "+readyText(chosen):""].filter(Boolean).join(" · ")}</small><small>{t.cols.price}: {priceOf(chosen)}{prices instanceof Map?prices.has(s(chosen.testCode))?"":" · "+w.noPrice:" ("+t.priceFromBilling+")"}</small><small>{w.priceBy}{maySetPrice&&<> <a href="/workforce/billing/billing-account?tab=prices">{w.priceLink}</a></>}</small></div>
    <Table label={t.cols.analytes} head={[t.cols.analyte,t.cols.unit,t.cols.range,t.cols.criticalWhen,<span key="a" className="visually-hidden">{t.cols.action}</span>]}>{lines.map(l=><tr key={l.analyte+l.unit}><td>{plainCode(l.analyte,lang)}</td><td>{l.unit||"—"}</td><td>{bounds(l.ref??{})}</td><td>{l.crit?<span className={css.red}>{critical(l.crit)}</span>:critsRead?w.noCrit:"?"}</td>
      <td><button type="button" className={css.chip} disabled={busy||!may.propose||!lists?.REFERENCE_INTERVAL} title={may.propose?undefined:w.noPropose} aria-label={w.change+": "+plainCode(l.analyte,lang)} onClick={()=>openPropose("REFERENCE_INTERVAL",l.ref?rangeForm(l.ref):{testCode:s(chosen.testCode),analyteCode:l.analyte,unit:l.unit},l.ref??null)}><Pencil aria-hidden="true"/>{w.change}</button>
       <button type="button" className={css.chip} disabled={busy||!may.propose||!critsRead} title={may.propose?undefined:w.noPropose} aria-label={w.critBtn+": "+plainCode(l.analyte,lang)} onClick={()=>openPropose("CRITICAL_LIMIT",l.crit?rangeForm(l.crit):{testCode:s(chosen.testCode),analyteCode:l.analyte,unit:l.unit},l.crit??null)}><Pencil aria-hidden="true"/>{w.critBtn}</button></td></tr>)}</Table>
    {pendingHere&&<p className={css.hint} role="status">{w.waiting}</p>}
    {!may.propose&&<p className={css.hint}>{w.noPropose}</p>}
    {(s(chosen.containerText)||volumeText(chosen)||s(chosen.collectionNote))&&<div className={css.m}><b>{t.howToCollect}</b>
     <small>{[plainCode(s(chosen.specimenTypeCode),lang),s(chosen.containerText),volumeText(chosen)].filter(Boolean).join(" · ")}</small>{s(chosen.collectionNote)&&<small>{s(chosen.collectionNote)}</small>}</div>}
    <div className={css.m}><b>{t.history}</b><small>{t.version} {s(chosen.version)} · {t.cols.source}: {s(chosen.sourceRef)||"—"}</small></div>
    <div className={css.bar}>
      <button type="button" className={css.chip} disabled={busy||!may.propose} onClick={()=>openPropose("REFERENCE_INTERVAL",{testCode:s(chosen.testCode),analyteCode:words(chosen.requiredAnalytes)[0]??""})}>{t.proposeRange}</button>
      <button type="button" className={css.chip} disabled={busy||!may.propose} onClick={()=>openPropose("TEST",{testCode:s(chosen.testCode),display:s(chosen.display),terminologySystem:s(chosen.terminologySystem),terminologyCode:s(chosen.terminologyCode),specimenTypeCode:s(chosen.specimenTypeCode),requiredAnalytes:words(chosen.requiredAnalytes).join(", "),sectionCode:s(chosen.sectionCode),readyInMinutes:s(chosen.readyInMinutes),containerText:s(chosen.containerText),volumeMl:s(chosen.volumeMl),collectionNote:s(chosen.collectionNote)})}>{t.edit}</button>
      <button type="button" className={css.chip} disabled={busy||!(onePerson?may.review:may.propose)} onClick={()=>void retireChosen()}>{t.proposeRetire}</button>
     </div>
   </>}
  </SidePanel>
 </div>;
}

// ---------------- results: the drawn chips over the order steps and the open critical notifications ----------------
type ResultTab="validate"|"release"|"released"|"critical";
/** Reads the reports of the verified orders a few at a time: an order is "released" once the laboratory service lists a report for it. */
/** Which validated orders are released: the order list itself carries the time of the first released report (releasedAt), so nothing more is read. */
function useReleased(verified:Row[]|null):Record<string,boolean>|null{
 return useMemo(()=>verified?Object.fromEntries(verified.map(r=>[s(r.orderId),s(r.releasedAt)!==""])):null,[verified]);
}
/** When the overdue check last ran (by the server, or by a person). Unknown is said as unknown, never as "never". */
function LastSweep(){
 const {t,get}=useLab();const {changed}=useSteps();
 const [last,setLast]=useState<{at:string|null}|null|"failed">(null);
 useEffect(()=>{let live=true;void get<{lastRunAt:string|null}>("critical/sweep/last",true).then(r=>{if(live)setLast(r&&"lastRunAt" in r?{at:r.lastRunAt??null}:"failed");});return()=>{live=false;};},[get,changed]);
 return <p className={css.hint} role="status">{t.noTimeout} {t.sweepAuto} {last===null?t.loading:last==="failed"?t.sweepUnknown:last.at?t.lastSweep+": "+when(last.at):t.neverSwept}</p>;
}
function Results({t}:{t:LabPageText}){
 const {office}=useLabViewer();
 const {lang,t:lt,post,busy,confirm}=useLab();
 const toValidate=useLabList("orders/status/PROCESSED","orders"),verified=useLabList("orders/status/VERIFIED","orders"),critical=useLabList("critical/open","notifications");
 const released=useReleased(verified.rows);
 // Values that wait for a second person, and corrections of released reports (GET results/pending): the order of a correction stays VERIFIED,
 // so the lists by status cannot show it. One line per order; a correction still to validate comes before one to release.
 // A sample validated after the report went out waits for a new version too: it corrects nothing, so it is not called a correction.
 const pending=useLabList("results/pending","results");
 const corrections=(release:boolean):Row[]=>{
  const byOrder=new Map<string,Row>();
  for(const r of (pending.rows??[]).filter(x=>release?x.waitingFor==="CORRECTED_REPORT":x.amendsResultId&&x.waitingFor!=="CORRECTED_REPORT")){
   const id=s(r.orderId),seen=byOrder.get(id);
   if(seen&&r.amendsResultId)seen.correction=true;
   if(seen){const codes=seen.testCodes as string[];if(!codes.includes(s(r.testCode)))codes.push(s(r.testCode));}
   else byOrder.set(id,{orderId:id,patientId:r.patientId,testCodes:[s(r.testCode)],requestedAt:r.enteredAt,correction:!!r.amendsResultId});
  }
  return [...byOrder.values()];
 };
 const toCheck=corrections(false),checking=new Set(toCheck.map(r=>s(r.orderId)));
 const toIssue=corrections(true).filter(r=>!checking.has(s(r.orderId))),issuing=new Set(toIssue.map(r=>s(r.orderId)));
 // Values of a sample that has arrived while another sample of the order is awaited: the order is in neither list by status, the values wait all the same.
 const listed=new Set([...(toValidate.rows??[]),...(verified.rows??[])].map(r=>s(r.orderId)));
 const early:Row[]=[...new Map((pending.rows??[]).filter(x=>x.status==="ENTERED"&&!x.amendsResultId&&!listed.has(s(x.orderId))).map(x=>[s(x.orderId),x] as const)).entries()].map(([id,x])=>({orderId:id,patientId:x.patientId,requestedAt:x.enteredAt,
  testCodes:[...new Set((pending.rows??[]).filter(y=>s(y.orderId)===id).map(y=>s(y.testCode)))]}));
 const settled=(r:Row)=>!checking.has(s(r.orderId))&&!issuing.has(s(r.orderId));
 /** The values of one order on this tab: what must be validated, or the corrected values to release. */
 const valuesOf=(r:Row)=>(pending.rows??[]).filter(x=>s(x.orderId)===s(r.orderId)&&(x.waitingFor==="CORRECTED_REPORT")===(tab==="release"));
 const [tab,setTab]=useState<ResultTab>("validate");
 const [preview,setPreview]=useState<Row|null>(null);
 const testNames=useTestNames();
 const all=[...(toValidate.rows??[]),...(verified.rows??[]),...(critical.rows??[]),...(pending.rows??[])];
 const patient=usePatientNames(all.map(r=>s(r.patientId)));
 const byTab:Record<ResultTab,Row[]|null>={
  validate:toValidate.rows?[...toCheck,...early,...toValidate.rows.filter(r=>!checking.has(s(r.orderId)))]:null,
  release:verified.rows&&released?[...toIssue,...verified.rows.filter(r=>settled(r)&&released[s(r.orderId)]===false)]:null,
  released:verified.rows&&released?verified.rows.filter(r=>settled(r)&&released[s(r.orderId)]===true):null,
  critical:critical.rows?[...critical.rows].sort((a,b)=>s(a.dueAt).localeCompare(s(b.dueAt))):null,
 };
 const failed={validate:toValidate.failed||pending.failed,release:verified.failed||pending.failed,released:verified.failed,critical:critical.failed}[tab];
 const list=byTab[tab];
 const finding=(r:Row)=>[testNames(r.testCode),plainCode(s(r.analyteCode),lang),s(r.value),s(r.unit)].filter(Boolean).join(" ")||"—";
 // <total-pharmacy-lab> each row opens its step in the drawn side panel (6-laboratory.html step(), work("crit")), never an older screen.
 const {openOrder,openCritical,changed,toast,toggleFollowUp}=useSteps();const may=useLabRights(true),mayOrderTests=useMayOrderLab();
 const escalate=async()=>{
  if(!await confirm({title:t.escalateOverdue,message:t.escalateConfirm,confirmLabel:t.escalateOverdue,tone:"danger"}))return;
  if(await post("critical/sweep",{})){toast(t.escalatedToast);void critical.load();}
 };
 const reread=()=>{void toValidate.load();void pending.load();void verified.load();void critical.load();};
 useEffect(()=>{if(changed)reread();},[changed]);// eslint-disable-line react-hooks/exhaustive-deps
 const action=(r:Row)=>{
  const order=s(r.orderId);
  const say=(en:string,fr:string)=>lang==="fr"?fr:en;
  // Drawn: the next step, then Call doctor on a critical row, Correct on a released row, and Preview on every row.
  const validate=<button key="v" type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>openOrder(order,{bench:true})}>{say("Validate","Valider")}</button>;
  const release=<button key="r" type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>openOrder(order)}><ClipboardCheck aria-hidden="true"/>{lt.release}</button>;
  const view=<button key="o" type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>openOrder(order)}><FileText aria-hidden="true"/>{say("View report","Voir le compte rendu")}</button>;
  // A critical row gives no order state of its own: its next step is the one of the list its order is in; an order in none of them offers none.
  const inList=(rows:Row[]|null)=>!!rows?.some(x=>s(x.orderId)===order);
  const next=tab==="validate"||tab==="critical"&&inList(byTab.validate)?may("lab:verify")?validate:null:tab==="release"||tab==="critical"&&inList(byTab.release)?may("lab:release")?release:null:tab==="released"||tab==="critical"&&inList(byTab.released)?view:null;
  return <>{next}
   {tab==="critical"&&<button type="button" className={css.chip} onClick={()=>openCritical(s(r.notificationId).toLowerCase())}><Phone aria-hidden="true"/>{t.callDoctor}</button>}
   {/* The correction starts on the released report, which keeps the first version. */}
   {tab==="released"&&may("lab:amend")&&<button type="button" className={css.chip} onClick={()=>openOrder(order,{correct:true})}>{say("Correct","Corriger")}</button>}
   <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>inList(byTab.released)?openOrder(order):setPreview(r)}>{say("Preview","Aperçu")}</button></>;
 };
 const tone={validate:css.warn,release:css.info,released:css.ok,critical:css.crit}[tab];
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.title.results}>{(Object.keys(t.resultTabs) as ResultTab[]).map(k=>{const n=byTab[k];
   // Drawn: the Critical tab is filled red while any critical result is open (6-laboratory.html, Results).
   const hot=k==="critical"&&!!n&&n.length>0&&tab!==k;
   return <button key={k} type="button" className={css.chip} style={hot?{background:"var(--danger)",borderColor:"var(--danger)",color:"var(--on-danger)"}:undefined} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.resultTabs[k]} ({n?n.length:"—"})</button>;})}</div>
  {tab==="critical"&&<p className={css.w+" "+flow.wr} role="note"><Phone aria-hidden="true"/><span>{lt.criticalTell}</span></p>}
  {tab==="critical"&&office&&<LastSweep/>}
  {/* Drawn on every Results tab, under the tabs: the switch to the awaited results, the escalation; then the six-step bar with Validate current. */}
  {/* "Results I am waiting for" is the list of the clinician who ordered the test: offered to those who may order (a doctor, a midwife, or a
      laboratory person who holds lab:order), not to the laboratory bench, where it is always empty. */}
  <div className={css.bar}>{(office||mayOrderTests===true)&&<button type="button" className={css.chip} aria-pressed={false} data-lab-awaited="" onClick={toggleFollowUp}><Clock4 aria-hidden="true"/>{t.awaited}</button>}{may("lab:critical_sweep")&&<button type="button" className={css.chip} disabled={busy} onClick={()=>void escalate()}><Phone aria-hidden="true"/>{t.escalateOverdue}</button>}
   <span className={css.spacer}/><LabPrintTable title={t.title.results} filters={[t.resultTabs[tab]]} head={["Patient",t.cols.test,t.resultCols.result,lang==="fr"?"Demandé le / À faire avant":"Requested / due",lang==="fr"?"État":"State"]}
    rows={(list??[]).map(r=>{const values=tab==="validate"||tab==="release"?valuesOf(r):[],crit=(x:unknown)=>s(x).startsWith("CRITICAL");
     const main=r.mainResultStatus?plainCode(s(r.mainResultAnalyteCode),lang)+" "+valueWords({valueKind:r.mainResultValueKind,valueNumeric:r.mainResultValueNumeric,valueText:r.mainResultValueText,unit:r.mainResultUnit},lang):null;
     return [{text:nameAlone(patient(r.patientId)),note:recordNumber(s(r.patientId))},tab==="critical"?testNames(r.testCode):testNames(r.testCodes),
      tab==="critical"?{text:finding(r),tone:"critical" as const}:values.length?{text:values.map(x=>plainCode(s(x.analyteCode),lang)+" "+valueWords(x,lang)+(crit(x.interpretation)?lang==="fr"?" (critique)":" (critical)":"")).join("\n"),...(values.some(x=>crit(x.interpretation))?{tone:"critical" as const}:{})}
       :main?{text:main,...(crit(r.mainResultInterpretation)?{tone:"critical" as const}:{})}:null,
      when(tab==="critical"?r.dueAt:r.requestedAt),tab==="critical"?criticalState(r,lang):r.correction?"Correction":t.resultSteps[tab]];})}/></div>
  <Flow now={4}/>
  {!list?<ReadLine failed={failed} reload={reread}/>
   :list.length?<div>{list.map(r=><DrawnRow key={s(r.notificationId)||s(r.orderId)} urgent={tab==="critical"} c="minmax(150px,250px) 1fr minmax(130px,180px) 130px minmax(130px,260px)">{[
    <Who key="w" patientId={r.patientId} name={nameAlone(patient(r.patientId))} sub={recordNumber(s(r.patientId))}/>,
    tab==="critical"?<b>{testNames(r.testCode)}</b>:<><b>{testNames(r.testCodes)}</b><small>{r.correction?(lang==="fr"?"Correction envoyée":"Correction sent"):t.since} {when(r.requestedAt)}</small></>,
    tab==="critical"?<><b>{finding(r)}</b><small>{criticalState(r,lang)} · {t.due} {when(r.dueAt)}</small></>:(()=>{const values=valuesOf(r);return values.length&&(tab==="validate"||tab==="release")?<>{values.map(x=><div key={s(x.resultId)}><b className={s(x.interpretation).startsWith("CRITICAL")?css.red:undefined}>{plainCode(s(x.analyteCode),lang)} {valueWords(x,lang)}</b>
     {x.amendsResultId?<small>{lang==="fr"?"au lieu de":"instead of"} {valueWords({valueKind:x.valueKind,valueNumeric:x.replacedValueNumeric,valueText:x.replacedValueText,unit:x.replacedUnit},lang)}</small>
      :x.waitingFor==="ACCEPTANCE"?<small>{lang==="fr"?"Automate : à accepter d’abord":"Analyser: accept it first"}</small>:null}</div>)}</>
     :r.mainResultStatus?<b className={s(r.mainResultInterpretation).startsWith("CRITICAL")?css.red:undefined}>{plainCode(s(r.mainResultAnalyteCode),lang)} {valueWords({valueKind:r.mainResultValueKind,valueNumeric:r.mainResultValueNumeric,valueText:r.mainResultValueText,unit:r.mainResultUnit},lang)}{r.mainResultStatus==="ENTERED"?<small>{lang==="fr"?"Pas encore validé":"Not validated yet"}</small>:labUnreleased(r)?<small>{NOT_RELEASED[lang]}</small>:null}</b>
     :<span>—</span>;})(),
    <span className={css.pill+" "+tone}>{r.correction?"Correction":t.resultSteps[tab]}</span>,
    <div className={css.bar}>{action(r)}</div>]}</DrawnRow>)}</div>
   :<Empty>{t.noRows}</Empty>}
  {failed&&list&&<StaleLine reload={reread}/>}
  <SidePanel open={!!preview} onClose={()=>setPreview(null)} title={lang==="fr"?"Aperçu des résultats":"Preview of the results"} closeLabel={t.close}>
   {preview&&<ResultPreview order={s(preview.orderId)} name={nameAlone(patient(preview.patientId))} number={recordNumber(s(preview.patientId))}/>}</SidePanel>
 </div>;
}
/**
 * The drawn "Preview" of an order whose report is not released: its values as the laboratory holds them now, each with its state. It is not a report,
 * says so, and cannot be printed. A released order opens its report instead.
 */
function ResultPreview({order,name,number}:{order:string;name:string;number:string}){
 const {lang,get,t:lt}=useLab();const testNames=useTestNames();
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [list,setList]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;setList(null);setFailed(false);
  void get<{results:Row[]}>("orders/"+order+"/results",true).then(r=>{if(!live)return;if(r&&Array.isArray(r.results))setList(r.results);else setFailed(true);});
  return()=>{live=false;};},[get,order]);
 // A corrected value replaces the one it corrects, so the replaced one is not shown as a second result.
 const replaced=new Set((list??[]).map(r=>s(r.amendsResultId)).filter(Boolean));
 const shown=(list??[]).filter(r=>!replaced.has(s(r.resultId))&&(r.status==="ENTERED"||r.status==="VERIFIED"));
 return <>
  <div className={css.m}><b>{name}</b><small>{number}</small></div>
  <p className={css.w+" "+flow.wy} role="note"><span>{say("The values as they stand now. This is a preview, not a report.","Les valeurs dans leur état actuel. Ceci est un aperçu, pas un compte rendu.")}</span></p>
  {!list?<Empty kind={failed?"failed":"loading"}>{failed?lt.listFailedTitle:lt.loading}</Empty>:!shown.length?<Empty>{say("No result yet.","Aucun résultat.")}</Empty>
   :shown.map(r=><div key={s(r.resultId)} className={css.m}><b className={s(r.interpretation).startsWith("CRITICAL")?css.red:undefined}>{resultLine(r,testNames,lang)}</b>
     <small>{r.status==="VERIFIED"?say("Validated","Validé"):say("Entered, waits for validation","Saisi, en attente de validation")}{r.referenceLower!=null||r.referenceUpper!=null?" · "+say("Range","Intervalle")+" "+s(r.referenceLower??"…")+"–"+s(r.referenceUpper??"…"):""}</small></div>)}
 </>;
}

// ---------------- patients: the patients of the latest laboratory orders ----------------
/** The drawn state pill colours (6-laboratory.html Patients): to collect amber, collected blue, received and done green, entered amber. */
function statusTone(code:unknown):string{const c=s(code);
 if(/RELEASED|VERIFIED|RECEIVED/.test(c))return css.ok??"";
 if(/COLLECTED|TRANSIT/.test(c))return css.info??"";
 if(/PROCESSED|ENTERED|COLLECT|PENDING/.test(c))return css.warn??"";
 return "";}
function Patients({t}:{t:LabPageText}){
 const {lang,t:lt}=useLab();
 const orders=useLabList("orders","orders");
 const [query,setQuery]=useState("");
 const testNames=useTestNames();
 const latest=new Map<string,{order:Row;count:number}>();
 for(const r of [...(orders.rows??[])].sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)))){
  const id=s(r.patientId).toLowerCase();if(!id)continue;
  const seen=latest.get(id);if(seen)seen.count++;else latest.set(id,{order:r,count:1});
 }
 const people=[...latest.entries()];
 const {openPatient}=useSteps();
 const patient=usePatientNames(people.map(([id])=>id));
 const needle=query.trim().toLowerCase();
 const shown=people.filter(([id])=>!needle||(patient(id)+" "+recordNumber(id)).toLowerCase().includes(needle));
 return <div className={css.page}>
  <div className={css.bar}><input className={css.input+" "+css.inputWide} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.findPatient} aria-label={t.findPatient}/>
   <span className={css.spacer}/><LabPrintTable title={t.title.patients} filters={query.trim()?[query.trim()]:[]} warning={!!orders.hidden&&(lang==="fr"?"Seules les demandes les plus récentes sont lues : cette liste n’est pas complète.":"Only the latest requests are read: this list is not complete.")} head={["Patient",lang==="fr"?"Dernières analyses demandées":"Latest tests requested",t.lastRequest,t.ordersCount,lang==="fr"?"État":"State"]}
    rows={shown.map(([id,{order,count}])=>[{text:nameAlone(patient(id)),note:recordNumber(id)},testNames(order.testCodes),when(order.requestedAt),count,labStatus(lt,lang,order.status)])}/></div>
  {!orders.rows?<ReadLine failed={orders.failed} reload={()=>void orders.load()}/>
   :shown.length?<div>{shown.map(([id,{order,count}])=><DrawnRow key={id} c="280px 1fr 120px 200px">{[
    <Who key="w" patientId={id} name={nameAlone(patient(id))} sub={recordNumber(id)}/>,
    <><b>{testNames(order.testCodes)}</b><small>{t.lastRequest}: {when(order.requestedAt)} · {t.ordersCount}: {count}</small></>,
    <span className={css.pill+" "+statusTone(order.status)}>{labStatus(lt,lang,order.status)}</span>,
    <button key="h" type="button" className={css.chip} onClick={()=>openPatient(id)}>{t.openHistory}</button>]}</DrawnRow>)}</div>
   :<Empty>{needle?lt.noMatch:t.noPatients}</Empty>}
  {!!orders.hidden&&<OlderHidden count={orders.hidden}/>}
  {orders.failed&&orders.rows&&<StaleLine reload={()=>void orders.load()}/>}
 </div>;
}
