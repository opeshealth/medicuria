"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OperativeSummary} from "../signing/OperativeSummary";
import {OutsideShell} from "../app-shell/ShellControls";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffNames} from "../notes/use-staff-names";
import workstationCatalog from "../../lib/app-shell/catalog.json";
import {useCallback,useEffect,useState} from "react";
import {Ban,CalendarCheck,CalendarPlus,Check,CheckCheck,ClipboardCheck,FolderOpen,Play,Send,ShieldAlert,ShieldCheck,X} from "lucide-react";
import type {FormEvent,ReactNode} from "react";
import {Badge,CheckField,FacilityDateTimeInput,Field as KitField,FormActions,FormSection,Panel,PatientBanner,RequiredNote,StaffPicker,StateMessage,TabList,TabPanel,WorklistTable,useConfirmDialog,facilityInputToIso,getFacilityZoneLabel} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,SBAR,LATERALITY,PRIORITY,STATES,activeOf,errorKind,errorText,itemsForPhase,missingConfig,pendingItems,toInstant,validBookingInput}
 from "../../lib/m14/m14";
import type {CaseRow,ConfigRow,Details,Locale,Row,ScreenId} from "../../lib/m14/m14";

/**
 * M14 surgery workbench for screens M14-S01..S06. Built at the product owner's direction (source unknown, Issue #71; awaiting independent review).
 * Every call is a same-origin request through the operations proxy, which decides who may do what; the screen only shows what it returns. Nothing clinical is pre-filled: checklist items, fields, criteria, rooms, destinations and procedures
 * come from approved facility configuration, and a screen whose configuration is missing is disabled with an explicit message.
 */
