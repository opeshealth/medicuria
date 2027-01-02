"use client";
/**
 * Sterilisation (CSSD) pages of the drawing 13-theatre.html: Instrument sets, Steriliser cycles, Sterilisers, one set and one cycle, with their
 * forms (New set, Start a cycle, Daily test, Take out of service, Biological test, Recall this load). Every page keeps its drawn place (columns,
 * chips, cards) and now reads and records through the M14 sterilisation service (contracts/openapi/medicuria-m14-cssd-v1.json). Nothing is made
 * up: an empty list says so. M14 is a gated module: while it is not switched on the pages say so and nothing can be recorded.
 */
import {Activity,Box,CheckCheck,Download,Flame,Link2,Plus,PlayCircle,Printer,TriangleAlert,Wrench,Droplets,Package,Send,Undo2,FolderOpen,ClipboardCheck,ShieldCheck,XCircle} from "lucide-react";
import Link from "next/link";
import {useMemo,useState,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {LOST_CODE} from "../../lib/answer-lost";
import {showTime} from "../../lib/facility-profile";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {Card,Empty,Head,Pill,Table,cx,type Chip,type PillTone} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Grid2,Kv,ListShell,Stack,pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {w13} from "../drawn-work/words13";
import {paperTable,printNurse,printNurseList} from "../nursing/NursePrintSheet";
import type {Cell} from "../print/print-doc";
import {TheatreShell} from "./TheatreShell";
import {THEATRE_ROUTES,cyclePath,setPath} from "./theatre-routes";
import {csv,dash,screenForState,useTheatreCases,type Phase} from "./theatre-data";
import {cssdError,newCommand,post,stoppedByTest,useCssd,useCssdPaged,useM14Setting,type BioTests,type CssdCycle,type CssdHistory,type CssdSet,type CycleDetails,type EquipmentRecords,type Machines,type Programme,type SetDetails} from "./cssd-data";

/** What the history of a set, a cycle or a steriliser says was done, in words (the codes of the service, V538 and V1290, and of its audit). */
const ACTION_WORDS:Record<string,[string,string]>={CREATED:["Set added","Boîte ajoutée"],CLEANED:["Cleaned","Nettoyée"],PACKED:["Packed","Emballée"],LOADED:["Loaded into the steriliser","Chargée dans le stérilisateur"],
 STERILE:["Released as sterile","Libérée stérile"],ISSUED:["Issued to theatre","Remise au bloc"],RETURNED:["Returned from theatre","Revenue du bloc"],RESERVED:["Reserved for an operation","Réservée pour une opération"],
 UNRESERVED:["Reservation ended","Réservation levée"],FAILED:["Load failed","Charge refusée"],QUARANTINED:["Quarantined","Mise en quarantaine"],
 CSSD_CYCLE_STARTED:["Cycle started","Cycle démarré"],CSSD_CYCLE_VALUES_RECORDED:["Values recorded","Valeurs notées"],CSSD_CYCLE_RELEASED:["Load released","Charge libérée"],CSSD_CYCLE_FAILED:["Load failed","Charge refusée"],
 CSSD_CYCLE_DECIDED_WITHOUT_SECOND_PERSON:["Decided by the person who ran the cycle","Décidé par la personne qui a lancé le cycle"],CSSD_SET_ISSUED_IN_EMERGENCY:["Issued in an emergency","Remise en urgence"],CSSD_CYCLE_RECALLED:["Load recalled","Charge rappelée"],CSSD_RECALL_CASE_AFFECTED:["Recall: an operation used a set of this load","Rappel : une opération a utilisé une boîte de cette charge"],
 RUNNING:["Running","En cours"],CHECK:["Waiting to be checked","À contrôler"],RELEASED:["Released","Libérée"],RECALLED:["Recalled","Rappelée"],
 ADDED:["Steriliser added","Stérilisateur ajouté"],DAILY_TEST:["Daily test","Test quotidien"],BIOLOGICAL_TEST:["Biological test","Test biologique"],OUT_OF_SERVICE:["Taken out of service","Mis hors service"],IN_SERVICE:["Back in service","Remis en service"]};
export const cssdActionWord=(l:L,code:string|undefined)=>{const x=code?ACTION_WORDS[code]:undefined;return x?pick(l,x[0],x[1]):code?stateLabel(code,l):"";};

export type CssdView="sets"|"cycles"|"sterilisers";

type FormKey="newSet"|"startCycle"|"dailyTest"|"outOfService"|"bioTest"|"recall"|"values"|"decide"|"pack"|"clean"|"issue"|"issueEmergency"|"return"|"addMachine"|"equipment";

/** The drawn chip words and the service state each one shows. */
const SET_CHIPS:[string,string][]=[["Issued to theatre","ISSUED"],["Sterile: ready","STERILE"],["Used: to clean","DIRTY"],["Packed: to sterilise","PACKED"],["Cleaned: to pack","CLEAN"],["In steriliser","LOADED"]];
const CYCLE_CHIPS:[string,string[]][]=[["Running",["RUNNING","CHECK"]],["Released",["RELEASED"]]];

function useQuery(){
 const [query,setQuery]=useState("");const [sort,setSort]=useState<"listed"|"name">("listed");const [chip,setChip]=useState("all");
 return {query,setQuery,sort,setSort,chip,setChip};
}
const setTone=(s:string):PillTone=>s==="STERILE"?"done":s==="ISSUED"?"info":s==="QUARANTINE"?"critical":s==="DIRTY"?"waiting":"idle";
const cycleTone=(s:string):PillTone=>s==="RELEASED"?"done":s==="FAILED"||s==="RECALLED"?"critical":s==="CHECK"?"waiting":"info";

export function TheatreCssdScreen({view,id,machinesLink}:{view:CssdView|"set"|"cycle";id?:string;/** The Sterilisers page is not in this person's menu: the cycles page leads to it. */machinesLink?:boolean}){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const [form,setForm]=useState<{key:FormKey;command:string;target?:string}|null>(null);
 const q=useQuery();
 /** One-click steps of the set page: one command per intent (set, version, target), kept until saved or refused, so a retry after a lost reply replays it. */
 const [intent,setIntent]=useState<{key:string;command:string}|null>(null);
 const [stepErr,setStepErr]=useState("");const [stepBusy,setStepBusy]=useState(false);
 // Read again every half minute, not while a form or a step is open: the version the person looked at is the one the step is checked against.
 const live=!form&&!stepBusy;
 const sets=useCssdPaged<{items:CssdSet[];today:string}>(view==="sets"||view==="cycles"?"cssd/sets":null,live);
 const cycles=useCssd<{items:CssdCycle[];programmes:Programme[]}>(view==="cycles"||view==="sterilisers"?"cssd/cycles?limit=100":null,live);
 const machines=useCssd<Machines>(view==="sterilisers"||view==="cycles"?"cssd/sterilisers":null,live);
 const bio=useCssd<BioTests>(view==="sterilisers"?"cssd/biological-tests":null,live);
 // Only who keeps the theatre settings adds a steriliser or links it to its equipment record; the others are not asked for a list they may not read.
 const mayAdd=useMayRead("theatreSettingsPropose");
 const equipment=useCssd<EquipmentRecords>(view==="sterilisers"&&mayAdd?"cssd/equipment-records":null);
 const setDetail=useCssd<SetDetails>(view==="set"&&id?"cssd/sets/"+encodeURIComponent(id):null,live);
 const cycleDetail=useCssd<CycleDetails>(view==="cycle"&&id?"cssd/cycles/"+encodeURIComponent(id):null,live);
 const refs=[...(setDetail.data?.usedFor??[]),...(cycleDetail.data?.patients??[]),...(view==="sterilisers"?(machines.data?.toCheckAgain??[]).flatMap(s=>s.operations):[])].map(u=>u.patientRef);
 const identities=usePatientIdentities(refs);
 const who=(ref:string)=>patientLabel(identities[ref],l);
 const openCases=useTheatreCases();
 const caseWord=(kind:"PROCEDURE"|"ROOM",code:unknown)=>{const r=openCases.config.find(x=>x.kind===kind&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):stateLabel(code,l);};
 /** The operation a set was used for, opened on the page that works it now. */
 const openCase=(u:{caseId:string;state?:unknown})=><Link key="o" className="button-secondary b" href={screenPath(screenForState(String(u.state??"")))+"?case="+encodeURIComponent(u.caseId)}><FolderOpen aria-hidden="true"/><span>{w("Open")}</span></Link>;
 // Hospital setting cssd_set_max_pieces; 500 is the hard ceiling of the database.
 const maxPieces=useM14Setting<number>("cssd_set_max_pieces")??500;
 // Hospital setting cssd_release_needs_second_person; null while it is not read: the page then says both.
 const releaseTwo=useM14Setting<number>("cssd_release_needs_second_person");
 const cyclesSub=releaseTwo===null?pick(l,"Load, run, record the values and indicators, then release: a second person does it, unless your hospital lets one person do both.","Charger, contrôler, puis libérer : une seconde personne le fait, sauf si votre hôpital laisse une seule personne faire les deux.")
  :releaseTwo===0?pick(l,"Load, run, record the values and indicators, then release. The same person may release.","Charger, contrôler, puis libérer. La même personne peut libérer."):w("Load, run, record the values and indicators, then a second person releases.");
 // Null while it is not read: a set to check again is then treated as stopped, as the service ships.
 const testStops=useM14Setting<number>("cssd_failed_biological_test_stops_steriliser")!==0;
 const staffNames=useStaffNames();
 const staffName=(id:string|null)=>id?colleague(staffNames,id)?.displayName??"—":"—";

 const stateWord=(s:string)=>{const c=SET_CHIPS.find(x=>x[1]===s);return c?w(c[0]):s==="QUARANTINE"?pick(l,"Quarantined","En quarantaine"):cssdActionWord(l,s);};
 const cycleWord=(s:string)=>s==="RUNNING"?w("Running"):s==="RELEASED"?w("Released"):s==="FAILED"?w("Failed"):s==="RECALLED"?w("Recalled"):s==="CHECK"?pick(l,"Waiting for release","En attente de libération"):stateLabel(s,l);
 const resultWord=(r:string|null|undefined)=>r==="PASS"?w("Pass"):r==="FAIL"?w("Fail"):"—";
 const programmes=cycles.data?.programmes??[];
 const progWord=(code:string)=>{const p=programmes.find(x=>x.code===code);return p?(l==="fr"?p.fr:p.en):stateLabel(code,l);};
 const reloadAll=()=>{void sets.reload();void cycles.reload();void machines.reload();void bio.reload();void setDetail.reload();void cycleDetail.reload();};
 const openForm=(key:FormKey,target?:string)=>setForm({key,command:newCommand(),target});
 const submit=(path:string,body:(v:Record<string,string>)=>Record<string,unknown>|string)=>async(v:Record<string,string>)=>{
  const b=body(v);if(typeof b==="string")return b;
  const err=await post(path,{...b,commandId:form!.command});
  if(err)return cssdError(l,err);
  setForm(null);reloadAll();return null;
 };

 const labels={search:w("Search this list"),sort:w("Sort"),asListed:w("As listed"),byName:w("By name")};
 const open=(k:FormKey,label:string,Icon:typeof Plus,primary?:boolean,target?:string,off?:string)=><button type="button" className={cx(primary?"button-primary":"button-secondary","b")} aria-haspopup="dialog" disabled={!!off} title={off} onClick={()=>openForm(k,target)}><Icon aria-hidden="true"/><span>{label}</span></button>;
 const formSpec=(k:FormKey):{title:string;ok:string;fields:FieldSpec[];onSubmit:(v:Record<string,string>)=>Promise<string|null>}=>{
  const machineOptions:[string,string][]=(machines.data?.items??[]).map(m=>[m.sterilizerId,m.name]);
  const t=form?.target??"";
  switch(k){
   case "newSet":return {title:w("New set"),ok:w("Save"),fields:[{name:"name",label:w("Name"),required:true},{name:"pieces",label:w("Number of pieces"),type:"number",required:true,min:1}],
    onSubmit:submit("cssd/sets",v=>{const n=Number(v.pieces);return Number.isInteger(n)&&n>=1&&n<=maxPieces?{name:v.name,pieces:n}:pick(l,"Number of pieces: 1 to "+maxPieces+".","Nombre de pièces : 1 à "+maxPieces+".");})};
   case "startCycle":{
    const packed=(sets.data?.items??[]).filter(s=>s.state==="PACKED");
    return {title:w("Start a cycle"),ok:w("Start"),fields:[{name:"steriliser",label:w("Steriliser"),type:"select",required:true,options:machineOptions.filter(([mid])=>machines.data?.items.some(m=>m.sterilizerId===mid&&m.state==="IN_SERVICE"&&!stoppedByTest(machines.data,m)))},
     {name:"programme",label:w("Programme"),type:"select",required:true,options:programmes.map(p=>[p.code,l==="fr"?p.fr:p.en])},
     ...packed.map(s=>({name:"set:"+s.setId,label:s.code+" · "+s.name,type:"checkbox" as const}))],
     onSubmit:submit("cssd/cycles",v=>{const ids=Object.keys(v).filter(x=>x.startsWith("set:")&&v[x]).map(x=>x.slice(4));
      return ids.length?{sterilizerId:v.steriliser,programmeCode:v.programme,setIds:ids}:w("Choose at least one packed set.");})};
   }
   case "dailyTest":return {title:w("Daily test")+" · "+(machineOptions.find(([mid])=>mid===t)?.[1]??""),ok:w("Save"),fields:[{name:"result",label:w("Result"),type:"select",required:true,options:[["PASS",w("Pass")],["FAIL",w("Fail")]]}],
    onSubmit:async v=>submit("cssd/sterilisers/"+t+"/daily-test",x=>({result:x.result}))(v)};
   case "outOfService":{
    const machine=machines.data?.items.find(m=>m.sterilizerId===t);
    return {title:machine?.state==="OUT_OF_SERVICE"?w("Return to service"):w("Take out of service"),ok:w("Save"),fields:[{name:"found",label:w("What was found or repaired"),type:"textarea",required:true}],
     onSubmit:async v=>{return submit("cssd/sterilisers/"+t+"/service",x=>({inService:machine?.state==="OUT_OF_SERVICE",note:x.found}))(v);}};
   }
   case "bioTest":return {title:w("Biological test"),ok:w("Save"),fields:[{name:"steriliser",label:w("Steriliser"),type:"select",required:true,options:machineOptions},{name:"result",label:w("Result"),type:"select",required:true,options:[["PASS",w("Pass")],["FAIL",w("Fail")]]}],
    onSubmit:submit("cssd/biological-tests",v=>({sterilizerId:v.steriliser,result:v.result}))};
   case "addMachine":return {title:pick(l,"Add a steriliser","Ajouter un stérilisateur"),ok:w("Save"),fields:[{name:"name",label:w("Name"),required:true},{name:"due",label:w("Maintenance due"),type:"date",required:true}],
    onSubmit:submit("cssd/sterilisers",v=>({name:v.name,maintenanceDue:v.due}))};
   case "equipment":{
    const machine=machines.data?.items.find(m=>m.sterilizerId===t),taken=(machines.data?.items??[]).filter(m=>m.sterilizerId!==t).map(m=>m.assetRef);
    return {title:pick(l,"Equipment record","Fiche d'équipement")+" · "+(machine?.name??""),ok:w("Save"),fields:[{name:"asset",label:pick(l,"Equipment record","Fiche d'équipement"),type:"select",required:true,
      options:[["NONE",pick(l,"No equipment record","Aucune fiche d'équipement")],...(equipment.data?.items??[]).filter(x=>!taken.includes(x.assetRef)).map((x):[string,string]=>[x.assetRef,x.title??pick(l,"Equipment without a name","Équipement sans nom")])]}],
     onSubmit:submit("cssd/sterilisers/"+t+"/asset",v=>({assetRef:v.asset==="NONE"?null:v.asset}))};
   }
   case "recall":return {title:w("Recall this load"),ok:w("Recall"),fields:[{name:"reason",label:w("Reason"),type:"textarea",required:true}],
    onSubmit:submit("cssd/cycles/"+t+"/recall",v=>v.reason.length>=8?{reason:v.reason}:pick(l,"Give the reason in at least 8 characters.","Indiquez le motif en 8 caractères au moins."))};
   case "values":return {title:w("End of cycle"),ok:w("Save"),fields:[{name:"t",label:w("Temperature reached (°C)"),type:"number",required:true},{name:"p",label:pick(l,"Pressure (bar)","Pression (bar)"),type:"number",required:true},
     {name:"h",label:w("Holding time (min)"),type:"number",required:true},{name:"ind",label:w("Chemical indicator"),type:"select",required:true,options:[["PASS",w("Pass")],["FAIL",w("Fail")]]}],
    onSubmit:submit("cssd/cycles/"+t+"/values",v=>{const n=[v.t,v.p,v.h].map(Number);return n.every(Number.isFinite)?{temperatureC:n[0],pressureBar:n[1],holdingMinutes:n[2],indicator:v.ind}:pick(l,"Enter the values as numbers.","Saisissez les valeurs en chiffres.");})};
   case "decide":return {title:w("Release or fail"),ok:w("Save"),fields:[{name:"decision",label:pick(l,"Decision","Décision"),type:"select",required:true,options:[["RELEASE",w("Release")],["FAIL",w("Fail the load")]]},{name:"note",label:w("Note"),type:"textarea"}],
    onSubmit:submit("cssd/cycles/"+t+"/release",v=>v.decision==="FAIL"&&v.note.length<3?pick(l,"Say why the cycle failed.","Indiquez pourquoi le cycle a échoué."):{decision:v.decision,...(v.note?{note:v.note}:{})})};
   case "pack":return {title:pick(l,"Record packing and count","Enregistrer l'emballage et le comptage"),ok:w("Save"),fields:[{name:"pieces",label:w("Pieces counted while packing"),type:"number",required:true,min:0},
     {name:"ind",label:w("Indicator placed inside"),type:"checkbox"}],
    // The count must match the set list and the indicator must be inside (V1075: the service and the database check both).
    onSubmit:submit("cssd/sets/"+t+"/advance",v=>v.ind!=="1"?w("Place the indicator.")
     :Number(v.pieces)!==setDetail.data?.set.pieces?w("The count does not match the set list: ")+v.pieces+" / "+(setDetail.data?.set.pieces??"—")
     :{to:"PACKED",countOk:true,piecesCounted:Number(v.pieces),indicatorPlaced:true,expectedVersion:setDetail.data?.set.version??0})};
   // "For case" (V1077): the set goes to one open case; the reserved case is chosen first.
   // V1991: a set to check again leaves only in a true emergency, with a written reason of the theatre lead.
   case "issue":case "issueEmergency":return {title:k==="issue"?w("Issue to theatre"):pick(l,"Issue in an emergency","Remettre en urgence"),ok:w("Save"),fields:[{name:"c",label:w("For case"),type:"select",required:true,
     options:openCases.cases.filter(c=>["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE"].includes(c.state)).map(c=>[c.caseId,(c.scheduledStart?showTime(c.scheduledStart)+" · ":"")+who(c.patientRef)+" · "+caseWord("PROCEDURE",c.procedureCode)] as [string,string]),
     value:setDetail.data?.set.reservedCaseId??""},...(k==="issueEmergency"?[{name:"why",label:pick(l,"Why this set cannot wait (the biological test of its steriliser failed)","Pourquoi cette boîte ne peut pas attendre (le test biologique de son stérilisateur a échoué)"),type:"textarea",required:true} as FieldSpec]:[])],
    onSubmit:submit("cssd/sets/"+t+"/advance",v=>k==="issueEmergency"&&(v.why??"").trim().length<8?cssdError(l,"invalid_emergency_reason"):({to:"ISSUED",caseId:v.c,...(k==="issueEmergency"?{emergencyReason:v.why.trim()}:{}),expectedVersion:setDetail.data?.set.version??0}))};
   // "Condition" on return; a missing or damaged piece needs "Say which piece." (V1077).
   case "return":return {title:pick(l,"Receive back from theatre","Réceptionner au retour du bloc"),ok:w("Save"),fields:[
     {name:"cond",label:w("Condition"),type:"select",required:true,options:[["COMPLETE",pick(l,"Complete","Complète")],["PIECE_MISSING",pick(l,"Piece missing","Pièce manquante")],["PIECE_DAMAGED",pick(l,"Piece damaged","Pièce endommagée")]]},
     {name:"note",label:w("Note"),type:"textarea"}],
    onSubmit:submit("cssd/sets/"+t+"/advance",v=>v.cond!=="COMPLETE"&&v.note.length<3?w("Say which piece."):{to:"DIRTY",condition:v.cond,...(v.note?{note:v.note}:{}),expectedVersion:setDetail.data?.set.version??0})};
   case "clean":return {title:pick(l,"Record cleaning","Enregistrer le nettoyage"),ok:w("Save"),fields:[
     {name:"method",label:w("Method"),type:"select",required:true,options:[["MANUAL",pick(l,"Manual wash","Lavage manuel")],["WASHER_DISINFECTOR",pick(l,"Washer-disinfector","Laveur-désinfecteur")],["ULTRASONIC",pick(l,"Ultrasonic","Ultrasons")]]},
     {name:"dry",label:w("Visibly clean and dry"),type:"checkbox"}],
    onSubmit:submit("cssd/sets/"+t+"/advance",v=>v.dry!=="1"?w("Confirm it is clean and dry."):{to:"CLEAN",method:v.method,cleanDry:true,expectedVersion:setDetail.data?.set.version??0})};
  }
 };
 const dialog=form&&(()=>{const s=formSpec(form.key);return <FormDialog title={s.title} ok={s.ok} fields={s.fields} lang={l} close={w("Close")} onSubmit={s.onSubmit} onClose={()=>setForm(null)}/>;})();
 const frame=(children:ReactNode)=><div lang={l} data-theatre-cssd={view}><TheatreShell>{children}{dialog}</TheatreShell></div>;
 const gate=(phase:Phase,retry:()=>void):ReactNode=>phase==="dark"?<StateMessage kind="unavailable" message={pick(l,"Theatre is not switched on at this hospital. Ask your administrator.","Le bloc opératoire n'est pas activé dans cet hôpital. Adressez-vous à votre administrateur.")} lang={l}/>
  :phase==="denied"?<StateMessage kind="denied" message={pick(l,"You do not have access to sterilisation records.","Vous n'avez pas accès aux dossiers de stérilisation.")} lang={l}/>
  :phase==="unauth"?<StateMessage kind="login" message={pick(l,"Sign in to continue.","Connectez-vous pour continuer.")} lang={l} action={<a href="/login">{pick(l,"Sign in","Se connecter")}</a>}/>
  :phase==="unavailable"?<StateMessage kind="unavailable" message={pick(l,"The records could not be loaded. Nothing was changed.","Les dossiers n'ont pas pu être chargés. Rien n'a été modifié.")} lang={l} onRetry={retry} retryLabel={pick(l,"Try again","Réessayer")}/>:null;
 const loading=<Empty icon={false}>{pick(l,"Loading…","Chargement…")}</Empty>;
 const nothing=<Empty>{w("Nothing here.")}</Empty>;
 const unread=<Empty>{pick(l,"This list could not be read. This does not mean it is empty.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.")}</Empty>;
 const failed=(p:Phase)=>p!=="loading"&&p!=="ready";
 const toolBtn=(label:string,Icon:typeof Plus,on:()=>void,off:boolean)=><button type="button" className="button-secondary b" style={{minBlockSize:"var(--control-height)"}} disabled={off} onClick={on}><Icon aria-hidden="true"/><span>{label}</span></button>;
 const historyCells=(x:CssdHistory)=>[showTime(x.at),[cssdActionWord(l,x.action??x.kind),x.toState?stateWord(x.toState):x.result?resultWord(x.result):"",x.sterilizerName??""].filter(Boolean).join(" · "),dash(x.note)];
 const historyRows=(h:CssdHistory[])=>h.length===0?nothing:<Table caption={w("History")} cols={[w("Time"),pick(l,"Action","Action"),w("Note")]} rows={h.map((x,i)=>({key:String(i),cells:historyCells(x)}))}/>;
 const filtered=<T,>(items:T[],text:(x:T)=>string,name:(x:T)=>string)=>{
  const s=q.query.trim().toLowerCase();const r=s?items.filter(x=>text(x).toLowerCase().includes(s)):items;
  return q.sort==="name"?[...r].sort((a,b)=>name(a).localeCompare(name(b))):r;
 };

 if(view==="sets"){
  const all=sets.data?.items??[];
  const counted:Chip[]=[{key:"all",label:w("All"),count:all.length},...SET_CHIPS.map(([word,st])=>({key:st,label:w(word),count:all.filter(s=>s.state===st).length}))];
  const shown=filtered(all.filter(s=>q.chip==="all"||s.state===q.chip),s=>s.code+" "+s.name,s=>s.name);
  const head=[w("Set"),w("Pieces"),w("Cycle"),w("Sterile until"),w("State")];
  const off=sets.phase!=="ready";
  return frame(<>
   <Head variant="stock" icon={Box} title={w("Instrument sets")} sub={w("Each set from use back to sterile, traced to the patient.")} actions={open("newSet",w("New set"),Plus,true,undefined,off?pick(l,"Not available yet.","Pas encore disponible."):undefined)}/>
   {gate(sets.phase,()=>void sets.reload())??<ListShell {...q} onChip={q.setChip} onQuery={q.setQuery} onSort={q.setSort} chips={counted} chipsLabel={w("Instrument sets")} disabled={off} shown={shown.length} total={all.length} labels={labels}
    tools={<>{toolBtn(w("Export"),Download,()=>csv("instrument-sets.csv",head,shown.map(s=>[s.code+" "+s.name,String(s.pieces),dash(s.lastCycleId),dash(s.sterileUntil),stateWord(s.state)])),off||!shown.length)}{toolBtn(w("Print list"),Printer,()=>printNurseList(w("Instrument sets"),head,shown.map(s=>[s.code+" · "+s.name,s.pieces,s.lastCycleId?w("Yes"):null,s.sterileUntil,stateWord(s.state)]),l),off)}</>}>
    {sets.phase==="loading"?loading:shown.length===0?nothing:<Table caption={w("Instrument sets")} cols={[...head,""]} numeric={[1]} rows={shown.map(s=>({key:s.setId,urgent:s.state==="QUARANTINE"||!!s.checkAgain,cells:[
     <b key="n">{s.code} · {s.name}</b>,s.pieces,s.lastCycleId?<Link key="c" href={cyclePath(s.lastCycleId)}>{w("Open the cycle")}</Link>:"—",dash(s.sterileUntil),<div key="s" className="cx-row"><Pill tone={setTone(s.state)}>{stateWord(s.state)}</Pill>{s.checkAgain&&<Pill tone="critical">{pick(l,"To check again","À revérifier")}</Pill>}</div>,
     <Link key="o" className="button-secondary b" href={setPath(s.setId)}><ClipboardCheck aria-hidden="true"/><span>{w("Open")}</span></Link>]}))}/>}
   </ListShell>}</>);
 }
 if(view==="cycles"){
  const all=cycles.data?.items??[];
  const counted:Chip[]=[{key:"all",label:w("All"),count:all.length},...CYCLE_CHIPS.map(([word,st])=>({key:word,label:w(word),count:all.filter(c=>st.includes(c.state)).length}))];
  const chipStates=CYCLE_CHIPS.find(c=>c[0]===q.chip)?.[1];
  const shown=filtered(all.filter(c=>!chipStates||chipStates.includes(c.state)),c=>c.code+" "+c.sterilizerName+" "+progWord(c.programme),c=>c.code);
  const head=[w("Cycle"),w("Steriliser"),w("Sets"),w("State")];
  const off=cycles.phase!=="ready";
  // Why no cycle can start yet, said on the page instead of an empty list in the form.
  const inService=(machines.data?.items??[]).filter(m=>m.state==="IN_SERVICE"),part=pick(l,"could not be read. Reload the page.","n’ont pas pu être lus. Rechargez la page.");
  const stop=off||machines.phase==="loading"||sets.phase==="loading"?"":failed(machines.phase)?pick(l,"The sterilisers ","Les stérilisateurs ")+part:failed(sets.phase)?pick(l,"The instrument sets could not be read. Reload the page.","Les boîtes d’instruments n’ont pas pu être lues. Rechargez la page.")
   :!inService.length?pick(l,"No steriliser is in service. A theatre nurse adds it, or returns it to service, on the page Sterilisers.","Aucun stérilisateur n’est en service. Un infirmier du bloc l’ajoute, ou le remet en service, à la page Stérilisateurs.")
   :inService.every(m=>stoppedByTest(machines.data,m))?pick(l,"The last biological test failed on every steriliser in service. Record a passing test on the page Sterilisers first.","Le dernier test biologique a échoué sur tous les stérilisateurs en service. Notez d’abord un test réussi à la page Stérilisateurs.")
   :!programmes.length?pick(l,"No steriliser programme is set. The administrator adds the programmes in the hospital settings.","Aucun programme de stérilisation n’est défini. L’administrateur ajoute les programmes dans les réglages de l’hôpital.")
   :!(sets.data?.items??[]).some(s=>s.state==="PACKED")?pick(l,"No set is packed yet. Clean and pack a set on the page Instrument sets, then start the cycle.","Aucune boîte n’est encore emballée. Nettoyez et emballez une boîte à la page Boîtes d’instruments, puis démarrez le cycle.")
   :machines.data?.dailyTestRequired&&!inService.some(m=>m.dailyTestOn===machines.data?.today&&m.dailyTestResult==="PASS")?pick(l,"Today’s test is not passed on any steriliser. Record it on the page Sterilisers first.","Le test du jour n’est réussi sur aucun stérilisateur. Notez-le d’abord à la page Stérilisateurs."):"";
  return frame(<>
   <Head variant="stock" icon={Flame} title={w("Steriliser cycles")} sub={cyclesSub} actions={<>{open("startCycle",w("Start a cycle"),PlayCircle,true,undefined,off?pick(l,"Not available yet.","Pas encore disponible."):stop||undefined)}
    {/* The daily test is done there, and no cycle starts without it. */}
    {machinesLink&&<Link className="button-secondary b" href={THEATRE_ROUTES.sterilisers}><Wrench aria-hidden="true"/><span>{w("Sterilisers")}</span></Link>}</>}/>
   {stop&&<p className="fnote" role="status" data-cycle-stop="">{stop}</p>}
   {gate(cycles.phase,()=>void cycles.reload())??<ListShell {...q} onChip={q.setChip} onQuery={q.setQuery} onSort={q.setSort} chips={counted} chipsLabel={w("Steriliser cycles")} disabled={off} shown={shown.length} total={all.length} labels={labels}
    tools={<>{toolBtn(w("Export"),Download,()=>csv("steriliser-cycles.csv",head,shown.map(c=>[c.code,c.sterilizerName,String(c.setIds.length),cycleWord(c.state)])),off||!shown.length)}{toolBtn(w("Print list"),Printer,()=>printNurseList(w("Steriliser cycles"),head,shown.map(c=>[c.code,c.sterilizerName+" · "+progWord(c.programme),c.setIds.length,cycleWord(c.state)]),l),off)}</>}>
    {cycles.phase==="loading"?loading:shown.length===0?nothing:<Table caption={w("Steriliser cycles")} cols={[...head,""]} numeric={[2]} rows={shown.map(c=>({key:c.cycleId,urgent:c.state==="RECALLED",cells:[
     <b key="c">{c.code}</b>,c.sterilizerName+" · "+progWord(c.programme),c.setIds.length,<Pill key="s" tone={cycleTone(c.state)}>{cycleWord(c.state)}</Pill>,
     <Link key="o" className="button-secondary b" href={cyclePath(c.cycleId)}><Flame aria-hidden="true"/><span>{w("Open")}</span></Link>]}))}/>}
   </ListShell>}</>);
 }
 if(view==="sterilisers"){
  const list=machines.data?.items??[];const today=machines.data?.today??"";const suspect=machines.data?.toCheckAgain??[];
  return frame(<>
   <Head variant="stock" icon={Wrench} title={w("Sterilisers")} sub={w("Daily test before use; maintenance on date.")}/>
   {gate(machines.phase,()=>void machines.reload())??<>
   <Card id="th-machines" title={w("Machines")} actions={mayAdd?open("addMachine",pick(l,"Add a steriliser","Ajouter un stérilisateur"),Plus):undefined}>
    {machines.phase==="loading"?loading:list.length===0?<Empty>{mayAdd?pick(l,"No steriliser yet. Press Add a steriliser.","Aucun stérilisateur. Appuyez sur Ajouter un stérilisateur."):pick(l,"No steriliser yet. A theatre nurse adds it on this page.","Aucun stérilisateur. Un infirmier du bloc l’ajoute sur cette page.")}</Empty>:<Table caption={w("Machines")} cols={[w("Machine"),w("Daily test"),w("Last cycle"),w("Maintenance due"),w("State"),""]} rows={list.map(m=>({key:m.sterilizerId,urgent:m.state!=="IN_SERVICE"||m.maintenanceDue<today||m.lastBiologicalTest==="FAIL",cells:[
     <b key="n">{m.name}</b>,m.dailyTestOn===today?(m.dailyTestResult==="PASS"?w("Passed today"):resultWord(m.dailyTestResult)):pick(l,"Not done today","Pas fait aujourd'hui"),
     (()=>{const last=(cycles.data?.items??[]).filter(c=>c.sterilizerId===m.sterilizerId).sort((a,b)=>b.startedAt.localeCompare(a.startedAt))[0];return last?last.code+" · "+showTime(last.startedAt):failed(cycles.phase)?pick(l,"Could not be read","N’a pas pu être lu"):w("No cycle.");})(),m.maintenanceDue,
     <div key="s" className="cx-row"><Pill tone={m.state==="IN_SERVICE"?"done":"critical"}>{m.state==="IN_SERVICE"?pick(l,"In service","En service"):pick(l,"Out of service","Hors service")}</Pill>{m.heldByMaintenance&&<Pill tone="critical">{pick(l,"Held by maintenance","Bloqué par la maintenance")}</Pill>}{m.lastBiologicalTest==="FAIL"&&<Pill tone="critical">{stoppedByTest(machines.data,m)?pick(l,"Stopped: biological test failed","Arrêté : test biologique échoué"):pick(l,"Biological test failed","Test biologique échoué")}</Pill>}</div>,
     <div key="a" className="cx-row">{/* Also out of service: a repaired machine is tested before it goes back into use. */}{open("dailyTest",w("Daily test"),Activity,false,m.sterilizerId)}{open("outOfService",m.state==="IN_SERVICE"?w("Take out of service"):w("Return to service"),Wrench,false,m.sterilizerId)}{equipment.phase==="ready"&&open("equipment",pick(l,"Equipment record","Fiche d'équipement"),Link2,false,m.sterilizerId)}</div>]}))}/>}
   </Card>
   <Card id="th-bio" title={w("Biological tests (weekly)")} actions={open("bioTest",w("Record a test"),CheckCheck,true,undefined,list.length?undefined:pick(l,"No steriliser yet.","Aucun stérilisateur."))}>
    {bio.phase==="loading"?loading:failed(bio.phase)?unread:(bio.data?.items.length??0)===0?nothing:<Table caption={w("Biological tests (weekly)")} cols={[w("Test"),w("Date"),w("Result"),w("By")]} rows={bio.data!.items.map(b=>({key:b.testId,urgent:b.result==="FAIL",cells:[b.sterilizerName,showTime(b.at),<Pill key="r" tone={b.result==="PASS"?"done":"critical"}>{resultWord(b.result)}</Pill>,staffName(b.by)]}))}/>}
   </Card>
   {/* V1991: the loads since the last passing test. A set leaves this list when its load is recalled, or when it came back unused and is cleaned again. */}
   {!!suspect.length&&<Card id="th-check" title={pick(l,"Sets to check again","Boîtes à revérifier")+" ("+suspect.length+")"}>
    <p className="fnote" role="status">{pick(l,"Sterilised since the last passing biological test, before a failed one. Do not use them. Open the cycle and recall the load; then clean and sterilise the sets again. Tell the surgeon of each operation named here.","Stérilisées depuis le dernier test biologique réussi, avant un test échoué. Ne les utilisez pas. Ouvrez le cycle et rappelez la charge ; puis nettoyez et stérilisez de nouveau les boîtes. Prévenez le chirurgien de chaque intervention citée ici.")}</p>
    <Table caption={pick(l,"Sets to check again","Boîtes à revérifier")} cols={[w("Set"),w("Cycle"),w("State"),pick(l,"Operations","Interventions"),""]} rows={suspect.map(s=>({key:s.cycleId+s.setId,urgent:s.operations.some(o=>o.used),cells:[
     <b key="n">{s.setCode} · {s.name}</b>,s.cycleCode+" · "+s.sterilizerName+" · "+showTime(s.startedAt),s.setState?<Pill key="s" tone={setTone(s.setState)}>{stateWord(s.setState)}</Pill>:pick(l,"Sterilised again since","Restérilisée depuis"),
     s.operations.length?<div key="o">{s.operations.map(o=><div key={o.caseId} className="cx-row"><Pill tone={o.used?"critical":"waiting"}>{o.used?pick(l,"Used","Utilisée"):pick(l,"Reserved","Réservée")}</Pill><span>{who(o.patientRef)} · {caseWord("PROCEDURE",o.procedureCode)}{o.roomCode?" · "+caseWord("ROOM",o.roomCode):""}{o.scheduledStart?" · "+showTime(o.scheduledStart):""}</span>{openCase(o)}</div>)}</div>:pick(l,"None","Aucune"),
     <Link key="c" className="button-secondary b" href={cyclePath(s.cycleId)}><Flame aria-hidden="true"/><span>{w("Open the cycle")}</span></Link>]}))}/></Card>}
   <Card id="th-sthist" title={w("History")}>{historyRows(machines.data?.history??[])}</Card></>}</>);
 }
 if(view==="set"){
  const d=setDetail.data;const s=d?.set;
  const adv=async(to:string)=>{
   if(!s||stepBusy)return;
   const key=s.setId+"|"+s.version+"|"+to;const command=intent?.key===key?intent.command:newCommand();
   setIntent({key,command});setStepBusy(true);setStepErr("");
   const err=await post("cssd/sets/"+s.setId+"/advance",{commandId:command,to,expectedVersion:s.version});
   setStepBusy(false);
   if(err){setStepErr(cssdError(l,err));/* A lost answer, or no network: the same step keeps its command. */if(!LOST_CODE.test(err)&&err!=="offline")setIntent(null);return;}
   setIntent(null);reloadAll();
  };
  const act=(label:string,Icon:typeof Plus,on:()=>void)=><button type="button" className="button-secondary b" disabled={stepBusy} onClick={on}><Icon aria-hidden="true"/><span>{label}</span></button>;
  const expired=!!s&&s.state==="STERILE"&&!!s.sterileUntil&&s.sterileUntil<(d?.today??"");
  /** The label on the wrapped set: which set, until when it is sterile, and the cycle it came from. */
  const unsafe=s?.state==="QUARANTINE"||expired||!!s?.checkAgain;
  const held=!!s?.checkAgain&&testStops;
  // A set that is not sterilised again yet still names its last cycle: that one says nothing about the pack now in hand.
  const packCycle=s&&["LOADED","STERILE","ISSUED","QUARANTINE"].includes(s.state)?d?.cycle:null;
  const printLabel=()=>s&&printNurse({kind:"label",title:s.name,number:s.code,label:{width:70,height:40},record:{kind:"NURSING_SHEET",ref:"set:"+s.setId},
   sections:[{type:"facts",columns:1,rows:[...(unsafe?[[pick(l,"Warning","Attention"),{text:pick(l,"DO NOT USE","NE PAS UTILISER"),tone:"critical"}] as [string,Cell]]:[]),[w("Sterile until"),s.sterileUntil&&s.state!=="QUARANTINE"?{text:s.sterileUntil,strong:true}:null],[w("Cycle"),packCycle?packCycle.code+" · "+packCycle.sterilizerName:null],[w("Pieces"),s.pieces],[w("State"),stateWord(s.state)]]}]},l);
  return frame(<>
   <Crumb label={w("Instrument sets")} here={s?s.code:(id??"—")} href={THEATRE_ROUTES.sets}/>
   <Head variant="stock" icon={Box} title={s?s.code+" · "+s.name:w("Instrument sets")} sub={s?stateWord(s.state)+(s.sterileUntil?" · "+w("Sterile until")+" "+s.sterileUntil:""):""}
    actions={<>{s?.state==="DIRTY"&&open("clean",pick(l,"Record cleaning","Enregistrer le nettoyage"),Droplets,true,s.setId)}{s?.state==="CLEAN"&&open("pack",pick(l,"Record packing and count","Enregistrer l'emballage et le comptage"),Package,true,s.setId)}
     {s?.state==="STERILE"&&!expired&&(!held?open("issue",w("Issue to theatre"),Send,true,s.setId):mayAdd&&open("issueEmergency",pick(l,"Issue in an emergency","Remettre en urgence"),TriangleAlert,false,s.setId))}{(s?.state==="ISSUED"||s?.state==="QUARANTINE"||expired)&&open("return",pick(l,"Receive back from theatre","Réceptionner au retour du bloc"),Undo2,true,s.setId)}
     <button type="button" className="button-secondary b" disabled={!s} onClick={printLabel}><Printer aria-hidden="true"/><span>{w("Print set label")}</span></button></>}/>
   <p className="fnote" role="alert" aria-live="polite">{stepErr}</p>
   {s?.checkAgain&&<p className="fnote" role="alert" data-check-again="">{pick(l,"To check again: the biological test of its steriliser failed after this load.","À revérifier : le test biologique de son stérilisateur a échoué après cette charge.")} {held&&s.state==="STERILE"?pick(l,"It is not reserved or issued. Open the cycle and recall the load, then clean and sterilise the set. In a true emergency the theatre lead may issue it with a written reason.","Elle n’est ni réservée ni remise. Ouvrez le cycle et rappelez la charge, puis nettoyez et stérilisez la boîte. En cas d’urgence réelle, le responsable du bloc peut la remettre avec un motif écrit."):pick(l,"Open the cycle and recall the load.","Ouvrez le cycle et rappelez la charge.")}</p>}
   {gate(setDetail.phase,()=>void setDetail.reload())??<Stack>
    <Card id="th-trace" title={w("Traceability")}>{setDetail.phase==="loading"?loading:d?.cycle?<p>{d.cycle.code} · {d.cycle.sterilizerName} · {progWord(d.cycle.programme)} · <Pill tone={cycleTone(d.cycle.state)}>{cycleWord(d.cycle.state)}</Pill></p>:nothing}
     <div className="cx-row">{d?.cycle?<Link className="button-secondary b" href={cyclePath(d.cycle.cycleId)}><Flame aria-hidden="true"/><span>{w("Open the cycle")}</span></Link>:<button type="button" className="button-secondary b" disabled><Flame aria-hidden="true"/><span>{w("Open the cycle")}</span></button>}</div></Card>
    <Card id="th-used" title={w("Used for")}>
     {setDetail.phase==="loading"?loading:(d?.usedFor.length??0)===0?nothing:<Table caption={w("Used for")} cols={[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State"),""]} rows={d!.usedFor.map(u=>({key:u.caseId,cells:[u.scheduledStart?showTime(u.scheduledStart):"—",<b key="p">{who(u.patientRef)}</b>,caseWord("PROCEDURE",u.procedureCode),caseWord("ROOM",u.roomCode),stateLabel(u.state,l),openCase(u)]}))}/>}</Card>
    <Card id="th-sethist" title={w("History")}>{setDetail.phase==="loading"?loading:historyRows(d?.history??[])}</Card>
   </Stack>}</>);
 }
 const d=cycleDetail.data;const c=d?.cycle;
 const patientHead=[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State")];
 /** The record of one cycle: who ran and released it, its values, the sets in the load and the patients who received one. */
 const printCycle=()=>c&&printNurse({title:w("Cycle record"),number:c.code,date:showTime(c.startedAt),record:{kind:"NURSING_SHEET",ref:"cycle:"+c.cycleId},
  warnings:c.state==="RECALLED"?[{text:cycleWord(c.state)+(c.recallReason?": "+c.recallReason:""),tone:"critical"}]:undefined,
  sections:[{type:"facts",rows:[[w("Steriliser"),c.sterilizerName],[w("Programme"),progWord(c.programme)],[w("State"),{text:cycleWord(c.state),strong:true}],[w("Started by"),staffName(c.startedBy)+" · "+showTime(c.startedAt)],
    ...(c.state==="RELEASED"||c.state==="RECALLED"?[[w("Released by"),staffName(c.decidedBy)+(c.decidedAt?" · "+showTime(c.decidedAt):"")] as [string,string]]:[]),...(c.decisionNote?[[w("Note"),c.decisionNote] as [string,string]]:[])]},
   paperTable([w("Temperature (°C)"),pick(l,"Pressure (bar)","Pression (bar)"),w("Holding time (min)"),w("Chemical indicator")],c.indicator?[[c.temperatureC,c.pressureBar,c.holdingMinutes,{text:resultWord(c.indicator),tone:c.indicator==="FAIL"?"critical":undefined}]]:[],w("Values and indicators")),
   paperTable([w("Set"),w("State now")],(d?.load??[]).map(x=>[x.code+" · "+x.name,stateWord(x.state)]),w("Load")),
   paperTable(patientHead,(d?.patients??[]).map(u=>[u.scheduledStart?showTime(u.scheduledStart):null,who(u.patientRef),caseWord("PROCEDURE",u.procedureCode),caseWord("ROOM",u.roomCode),stateLabel(u.state,l)]),w("Patients who received a set from this load")),
   paperTable([w("Time"),pick(l,"Action","Action"),w("Note")],(d?.history??[]).map(h=>historyCells(h)),w("History"))]},l);
 return frame(<>
  <Crumb label={w("Steriliser cycles")} here={c?c.code:(id??"—")} href={THEATRE_ROUTES.cycles}/>
  <Head variant="stock" icon={Flame} title={w("Cycle ")+(c?c.code:"")} sub={c?c.sterilizerName+" · "+progWord(c.programme)+" · "+cycleWord(c.state):""}
   actions={<>{c?.state==="RUNNING"&&open("values",w("Record end of cycle"),ClipboardCheck,true,c.cycleId)}{c?.state==="CHECK"&&open("decide",w("Release or fail"),ShieldCheck,true,c.cycleId)}
    {open("recall",w("Recall this load"),TriangleAlert,false,c?.cycleId,c?.state==="RELEASED"?undefined:pick(l,"Only a released load can be recalled.","Seule une charge libérée peut être rappelée."))}
    <button type="button" className="button-secondary b" disabled={!c} onClick={printCycle}><Printer aria-hidden="true"/><span>{w("Cycle record")}</span></button></>}/>
  {gate(cycleDetail.phase,()=>void cycleDetail.reload())??<Stack>
   {c&&<Card id="th-who" title={w("Cycle")}><Kv rows={[[w("Started by"),staffName(c.startedBy)+" · "+showTime(c.startedAt)],...(c.state==="RELEASED"||c.state==="RECALLED"?[[w("Released by"),staffName(c.decidedBy)+(c.decidedAt?" · "+showTime(c.decidedAt):"")] as [string,string]]:[])]}/></Card>}
   <Card id="th-values" title={w("Values and indicators")}>{cycleDetail.phase==="loading"?loading:!c||!c.indicator?nothing:
    <Table caption={w("Values and indicators")} cols={[w("Temperature (°C)"),pick(l,"Pressure (bar)","Pression (bar)"),w("Holding time (min)"),w("Chemical indicator")]} rows={[{key:"v",urgent:c.indicator==="FAIL",cells:[dash(c.temperatureC),dash(c.pressureBar),dash(c.holdingMinutes),<Pill key="i" tone={c.indicator==="PASS"?"done":"critical"}>{resultWord(c.indicator)}</Pill>]}]}/>}
    {c?.decisionNote?<p className="fnote">{c.decisionNote}</p>:null}{c?.recallReason?<p className="fnote"><XCircle aria-hidden="true"/> {c.recallReason}</p>:null}</Card>
   <Grid2>
    <Card id="th-load" title={w("Load")}>{cycleDetail.phase==="loading"?loading:(d?.load.length??0)===0?nothing:<Table caption={w("Load")} cols={[w("Set"),w("State now"),""]} rows={d!.load.map(x=>({key:x.setId,cells:[<b key="n">{x.code} · {x.name}</b>,<Pill key="s" tone={setTone(x.state)}>{stateWord(x.state)}</Pill>,<Link key="o" className="button-secondary b" href={setPath(x.setId)}><Box aria-hidden="true"/><span>{w("Open")}</span></Link>]}))}/>}</Card>
    <Card id="th-patients" title={w("Patients who received a set from this load")}>{cycleDetail.phase==="loading"?loading:(d?.patients.length??0)===0?nothing:<Table caption={w("Patients who received a set from this load")} cols={[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State"),""]} rows={d!.patients.map(u=>({key:u.caseId,urgent:c?.state==="RECALLED",cells:[u.scheduledStart?showTime(u.scheduledStart):"—",<b key="p">{who(u.patientRef)}</b>,caseWord("PROCEDURE",u.procedureCode),caseWord("ROOM",u.roomCode),stateLabel(u.state,l),openCase(u)]}))}/>}</Card>
   </Grid2>
   <Card id="th-cyhist" title={w("History")}>{cycleDetail.phase==="loading"?loading:historyRows(d?.history??[])}</Card>
  </Stack>}</>);
}

/** Counts for the sterilisation technician's home tiles and cycle card (TheatreHome), from the same reads. */
export function useCssdHome(enabled:boolean){
 const sets=useCssdPaged<{items:CssdSet[]}>(enabled?"cssd/sets":null,true);
 const cycles=useCssd<{items:CssdCycle[];programmes:Programme[]}>(enabled?"cssd/cycles?limit=100":null,true);
 const by=useMemo(()=>{const m:Record<string,number>={};for(const s of sets.data?.items??[])m[s.state]=(m[s.state]??0)+1;return m;},[sets.data]);
 return {sets,cycles,by};
}