type Phase="loading"|"ready"|"forbidden"|"unauth"|"unavailable";
type Subject={patientRef?:unknown;procedureCode?:unknown};
const secondary="button button-secondary";
const URGENCY=["EMERGENCY","URGENT","ELECTIVE"];
/** Words this screen needs beyond the shared theatre dictionary. */
const WORDS={
 en:{signIn:"Sign in to continue.",signInLink:"Sign in",denied:"You do not have access to this screen. Ask your administrator.",
  unavailable:"The theatre list could not be loaded. Nothing was changed.",notAllowed:"You are not allowed to do this step.",
  setup:"This screen is not ready yet. An administrator must set up and approve:",all:"All",nameMissing:"Name not available",
  surgeon:"Surgeon",staffMember:"Staff member",receiverOn:"Receiver on shift",close:"Close case",phases:"Safety checks",
  countBad:"The count does not match",countBadBody:"Check swabs, needles and instruments, then record a matching count before you close the case.",
  countOk:"Counts match. Items checked: "},
 fr:{signIn:"Connectez-vous pour continuer.",signInLink:"Se connecter",denied:"Vous n’avez pas accès à cet écran. Adressez-vous à votre administrateur.",
  unavailable:"La liste du bloc opératoire n’a pas pu être chargée. Rien n’a été modifié.",notAllowed:"Vous n’êtes pas autorisé à effectuer cette étape.",
  setup:"Cet écran n’est pas encore prêt. Un administrateur doit définir et faire approuver :",all:"Tous",nameMissing:"Nom non disponible",
  surgeon:"Chirurgien",staffMember:"Membre du personnel",receiverOn:"Destinataire en poste",close:"Fermer le dossier",phases:"Contrôles de sécurité",
  countBad:"Le comptage ne concorde pas",countBadBody:"Vérifiez les compresses, les aiguilles et les instruments, puis enregistrez un comptage concordant avant de clôturer le dossier.",
  countOk:"Comptages concordants. Éléments vérifiés : "},
} as const;
/** The case opened on one theatre screen stays open on the next one. Kept in memory only, never in the address. */
let carried:{id:string;expires:number}|null=null;
const base="/api/operations/proxy/M14/";
const surgeryModule=workstationCatalog.groups.flatMap(group=>group.modules).find(module=>module.id==="M14")!;
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice("__Host-synq_ops_csrf=".length)):"";
}
async function call<T>(path:string,body?:unknown):Promise<T>{
 const res=await fetch(base+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
 let value:unknown=null;
 try{value=await res.json();}catch{/* handled below */}
 if(!res.ok){
  const code=value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable";
  throw Object.assign(new Error(code),{status:res.status});
 }
 return value as T;
}
function Table({head,rows,empty}:{head:string[];rows:ReactNode[][];empty:string}){
 if(rows.length===0)return <StateMessage kind="empty" message={empty}/>;
 return <div className={styles.opsTableWrap} role="region" aria-label={head.filter(Boolean).join(", ")} tabIndex={0}>
  <table className={styles.opsTable}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
const s=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
const when=(v:unknown)=>typeof v==="string"&&!Number.isNaN(new Date(v).getTime())?showTime(v):"—";

export function M14Workbench({screen,locale:initial}:{screen:ScreenId;locale?:Locale}){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(initial);const t=STRINGS[locale],x=WORDS[locale];
 const [phase,setPhase]=useState<Phase>("loading");
 const {ask:askConfirm,dialog}=useConfirmDialog(locale);
 const staffList=useStaffNames();
 const [config,setConfig]=useState<ConfigRow[]>([]);
 const [status,setStatus]=useState<Record<string,number>|null>(null);
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [tab,setTab]=useState("all");
 const [selected,setSelectedId]=useState(()=>carried&&carried.expires>=Date.now()?carried.id:"");
 const setSelected=(id:string)=>{carried=id?{id,expires:Date.now()+300_000}:null;setSelectedId(id);};
 const [details,setDetails]=useState<Details|null>(null);
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const [busy,setBusy]=useState(false);
 // M14-S06 only. receiverOnly: the account may acknowledge handovers but has no access to the theatre record.
 const [incoming,setIncoming]=useState<Row[]>([]);
 const [receivers,setReceivers]=useState<Row[]|null>([]);
 const [patient,setPatient]=useState(""),[externalRef,setExternalRef]=useState("");
 const [surgeonId,setSurgeonId]=useState(""),[teamStaffId,setTeamStaffId]=useState("");
 const [eventKind,setEventKind]=useState("TEAM_MEMBER"),[scope,setScope]=useState("CONSENT"),[identity,setIdentity]=useState<Record<string,boolean>>({});
 const [receiverOnly,setReceiverOnly]=useState(false);

 const fail=useCallback((e:unknown)=>{
  const k=errorKind(e);
  if(k==="forbidden")setNotice({kind:"error",text:x.notAllowed});
  else if(k==="unauthenticated")setPhase("unauth");
  else setNotice({kind:"error",text:e instanceof Error&&e.message!=="operations_unavailable"?errorText(e.message,locale):t.unavailable});
 },[locale,t,x]);
 // A refresh after a command keeps the screen mounted, so a refused or partial step never wipes what was typed elsewhere.
 const loadAll=useCallback(async(quiet?:boolean)=>{
  if(quiet!==true)setPhase("loading");
  const optional=(path:string)=>call<Row[]>(path).catch((e:unknown)=>{if(errorKind(e)==="forbidden")return null;throw e;});
  let mine:Row[]|null=null;
  try{
   if(screen==="M14-S06"){
    const [inbox,staff]=await Promise.all([optional("handovers/incoming"),optional("handovers/receivers")]);
    mine=inbox;setIncoming(inbox??[]);setReceivers(staff);
   }
   const [c,st,list]=await Promise.all([call<ConfigRow[]>("config"),call<Record<string,number>>("config/status"),
    call<CaseRow[]>("cases?limit=100")]);
   setConfig(c);setStatus(st);setCases(list);setReceiverOnly(false);setPhase("ready");
  }catch(e){const k=errorKind(e);
   if(k==="forbidden"&&mine){setReceiverOnly(true);setPhase("ready");return;}
   // A background refresh that fails for a passing reason keeps the list on screen; the next one tries again.
   if(quiet===true&&k!=="forbidden"&&k!=="unauthenticated")return;
   setPhase(k==="forbidden"?"forbidden":k==="unauthenticated"?"unauth":"unavailable");}
 },[screen]);
 const loadDetails=useCallback(async(id:string)=>{
  if(!id){setDetails(null);return;}
  try{setDetails(await call<Details>("cases/"+id));}catch(e){setDetails(null);fail(e);}
 },[fail]);
 useEffect(()=>{loadAll();},[loadAll]);
 useEffect(()=>{setIdentity({});},[selected]);
 useEffect(()=>{loadDetails(selected);},[selected,loadDetails]);
 useAutoRefresh(()=>{if(!busy)void loadAll(true);},phase==="ready");

 const identities=usePatientIdentities([...cases.map(c=>c.patientRef),...incoming.map(h=>String(h.patientRef??""))]);
 const caseRow=details?details.case as unknown as CaseRow:null;
 const who=(ref:unknown)=>{const id=String(ref??"");if(!uuid.test(id))return s(ref);return identities[id]?.name?patientLabel(identities[id],locale):x.nameMissing;};
 const staff=(id:unknown)=>typeof id==="string"&&id?staffList.people.find(person=>person.practitionerId.toLowerCase()===id.toLowerCase())?.displayName??x.nameMissing:"—";
 const opt=(c:ConfigRow)=>locale==="fr"?c.labelFr:c.labelEn;
 const label=(kind:string,code:unknown)=>{const c=config.find(x=>x.kind===kind&&x.code===code);return c?(locale==="fr"?c.labelFr:c.labelEn):s(code);};
 const state=(v:unknown)=>v===null||v===undefined||v===""?"—":stateLabel(String(v),locale);
 const field=(name:string,children:Parameters<typeof KitField>[0]["children"],hint?:string,wide?:boolean)=><KitField label={name} lang={locale} hint={hint} wide={wide}>{children}</KitField>;
 // One main action per case view: the step that moves the case on. Supporting records use the secondary style.
 const submit=(text:string,icon:ReactNode,off:boolean,supporting?:boolean)=><FormActions primary={text} icon={icon} primaryClassName={supporting?secondary:"button"} busy={busy} busyLabel={t.busy} disabled={off}/>;
 const choose=<option value="">{t.select}</option>;
 const missing=receiverOnly?[]:missingConfig(screen,status);
 const disabled=busy||missing.length>0;
 const act=async(path:string,body:Record<string,unknown>,after?:()=>void)=>{
  setBusy(true);setNotice(null);
  try{
   await call(path,{...body,commandId:crypto.randomUUID()});
   setNotice({kind:"ok",text:t.done});after?.();
   await loadAll(true);await loadDetails(selected);
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 const form=(handler:(f:FormData,reset:()=>void)=>void)=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const el=e.currentTarget;if(!el.reportValidity())return;handler(new FormData(el),()=>el.reset());
 };
 // Every confirmation names the patient and the procedure it applies to.
 const ask=(title:string,body:string,run:()=>Promise<void>,subject:Subject|null=caseRow,danger=false)=>{
  void askConfirm({title,message:(subject?label("PROCEDURE",subject.procedureCode)+". ":"")+body,patientName:subject?who(subject.patientRef):undefined,
   confirmLabel:t.confirm,cancelLabel:t.cancel,tone:danger?"danger":"primary"}).then(ok=>{if(ok)void run();});
 };
 const V=caseRow?Number(caseRow.version):0;

 const worklist=(states:readonly string[])=>{
  const inStep=cases.filter(c=>states.includes(c.state));
  const tabs=[{key:"all",label:x.all,count:inStep.length},...states.map(k=>({key:k as string,label:state(k),count:inStep.filter(c=>c.state===k).length}))];
  const active=states.includes(tab)?tab:"all";
  const shown=(active==="all"?inStep:inStep.filter(c=>c.state===active)).sort((p,q)=>URGENCY.indexOf(p.priority)-URGENCY.indexOf(q.priority)||String(p.scheduledStart??"9").localeCompare(String(q.scheduledStart??"9")));
  return <Panel title={t.worklist}>
   <TabList tabs={tabs} active={active} onChange={setTab} label={t.worklist} idPrefix="m14-list"/>
   <TabPanel idPrefix="m14-list" tabKey={active} active>
    <WorklistTable caption={t.worklist} clinical rows={shown} rowKey={c=>c.caseId} rowTone={c=>c.priority==="EMERGENCY"?"urgent":undefined}
     state={shown.length===0?{kind:"empty",message:t.noCases}:undefined} columns={[
      {key:"patient",label:t.patient,render:c=>who(c.patientRef)},
      {key:"procedure",label:t.procedure,render:c=><>{label("PROCEDURE",c.procedureCode)} · {state(c.laterality)}</>},
      {key:"room",label:t.room,render:c=>c.roomCode?label("ROOM",c.roomCode):"—"},
      {key:"start",label:t.start,render:c=>when(c.scheduledStart)},
      {key:"priority",label:t.priority,render:c=><Badge tone={c.priority==="EMERGENCY"?"urgent":c.priority==="URGENT"?"warning":undefined}>{state(c.priority)}</Badge>},
      {key:"state",label:t.state,render:c=>state(c.state)},
      {key:"open",label:t.action,render:c=><button className={secondary} type="button" onClick={()=>setSelected(c.caseId)} aria-pressed={selected===c.caseId}><FolderOpen aria-hidden="true"/>{t.openCase}</button>},
     ]}/>
   </TabPanel></Panel>;
 };
 const caseHead=caseRow&&<PatientBanner name={who(caseRow.patientRef)} demographics={label("PROCEDURE",caseRow.procedureCode)+" · "+t.laterality+": "+state(caseRow.laterality)+" · "+state(caseRow.state)}
  location={caseRow.roomCode?label("ROOM",caseRow.roomCode):undefined} lang={locale}
  action={<button className={secondary} type="button" onClick={()=>setSelected("")}><X aria-hidden="true"/>{x.close}</button>}/>;
 // checklist block for one phase: items come ONLY from approved configuration
 const checklist=(ph:"SIGN_IN"|"TIME_OUT"|"SIGN_OUT")=>{
  if(!details)return null;
  const all=itemsForPhase(config,ph),todo=pendingItems(config,details.checklist,ph);
  const st=details.phaseStatus[ph];
  return <section aria-labelledby={"ph-"+ph}>
   <h3 id={"ph-"+ph}>{t["phase"+ph]} — {t.phaseStatus}: {t["status"+st]||state(st)}</h3>
   {all.length===0&&<StateMessage kind="unavailable" message={t.statusNOT_CONFIGURED}/>}
   <Table empty={t.none} head={[t.item,t.result,t.note,""]} rows={details.checklist.filter(r=>r.phase===ph).map(r=>[label("CHECKLIST_ITEM",r.itemCode),state(r.result),s(r.note),when(r.recordedAt)])}/>
   {todo.length>0&&<form className="form-stack" noValidate onSubmit={form((f,reset)=>act("cases/"+selected+"/checklist",{phase:ph,itemCode:f.get("item"),result:f.get("result"),note:f.get("note")||undefined},reset))}>
    <FormSection legend={t["phase"+ph]} columns={2}>
     {field(t.item,<select name="item" required>{choose}{todo.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
     {field(t.result,<select name="result" required>{choose}<option value="CONFIRMED">{t.confirmed}</option><option value="NOT_APPLICABLE">{t.notApplicable}</option></select>)}
     {field(t.note,<input name="note" type="text" maxLength={500} autoComplete="off"/>,undefined,true)}
    </FormSection>
    {submit(t.record,<Check aria-hidden="true"/>,disabled,true)}</form>}
  </section>;
 };

 const workstationTitle=surgeryModule.screens.find(task=>task.id===screen)?.[locale]??surgeryModule[locale];
 const heading=<h1 id="m14-h" data-screen-id={screen}>{workstationTitle}</h1>;
 const stateFrame=(children:ReactNode)=><section className={styles.opsPanel} lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}>{heading}{children}</section>;
 if(phase==="loading")return stateFrame(<StateMessage kind="loading" message={t.loading}/>);
 if(phase==="forbidden")return stateFrame(<StateMessage kind="denied" message={x.denied}/>);
 if(phase==="unauth")return stateFrame(<StateMessage kind="login" message={x.signIn} action={<a href="/login">{x.signInLink}</a>}/>);
 if(phase==="unavailable")return stateFrame(<StateMessage kind="unavailable" message={x.unavailable} onRetry={()=>void loadAll()} lang={locale}/>);

 const procs=activeOf(config,"PROCEDURE"),rooms=activeOf(config,"ROOM");
 const proofs=(details?.consentProofs||[]).filter(p=>!p.revokedAt&&new Date(String(p.validFrom)).getTime()<=Date.now()&&Date.now()<new Date(String(p.validUntil)).getTime());
 const approvedConsentExc=(details?.exceptions||[]).filter(e=>e.scope==="CONSENT"&&e.approvedBy);

 return <section className={styles.opsPanel} lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}>
  <div className={styles.opsHeader}>{heading}
   <OutsideShell><label className={styles.opsField}><span>{t.lang}</span>
    <select value={locale} onChange={e=>setLocale(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {missing.length>0&&<div role="alert" className={styles.opsAlert}><p>{x.setup}</p><ul>{missing.map(m=><li key={m}>{state(m)}</li>)}</ul></div>}
  <div role="status" aria-live="polite">{notice&&(notice.kind==="error"?<StateMessage kind="error" message={notice.text}/>:<p className={styles.caption}>{notice.text}</p>)}</div>

  {screen==="M14-S02"&&<form className="form-stack" noValidate onSubmit={form((f,reset)=>{
    const input={patientRef:patient||externalRef.trim(),procedureCode:String(f.get("procedureCode")||""),laterality:String(f.get("laterality")||""),surgeonId:surgeonId.trim(),priority:String(f.get("priority")||"")};
    if(!validBookingInput(input)){setNotice({kind:"error",text:errorText("invalid_booking",locale)});return;}
    act("cases",{...input,resourceNeeds:f.get("resourceNeeds")||undefined},()=>{reset();setPatient("");setExternalRef("");setSurgeonId("");});})}>
   <RequiredNote lang={locale}/>
   <FormSection legend={t.patient}>
    <PatientPicker id="m14-patient" lang={locale} value={patient} onChange={setPatient}/>
    <details><summary>{t.externalToggle}</summary>
     {field(t.patientRef,<input type="text" maxLength={160} autoComplete="off" value={externalRef} disabled={!!patient} onChange={e=>setExternalRef(e.target.value)}/>)}</details>
   </FormSection>
   <FormSection legend={t.procedure} columns={2}>
    {field(t.procedure,<select name="procedureCode" required>{choose}{procs.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
    {field(t.laterality,<select name="laterality" required>{choose}{LATERALITY.map(l=><option key={l} value={l}>{state(l)}</option>)}</select>)}
    <StaffPicker id="m14-surgeon" label={x.surgeon} value={surgeonId} onChange={setSurgeonId} lang={locale} required roleFilter="surgeon"/>
    {field(t.priority,<select name="priority" required>{choose}{PRIORITY.map(p=><option key={p} value={p}>{state(p)}</option>)}</select>)}
    {field(t.resources,<textarea name="resourceNeeds" maxLength={2000} rows={3}/>,undefined,true)}
   </FormSection>
   {submit(t.submitBooking,<CalendarPlus aria-hidden="true"/>,disabled)}</form>}

  {screen==="M14-S01"&&<>
   {worklist(STATES)}
   {caseRow&&details&&<>
    {caseHead}
    {caseRow.state==="PROPOSED"&&<form className="form-stack" noValidate onSubmit={form((f)=>{
      const a=facilityInputToIso(String(f.get("start")||""))||toInstant(String(f.get("start")||"")),b=facilityInputToIso(String(f.get("end")||""))||toInstant(String(f.get("end")||""));
      if(!a||!b||b<=a){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
      act("cases/"+selected+"/schedule",{roomCode:f.get("room"),scheduledStart:a,scheduledEnd:b,expectedVersion:V});})}>
     <FormSection legend={t.schedule} columns={2} note={getFacilityZoneLabel(locale)}>
      {field(t.room,<select name="room" required>{choose}{rooms.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>,undefined,true)}
      <FacilityDateTimeInput name="start" label={t.start} lang={locale} required/>
      <FacilityDateTimeInput name="end" label={t.end} lang={locale} required/>
     </FormSection>
     {submit(t.schedule,<CalendarCheck aria-hidden="true"/>,disabled)}</form>}
    {["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<form className="form-stack" noValidate onSubmit={form((f,reset)=>{
      const reason=String(f.get("reason")||"").trim();if(!reason)return;
      ask(t.cancelTitle,t.cancelBody,()=>act("cases/"+selected+"/cancel",{reason,expectedVersion:V},reset),caseRow,true);})}>
     <FormSection legend={t.cancelCase}>{field(t.cancelReason,<input name="reason" type="text" required maxLength={500} autoComplete="off"/>)}</FormSection>
     <div className="form-actions"><button className="button button-danger" type="submit" disabled={busy}><Ban aria-hidden="true"/>{t.cancelCase}</button></div></form>}
    <h3>{t.audit}</h3>
    <Table empty={t.none} head={[t.action,t.state,t.by,t.observedAt]} rows={details.audit.map(a=>[state(a.action),state(a.toState),staff(a.actorId),when(a.occurredAt)])}/>
   </>}
  </>}

  {screen==="M14-S03"&&<>
   {worklist(["BOOKED","PRE_OP_VERIFIED"])}
   {caseRow&&details&&<>
    {caseHead}
    <div className={styles.opsToolbar} role="group" aria-label={x.phases}>
     {(["SIGN_IN","TIME_OUT","SIGN_OUT"] as const).map(ph=>{const st=details.phaseStatus[ph];
      return <Badge key={ph} tone={st==="OK"||st==="COMPLETE"?"good":"warning"}>{t["phase"+ph]}: {t["status"+st]||state(st)}</Badge>;})}
    </div>
    {caseRow.state==="BOOKED"&&<>
     {checklist("SIGN_IN")}
     <form className="form-stack" noValidate onSubmit={form((f,reset)=>{
       const proof=String(f.get("proof")||""),exc=String(f.get("exc")||"");
       ask(t.readinessTitle,t.readinessBody,()=>act("cases/"+selected+"/readiness",{identityConfirmed:identity.readiness===true,confirmedLaterality:f.get("site"),
        ...(proof?{consentProofId:proof}:{}),...(exc?{consentExceptionId:exc}:{}),investigationsNote:f.get("inv")||undefined,equipmentNote:f.get("eq")||undefined,expectedVersion:V},reset));})}>
      <RequiredNote lang={locale}/>
      <FormSection legend={t.confirmReadiness} columns={2} note={proofs.length===0?<span role="status">{t.noProof}</span>:undefined}>
       <CheckField label={t.identity} lang={locale} required checked={identity.readiness===true} onChange={v=>setIdentity(x=>({...x,readiness:v}))}/>
       {field(t.confirmedSite,<select name="site" required>{choose}{LATERALITY.map(l=><option key={l} value={l}>{state(l)}</option>)}</select>)}
       {field(t.consentProof,<select name="proof"><option value="">—</option>{proofs.map(p=><option key={String(p.proofId)} value={String(p.proofId)}>{s(p.externalRef)}</option>)}</select>)}
       {approvedConsentExc.length>0&&field(t.useException,<select name="exc"><option value="">—</option>{approvedConsentExc.map(e=><option key={String(e.exceptionId)} value={String(e.exceptionId)}>{label("EMERGENCY_REASON",e.reasonCode)}</option>)}</select>)}
       {field(t.investigations,<input name="inv" type="text" maxLength={1000} autoComplete="off"/>,undefined,true)}
       {field(t.equipment,<input name="eq" type="text" maxLength={1000} autoComplete="off"/>,undefined,true)}
      </FormSection>
      {submit(t.confirmReadiness,<ClipboardCheck aria-hidden="true"/>,disabled||identity.readiness!==true)}</form></>}
    {caseRow.priority==="EMERGENCY"&&["BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<section aria-labelledby="m14-exc">
     <h3 id="m14-exc">{t.emergency}</h3>
     <Table empty={t.none} head={[t.exceptionScope,t.phase,t.reason,t.rationale,t.state,""]} rows={details.exceptions.map(e=>[state(e.scope),state(e.phase),label("EMERGENCY_REASON",e.reasonCode),s(e.rationale),e.approvedBy?t.exceptionApproved:t.exceptionPending,
      e.approvedBy?"":<button className={secondary} key={String(e.exceptionId)} type="button" disabled={busy} onClick={()=>act("cases/"+selected+"/exception-approvals",{exceptionId:String(e.exceptionId)})}><ShieldCheck aria-hidden="true"/>{t.approveException}</button>])}/>
     <form className="form-stack" noValidate onSubmit={form((f,reset)=>act("cases/"+selected+"/exceptions",{scope:f.get("scope"),...(f.get("scope")==="CHECKLIST"?{phase:f.get("phase")}:{}),reasonCode:f.get("reason"),rationale:f.get("why")},()=>{reset();setScope("CONSENT");}))}>
      <FormSection legend={t.recordException} columns={2}>
       {field(t.exceptionScope,<select name="scope" value={scope} onChange={e=>setScope(e.target.value)}><option value="CONSENT">{t.scopeCONSENT}</option><option value="CHECKLIST">{t.scopeCHECKLIST}</option></select>)}
       {scope==="CHECKLIST"&&field(t.phase,<select name="phase" required>{choose}<option value="SIGN_IN">{t.phaseSIGN_IN}</option><option value="TIME_OUT">{t.phaseTIME_OUT}</option><option value="SIGN_OUT">{t.phaseSIGN_OUT}</option></select>)}
       {field(t.reason,<select name="reason" required>{choose}{activeOf(config,"EMERGENCY_REASON").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
       {field(t.rationale,<textarea name="why" required maxLength={1000} rows={3}/>,undefined,true)}
      </FormSection>
      {submit(t.recordException,<ShieldAlert aria-hidden="true"/>,busy,true)}</form></section>}
    {caseRow.state==="PRE_OP_VERIFIED"&&<>
     {checklist("TIME_OUT")}
     <button className="button" type="button" disabled={disabled} onClick={()=>ask(t.startTitle,t.startBody,()=>act("cases/"+selected+"/start",{expectedVersion:V}))}><Play aria-hidden="true"/>{t.startProcedure}</button></>}
   </>}</>}

  {screen==="M14-S04"&&<>
   {worklist(["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"])}
   {caseRow&&details&&<>
    {caseHead}
    <Table empty={t.none} head={[t.entryKind,t.field,t.value,t.observedAt,t.by,t.correctionOf]} rows={details.anaesthesia.map(a=>[state(a.entryKind),label("MONITORING_FIELD",a.fieldCode),s(a.value),when(a.observedAt),staff(a.clinicianId),a.correctsEntryId?(()=>{const o=details.anaesthesia.find(x=>x.entryId===a.correctsEntryId);return o?label("MONITORING_FIELD",o.fieldCode)+" · "+when(o.observedAt):"—";})():"—"])}/>
    <form className="form-stack" noValidate onSubmit={form((f,reset)=>{
      const at=toInstant(String(f.get("at")||""));if(!at){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
      act("cases/"+selected+"/anaesthesia",{entryKind:f.get("kind"),fieldCode:f.get("field"),value:f.get("value"),observedAt:at,correctsEntryId:f.get("corr")||undefined},reset);})}>
     <RequiredNote lang={locale}/>
     <FormSection legend={t.anaesthesia} columns={2}>
      {field(t.entryKind,<select name="kind"><option value="ASSESSMENT">{t.ASSESSMENT}</option><option value="RECORD">{t.RECORD}</option></select>)}
      {field(t.field,<select name="field" required>{choose}{activeOf(config,"MONITORING_FIELD").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
      {field(t.value,<input name="value" type="text" required maxLength={500} autoComplete="off"/>)}
      <FacilityDateTimeInput name="at" label={t.observedAt} lang={locale} required/>
      {field(t.correctionOf,<select name="corr"><option value="">—</option>{details.anaesthesia.map(a=><option key={String(a.entryId)} value={String(a.entryId)}>{label("MONITORING_FIELD",a.fieldCode)} · {when(a.observedAt)}</option>)}</select>,undefined,true)}
     </FormSection>
     {submit(t.recordAnaesthesia,<Check aria-hidden="true"/>,disabled)}</form></>}</>}

  {screen==="M14-S05"&&<>
   {worklist(["IN_PROCEDURE","RECOVERY","COMPLETED"])}
   {caseRow&&details&&(()=>{
    const countRows=details.intraop.filter(e=>e.eventKind==="COUNT");
    const mismatches=countRows.filter(e=>Number(e.countBefore)!==Number(e.countAfter));
    return <>
    {caseHead}
    <h2>{t.intraop}</h2>
    {mismatches.length>0&&<div role="alert"><Panel title={x.countBad} tone="urgent" headingLevel={3}>
     <p>{mismatches.map(m=>`${label("COUNT_ITEM",m.itemCode)} (${m.countBefore} → ${m.countAfter})`).join(", ")}. {x.countBadBody}</p></Panel></div>}
    {countRows.length>0&&mismatches.length===0&&<StateMessage kind="empty" message={x.countOk+countRows.length}/>}
    <Table empty={t.none} head={[t.entryKind,x.staffMember,t.countItem,t.value,t.before,t.after,t.note,""]} rows={details.intraop.map(e=>[state(e.eventKind),staff(e.staffId),label("COUNT_ITEM",e.itemCode),s(e.value),s(e.countBefore),s(e.countAfter),s(e.note),when(e.recordedAt)])}/>
    {caseRow.state==="IN_PROCEDURE"&&<>
     <form className="form-stack" noValidate onSubmit={form((f,reset)=>{
       const k=eventKind;
       const body:Record<string,unknown>={eventKind:k};
       if(k==="TEAM_MEMBER"){body.staffId=teamStaffId.trim();body.value=f.get("value");}
       else if(k==="COUNT"){body.itemCode=f.get("item");body.countBefore=Number(f.get("before"));body.countAfter=Number(f.get("after"));body.note=f.get("note")||undefined;}
       else{body.value=f.get("value");body.note=f.get("note")||undefined;}
       act("cases/"+selected+"/intraop",body,()=>{reset();setTeamStaffId("");});})}>
      <RequiredNote lang={locale}/>
      <FormSection legend={t.intraop} columns={2}>
       {field(t.entryKind,<select name="kind" value={eventKind} onChange={e=>setEventKind(e.target.value)}><option value="TEAM_MEMBER">{t.team}</option><option value="COUNT">{t.count}</option><option value="SPECIMEN">{t.specimen}</option><option value="EVENT">{t.event}</option></select>,undefined,true)}
       {eventKind==="TEAM_MEMBER"&&<>
        <StaffPicker id="m14-team-staff" label={x.staffMember} value={teamStaffId} onChange={setTeamStaffId} lang={locale} required/>
        {field(t.role,<input name="value" type="text" maxLength={500} autoComplete="off"/>)}</>}
       {eventKind==="COUNT"&&<>
        {field(t.countItem,<select name="item" required>{choose}{activeOf(config,"COUNT_ITEM").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>,undefined,true)}
        {field(t.before,<input name="before" type="number" required min={0} step={1}/>)}
        {field(t.after,<input name="after" type="number" required min={0} step={1}/>)}</>}
       {(eventKind==="SPECIMEN"||eventKind==="EVENT")&&field(eventKind==="SPECIMEN"?t.label:t.description,<input name="value" type="text" maxLength={500} autoComplete="off"/>,undefined,true)}
       {eventKind!=="TEAM_MEMBER"&&field(t.note,<input name="note" type="text" maxLength={500} autoComplete="off"/>,undefined,true)}
      </FormSection>
      {submit(t.recordEvent,<Check aria-hidden="true"/>,disabled,true)}</form>
     {checklist("SIGN_OUT")}
     <form className="form-stack" noValidate onSubmit={form((f,reset)=>{
       const at=facilityInputToIso(String(f.get("at")||""))||toInstant(String(f.get("at")||""));if(!at){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
       ask(t.outcomeTitle,t.outcomeBody,()=>act("cases/"+selected+"/outcome",{completedAt:at,summary:f.get("summary"),expectedVersion:V},reset));})}>
      <FormSection legend={t.outcome} note={getFacilityZoneLabel(locale)}>
       <FacilityDateTimeInput name="at" label={t.completedAt} lang={locale} required/>
       {field(t.summary,<textarea name="summary" required maxLength={2000} rows={4}/>)}
      </FormSection>
      {submit(t.recordOutcome,<ClipboardCheck aria-hidden="true"/>,disabled||mismatches.length>0)}</form></>}
    {details.outcome&&<p>{t.outcome}: {when(details.outcome.completedAt)} — {s(details.outcome.summary)}</p>}
    {details.outcome&&<OperativeSummary key={selected} caseId={selected}/>}</>;
   })()}</>}

  {screen==="M14-S06"&&incoming.length===0&&receiverOnly&&<StateMessage kind="empty" message={t.noIncoming}/>}
  {screen==="M14-S06"&&incoming.length>0&&<section aria-labelledby="m14-in"><h2 id="m14-in">{t.incoming}</h2>
   {incoming.map(h=>{const key=String(h.requestId);return <form key={key} className="form-stack" noValidate onSubmit={form((f,reset)=>ask(t.acceptTitle,t.acceptBody,()=>act("cases/"+String(h.caseId)+"/handover/acknowledge",
     {requestId:h.requestId,identityConfirmed:identity[key]===true,readBack:f.get("readBack"),expectedVersion:Number(h.version)},reset),h))}>
    <p>{who(h.patientRef)} · {label("PROCEDURE",h.procedureCode)} · {state(h.laterality)} · {label("DESTINATION",h.destinationCode)} · {s(h.receiverName)} · {when(h.submittedAt)}</p>
    <dl>{SBAR.map(p=><div key={p}><dt>{t[p]}</dt><dd>{s(h[p])}</dd></div>)}</dl>
    <FormSection legend={t.completeHandover}>
     <CheckField label={t.receiptIdentity} lang={locale} required checked={identity[key]===true} onChange={v=>setIdentity(x=>({...x,[key]:v}))}/>
     {field(t.readBack,<textarea name="readBack" required maxLength={1000} rows={3}/>)}
    </FormSection>
    {submit(t.completeHandover,<CheckCheck aria-hidden="true"/>,busy||identity[key]!==true)}</form>;})}</section>}
  {screen==="M14-S06"&&!receiverOnly&&<>
   {worklist(["RECOVERY","COMPLETED"])}
   {caseRow&&details&&<>
    {caseHead}
    <h2>{t.recovery}</h2>
    <Table empty={t.none} head={[t.criterion,t.result,t.observation,t.by,""]} rows={details.recovery.map(r=>[label("RECOVERY_CRITERION",r.criterionCode),r.met?t.met:t.notMet,s(r.observation),staff(r.assessedBy),when(r.assessedAt)])}/>
    {caseRow.state==="RECOVERY"&&<>
     <form className="form-stack" noValidate onSubmit={form((f,reset)=>act("cases/"+selected+"/recovery",{criterionCode:f.get("crit"),met:f.get("met")==="true",observation:f.get("obs")||undefined},reset))}>
      <FormSection legend={t.assess} columns={2}>
       {field(t.criterion,<select name="crit" required>{choose}{activeOf(config,"RECOVERY_CRITERION").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
       {field(t.result,<select name="met" required>{choose}<option value="true">{t.met}</option><option value="false">{t.notMet}</option></select>)}
       {field(t.observation,<input name="obs" type="text" maxLength={500} autoComplete="off"/>,undefined,true)}
      </FormSection>
      {submit(t.assess,<ClipboardCheck aria-hidden="true"/>,disabled,true)}</form>
     {details.canRequestHandover&&<form className="form-stack" noValidate onSubmit={form((f,reset)=>ask(t.handoverTitle,t.handoverBody,()=>act("cases/"+selected+"/handover",
       {destinationCode:f.get("dest"),receiverName:f.get("receiver"),receiverId:f.get("rid"),...Object.fromEntries(SBAR.map(p=>[p,f.get(p)])),
        ...(details.handoverRequest?{previousRequestId:details.handoverRequest.requestId,reassignReason:f.get("reassign")}:{}),expectedVersion:V},reset)))}>
      <RequiredNote lang={locale}/>
      <FormSection legend={details.handoverRequest?t.reassign:t.handover} columns={2} note={receivers===null?<span role="alert">{x.notAllowed}</span>:receivers.length===0?<span role="alert">{t.noReceivers}</span>:undefined}>
       {field(t.destination,<select name="dest" required>{choose}{activeOf(config,"DESTINATION").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
       {field(t.receiver,<input name="receiver" type="text" required maxLength={200} autoComplete="off"/>)}
       {field(x.receiverOn,<select name="rid" required onChange={e=>{const rid=e.target.value;const inp=e.currentTarget.form?.elements.namedItem("receiver") as HTMLInputElement|null;if(inp&&rid&&staff(rid)!==x.nameMissing)inp.value=staff(rid);}}>{choose}{(receivers??[]).map(r=><option key={String(r.receiverId)} value={String(r.receiverId)}>{staff(r.receiverId)} ({t.shiftUntil} {when(r.shiftUntil)})</option>)}</select>,undefined,true)}
       {SBAR.map(p=><KitField key={p} label={t[p]} lang={locale} wide><textarea name={p} required maxLength={1000} rows={3}/></KitField>)}
       {details.handoverRequest&&field(t.reassignReason,<input name="reassign" type="text" required minLength={8} maxLength={500} autoComplete="off"/>,undefined,true)}
      </FormSection>
      {submit(details.handoverRequest?t.reassign:t.requestHandover,<Send aria-hidden="true"/>,disabled||!receivers?.length)}</form>}
     {details.handoverRequest&&<section><h3>{t.awaitingReceipt}</h3><p>{label("DESTINATION",details.handoverRequest.destinationCode)} · {s(details.handoverRequest.receiverName)} · {when(details.handoverRequest.submittedAt)}</p>
      {details.handoverRequest.receiverOnShift!==true&&<p role="alert">{t.receiverUnavailable}</p>}</section>}</>}
    {details.handoverHistory.length>1&&<Table empty={t.none} head={[t.version,t.receiver,t.destination,t.reassignReason,""]} rows={details.handoverHistory.map(h=>[s(h.revision),s(h.receiverName),label("DESTINATION",h.destinationCode),s(h.reassignReason),when(h.submittedAt)])}/>}
    {details.handover&&<p>{t.handover}: {label("DESTINATION",details.handover.destinationCode)} · {s(details.handover.receiverName)} · {when(details.handover.completedAt)} · {details.handover.acknowledgedBy?staff(details.handover.acknowledgedBy):t.legacyReceipt}</p>}
    {details.handover?.readBack!=null&&<p>{t.readBack}: {s(details.handover.readBack)}</p>}</>}</>}

  {dialog}
 </section>;
}
