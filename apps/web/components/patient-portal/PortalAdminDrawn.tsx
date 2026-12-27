"use client";
/**
 * The administrator screens of the portal drawing: Installer (Step · Value or result · State) and Settings, Patient portal
 * (Portal open to patients, Release results after, Patients may ask for appointments, Reason, Discard, Send for approval).
 * Both read portal-core (contracts/openapi/medicuria-m18-portal-admin-v1.yaml): the installer step log is append-only, and a
 * setting change applies only when a second person approves it (the service and the database refuse the requester).
 */
import {useCallback,useEffect,useState} from "react";
import {Dw20} from "../drawn/Dw20";
import {Btn,Card,DrawnForm,FormField,Head,ListCard,NotConnected,Pill} from "./portal-kit";
import {useIntentKey,useStaffList,type AccountRow} from "./PortalStaffDesk";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {call} from "../../lib/patient-portal/client";
import {printRegister} from "../print/print-register";
import {serverMessage} from "../../lib/clinical/server-message";

type Lang="en"|"fr";
const L={
 en:{installer:"Installer",installerSub:"Steps to put a new hospital server into service.",step:"Step",value:"Value or result",state:"State",record:"Record a step",
  portal:"Patient portal",portalSub:"Chosen at installation. The hospital decides whether a change needs a second person.",open:"Portal open to patients",release:"Release results after",hours:"hours",ask:"Patients may ask for appointments",one:"One person may check the identity and open an account",two:"A change of these settings needs a second person",access:"Another person decides an access (reopened account, relative)",results:"Another person releases a result and answers a correction request",savedNow:"Saved. It applies now.",
  reason:"Reason",discard:"Discard",send:"Send for approval",
  all:"All",search:"Search this list",sort:"Sort",asListed:"As listed",byName:"By name",nothing:"Nothing here.",export:"Export",printList:"Print list",
  loading:"Reading…",readFail:"Could not be read. This does not mean there is nothing.",close:"Close",save:"Record",
  DONE:"Accepted",FAILED:"Refused",NOT_RECORDED:"Not recorded",
  SERVER_CHECK:"Server check",HOSPITAL_DETAILS:"Hospital details",FIRST_ADMINISTRATOR:"First administrator",SERVICES:"Services",BACKUP_TARGET:"Backup target",CERTIFICATE_NETWORK:"Certificate and network",RESTORE_TEST:"Restore test",
  needValue:"Enter the value or result.",needReason:"Give a reason (at least 3 characters).",noChange:"Nothing was changed.",sent:"Sent for approval. A second person must approve it.",
  recorded:"Step recorded.",pending:"Waiting for a second person",yours:"You asked for this; another person must approve it.",approve:"Approve",reject:"Reject",
  rejectWhy:"Reason for rejecting",markChecked:"Mark checked",failed:"Failed",iChecked:"I have checked this",needChecked:"Tick \"I have checked this\" first.",failWhy:"Reason it failed",noNames:"Waiting screens never show names",locked:"Safety rule: cannot be changed.",applied:"Change applied.",rejected:"Change rejected.",yes:"Yes",no:"No",fromDefault:"installation default"},
 fr:{installer:"Assistant d’installation",installerSub:"Étapes de mise en service.",step:"Étape",value:"Valeur ou résultat",state:"État",record:"Noter une étape",
  portal:"Portail patient",portalSub:"Choisi à l'installation. L’hôpital décide si un changement exige une seconde personne.",open:"Portail ouvert",release:"Publier après",hours:"h",ask:"Demandes de rendez-vous",one:"Une seule personne peut vérifier l’identité et ouvrir un compte",two:"Un changement de ces réglages exige une seconde personne",access:"Une autre personne décide d’un accès (compte rouvert, proche)",results:"Une autre personne publie un résultat et répond à une demande de correction",savedNow:"Enregistré. Le changement s’applique maintenant.",
  reason:"Motif",discard:"Annuler",send:"Envoyer pour approbation",
  all:"Tous",search:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",nothing:"Rien ici.",export:"Exporter",printList:"Imprimer la liste",
  loading:"Lecture…",readFail:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",close:"Fermer",save:"Noter",
  DONE:"Accepté",FAILED:"Refusé",NOT_RECORDED:"Non noté",
  SERVER_CHECK:"Contrôle serveur",HOSPITAL_DETAILS:"Hôpital",FIRST_ADMINISTRATOR:"Administrateur",SERVICES:"Services",BACKUP_TARGET:"Sauvegarde",CERTIFICATE_NETWORK:"Certificat et réseau",RESTORE_TEST:"Essai de restauration",
  needValue:"Saisissez la valeur ou le résultat.",needReason:"Donnez un motif (au moins 3 caractères).",noChange:"Rien n’a été modifié.",sent:"Envoyé pour approbation. Une seconde personne doit l’approuver.",
  recorded:"Étape notée.",pending:"En attente d’une seconde personne",yours:"Vous l’avez demandé ; une autre personne doit l’approuver.",approve:"Approuver",reject:"Refuser",
  rejectWhy:"Motif du refus",markChecked:"Vérifié",failed:"Échec",iChecked:"J’ai vérifié",needChecked:"Cochez d’abord « J’ai vérifié ».",failWhy:"Motif de l’échec",noNames:"Aucun nom sur les écrans",locked:"Règle de sécurité : non modifiable.",applied:"Changement appliqué.",rejected:"Changement refusé.",yes:"Oui",no:"Non",fromDefault:"valeur d'installation"}
};
export const installerWords=(lang:Lang)=>({name:L[lang].installer});
export const portalSettingsWords=(lang:Lang)=>({name:L[lang].portal});

const STEPS=["SERVER_CHECK","HOSPITAL_DETAILS","FIRST_ADMINISTRATOR","SERVICES","BACKUP_TARGET","CERTIFICATE_NETWORK","RESTORE_TEST"] as const;
type StepCode=typeof STEPS[number];
type StepRow={stepCode:StepCode;state:"DONE"|"FAILED"|"NOT_RECORDED";value:string|null;id?:string};
type Phase="loading"|"ready"|"failed";
function useAdminRead<T>(route:string){
 const [data,setData]=useState<T|null>(null);const [phase,setPhase]=useState<Phase>("loading");const [why,setWhy]=useState("");
 const reload=useCallback(async()=>{
  const r=await call<T>("GET",route);
  if(r.ok){setData(r.data);setPhase("ready");}else{setData(null);setPhase("failed");setWhy(r.code);}
 },[route]);
 useEffect(()=>{void reload();},[reload]);
 return {data,phase,why,reload};
}

/** Installation steps of the portal, each recorded as accepted or refused with its reason or value. */
export function InstallerScreen({lang}:{lang:Lang}){
 const w=L[lang];const read=useAdminRead<StepRow[]>("admin/installer-steps");const intent=useIntentKey();
 const [open,setOpen]=useState(false);const [step,setStep]=useState<StepCode>("SERVER_CHECK");const [value,setValue]=useState("");
 const [state,setState]=useState<"DONE"|"FAILED">("DONE");const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [note,setNote]=useState("");
 const submit=async()=>{
  if(!value.trim()){setError(w.needValue);return;}
  const body={stepCode:step,valueText:value.trim(),state};setBusy(true);setError("");
  const r=await call("POST","admin/installer-steps",{body,key:intent.key(JSON.stringify(body))});setBusy(false);
  if(!r.ok){setError(serverMessage(r.code,lang));return;}
  intent.done();setOpen(false);setValue("");setNote(w.recorded);void read.reload();
 };
 // Drawn row actions on a step not yet recorded: "Mark checked" (value plus the "I have checked this"
 // confirmation, recorded as Accepted) and "Failed" (a reason, recorded as Refused). Both use the same
 // append-only installer log as "Record a step"; nothing is overwritten.
 const [act,setAct]=useState<{step:StepCode;mode:"DONE"|"FAILED"}|null>(null);const [actText,setActText]=useState("");const [checked,setChecked]=useState(false);
 const startAct=(stepCode:StepCode,mode:"DONE"|"FAILED")=>{setAct({step:stepCode,mode});setActText("");setChecked(false);setError("");setNote("");setOpen(false);};
 const submitAct=async()=>{
  if(!act)return;
  if(act.mode==="DONE"&&!checked){setError(w.needChecked);return;}
  if(act.mode==="DONE"&&!actText.trim()){setError(w.needValue);return;}
  if(act.mode==="FAILED"&&actText.trim().length<3){setError(w.needReason);return;}
  const body={stepCode:act.step,valueText:actText.trim(),state:act.mode};setBusy(true);setError("");
  const r=await call("POST","admin/installer-steps",{body,key:intent.key(JSON.stringify(body))});setBusy(false);
  if(!r.ok){setError(serverMessage(r.code,lang));return;}
  intent.done();setAct(null);setNote(w.recorded);void read.reload();
 };
 const rows=read.data??[];
 return <Dw20>
  <Head icon="rocket" title={w.installer} sub={w.installerSub} actions={<Btn primary icon="plus" label={w.record} onClick={()=>{setOpen(true);setNote("");}} disabled={read.phase!=="ready"}/>}/>
  {read.phase==="loading"&&<p role="status">{w.loading}</p>}
  {read.phase==="failed"&&<NotConnected title={w.readFail}>{serverMessage(read.why,lang)}</NotConnected>}
  {note&&<p role="status">{note}</p>}
  {open&&<Card title={w.record}><DrawnForm okLabel={w.save} onSubmit={()=>void submit()} error={error} busy={busy} closeLabel={w.close} onClose={()=>setOpen(false)}>
   <FormField label={w.step} required><select value={step} onChange={e=>setStep(e.target.value as StepCode)}>{STEPS.map(s=><option key={s} value={s}>{w[s]}</option>)}</select></FormField>
   <FormField label={w.value} required><input value={value} maxLength={500} onChange={e=>setValue(e.target.value)}/></FormField>
   <FormField label={w.state} required><select value={state} onChange={e=>setState(e.target.value as "DONE"|"FAILED")}><option value="DONE">{w.DONE}</option><option value="FAILED">{w.FAILED}</option></select></FormField>
  </DrawnForm></Card>}
  {act&&<Card title={w[act.step]+" · "+(act.mode==="DONE"?w.markChecked:w.failed)}><DrawnForm okLabel={act.mode==="DONE"?w.markChecked:w.failed} onSubmit={()=>void submitAct()} error={error} busy={busy} closeLabel={w.close} onClose={()=>setAct(null)}>
   <FormField label={act.mode==="DONE"?w.value:w.failWhy} required><input value={actText} maxLength={500} onChange={e=>setActText(e.target.value)}/></FormField>
   {act.mode==="DONE"&&<label className="chk"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> {w.iChecked}</label>}
  </DrawnForm></Card>}
  <ListCard<StepRow> rows={rows} rowKey={r=>r.stepCode} text={r=>w[r.stepCode]} tableLabel={w.installer} exportName="installer"
   plain={r=>[w[r.stepCode],r.value??"",w[r.state]]} onPrint={(columns,rows)=>printRegister({title:w.installer,table:{columns,rows}},lang)}
   t={{all:w.all,search:w.search,sort:w.sort,asListed:w.asListed,byName:w.byName,nothing:w.nothing,export:w.export,printList:w.printList}}
   columns={[{label:w.step,render:r=>w[r.stepCode]},{label:w.value,render:r=>r.value??""},
    {label:w.state,render:r=><Pill tone={r.state==="DONE"?"ok":r.state==="FAILED"?"urg":"rou"}>{w[r.state]}</Pill>},
    {label:"",render:r=>r.state==="NOT_RECORDED"?<><Btn icon="check" label={w.markChecked} disabled={busy} onClick={()=>startAct(r.stepCode,"DONE")}/> <Btn icon="x" label={w.failed} disabled={busy} onClick={()=>startAct(r.stepCode,"FAILED")}/></>:null}]}/>
 </Dw20>;
}

type Pending={id:string;value:boolean|number;reason:string;version:number;mine:boolean};
type SettingRow={key:"m18.portalOpen"|"m18.resultsReleaseHours"|"m18.patientAppointmentRequests"|"m18.onePersonOpensAccount"|"m18.settingsSecondPerson"|"m18.resultsSecondPerson"|"m18.accessSecondPerson";/** False: a change by this person applies at once. */secondPerson?:boolean;value:boolean|number;default:boolean|number;source:"DEFAULT"|"CHANGED";pending:Pending|null};
/** Portal settings. A change is proposed and only counts once it is approved. */
export function PortalSettingsScreen({lang}:{lang:Lang}){
 const w=L[lang];const read=useAdminRead<SettingRow[]>("admin/settings");const intent=useIntentKey();
 const get=(k:SettingRow["key"])=>read.data?.find(r=>r.key===k);
 const [openP,setOpenP]=useState(false);const [hours,setHours]=useState("");const [ask,setAsk]=useState(false);const [one,setOne]=useState(true);const [two,setTwo]=useState(true);const [access,setAccess]=useState(true);const [results,setResults]=useState(true);const [reason,setReason]=useState("");
 const [note,setNote]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [rejectWhy,setRejectWhy]=useState("");
 const reset=useCallback(()=>{const d=read.data;if(!d)return;
  setOpenP(Boolean(d.find(r=>r.key==="m18.portalOpen")?.value));setHours(String(d.find(r=>r.key==="m18.resultsReleaseHours")?.value??""));
  setAsk(Boolean(d.find(r=>r.key==="m18.patientAppointmentRequests")?.value));setOne(Boolean(d.find(r=>r.key==="m18.onePersonOpensAccount")?.value));setTwo(d.find(r=>r.key==="m18.settingsSecondPerson")?.value!==false);
  setAccess(d.find(r=>r.key==="m18.accessSecondPerson")?.value!==false);setResults(d.find(r=>r.key==="m18.resultsSecondPerson")?.value!==false);setReason("");setError("");},[read.data]);
 useEffect(()=>{reset();},[reset]);
 const send=async()=>{
  if(reason.trim().length<3){setError(w.needReason);return;}
  const h=Number(hours);
  const want:[SettingRow["key"],boolean|number][]=[["m18.portalOpen",openP],["m18.resultsReleaseHours",h],["m18.patientAppointmentRequests",ask],["m18.onePersonOpensAccount",one],["m18.settingsSecondPerson",two],["m18.accessSecondPerson",access],["m18.resultsSecondPerson",results]];
  // A setting the service does not have yet is never sent.
  const changes=want.filter(([k,v])=>get(k)&&get(k)?.value!==v);
  if(!changes.length){setError(w.noChange);return;}
  setBusy(true);setError("");
  for(const [k,v] of changes){
   const body={key:k,value:v,reason:reason.trim()};
   const r=await call("POST","admin/settings/changes",{body,key:intent.key(JSON.stringify(body))});
   if(!r.ok){setBusy(false);setError(serverMessage(r.code,lang));void read.reload();return;}
   intent.done();
  }
  setBusy(false);setNote(changes.every(([k])=>get(k)?.secondPerson===false)?w.savedNow:w.sent);void read.reload();
 };
 const decide=async(p:Pending,approve:boolean)=>{
  if(!approve&&rejectWhy.trim().length<3){setError(w.needReason);return;}
  const body=approve?{expectedVersion:p.version}:{expectedVersion:p.version,reason:rejectWhy.trim()};
  const route="admin/settings/changes/"+p.id+(approve?"/approve":"/reject");
  setBusy(true);setError("");const r=await call("POST",route,{body,key:intent.key(route+JSON.stringify(body))});setBusy(false);
  if(!r.ok){setError(serverMessage(r.code,lang));void read.reload();return;}
  intent.done();setRejectWhy("");setNote(approve?w.applied:w.rejected);void read.reload();
 };
 const label=(k:SettingRow["key"])=>k==="m18.portalOpen"?w.open:k==="m18.resultsReleaseHours"?w.release:k==="m18.onePersonOpensAccount"?w.one:k==="m18.settingsSecondPerson"?w.two:k==="m18.accessSecondPerson"?w.access:k==="m18.resultsSecondPerson"?w.results:w.ask;
 const show=(v:boolean|number)=>typeof v==="boolean"?(v?w.yes:w.no):v+" "+w.hours;
 const pend=(read.data??[]).filter(r=>r.pending);
 const ready=read.phase==="ready";
 return <Dw20>
  <Head icon="settings" title={w.portal} sub={w.portalSub}/>
  {read.phase==="loading"&&<p role="status">{w.loading}</p>}
  {read.phase==="failed"&&<NotConnected title={w.readFail}>{serverMessage(read.why,lang)}</NotConnected>}
  {note&&<p role="status">{note}</p>}
  <Card title={w.portal}>
   <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
    <label className="chk"><input type="checkbox" disabled={!ready||busy} checked={openP} onChange={e=>setOpenP(e.target.checked)}/> {w.open}</label>
    <label><span>{w.release} ({w.hours})</span><input type="number" min={0} max={720} step={1} disabled={!ready||busy} value={hours} onChange={e=>setHours(e.target.value)}/></label>
    <label className="chk"><input type="checkbox" disabled={!ready||busy} checked={ask} onChange={e=>setAsk(e.target.checked)}/> {w.ask}</label>
    {get("m18.onePersonOpensAccount")&&<label className="chk"><input type="checkbox" disabled={!ready||busy} checked={one} onChange={e=>setOne(e.target.checked)}/> {w.one}</label>}
    {get("m18.settingsSecondPerson")&&<label className="chk"><input type="checkbox" disabled={!ready||busy} checked={two} onChange={e=>setTwo(e.target.checked)}/> {w.two}</label>}
    {get("m18.accessSecondPerson")&&<label className="chk"><input type="checkbox" disabled={!ready||busy} checked={access} onChange={e=>setAccess(e.target.checked)}/> {w.access}</label>}
    {get("m18.resultsSecondPerson")&&<label className="chk"><input type="checkbox" disabled={!ready||busy} checked={results} onChange={e=>setResults(e.target.checked)}/> {w.results}</label>}
    {/* Drawn fourth row: a locked safety rule, not a setting. Waiting screens show queue numbers only, never patient names. */}
    <label className="chk"><input type="checkbox" checked disabled readOnly aria-describedby="m18-no-names-lock"/> {w.noNames}</label>
    <small id="m18-no-names-lock">{w.locked}</small>
    <label><span>{w.reason}</span><input disabled={!ready||busy} value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="cx-row"><Btn icon="arrow-back-up" label={w.discard} disabled={!ready||busy} onClick={reset}/><Btn primary type="submit" icon="check" label={w.send} disabled={!ready} busy={busy}/></div>
   </form>
  </Card>
  {pend.length>0&&<Card title={w.pending}>
   {pend.map(r=>{const p=r.pending!;return <div key={p.id} className="cx-row">
    <span><b>{label(r.key)}</b>: {show(r.value)} → {show(p.value)} · {p.reason}</span>
    {p.mine&&r.secondPerson!==false?<small>{w.yours}</small>:<><Btn primary icon="check" label={w.approve} busy={busy} onClick={()=>void decide(p,true)}/>
     <input aria-label={w.rejectWhy} placeholder={w.rejectWhy} value={rejectWhy} maxLength={500} onChange={e=>setRejectWhy(e.target.value)}/>
     <Btn icon="x" label={w.reject} busy={busy} onClick={()=>void decide(p,false)}/></>}
   </div>;})}
  </Card>}
 </Dw20>;
}

/* ---------- Portal invitations (drawing 20, administrator): the drawn register over the portal accounts the staff desk already keeps.
   Inviting, the identity check and opening stay in the Portal accounts workflow (each step by a different person); this page lists them as drawn. ---------- */
const INV={
 en:{title:"Portal invitations",sub:"Invited, verified, active, suspended or closed.",invite:"Invite a patient",send:"Send the invitation",open:"Open",
  record:"Patient record",phone:"Telephone",checked:"Identity checked with",state:"State",notRecorded:"Not recorded",noName:"Name not available",
  New:"New",Active:"Active",Suspended:"Held",Closed:"Closed",loading:"Loading the invitations…",fail:"The portal accounts could not be read.",
  phoneWhy:"The portal account does not return the patient's telephone or the identity reference yet; they show as Not recorded.",nothing:"No invitation yet."},
 fr:{title:"Invitations portail",sub:"Invité, vérifié, actif, suspendu, clos.",invite:"Inviter",send:"Envoyer",open:"Ouvrir",
  record:"Dossier",phone:"Téléphone",checked:"Identité vérifiée",state:"État",notRecorded:"Non renseigné",noName:"Nom indisponible",
  New:"Nouveau",Active:"Actif",Suspended:"Retenu",Closed:"Clos",loading:"Chargement des invitations…",fail:"Les comptes du portail n’ont pas pu être lus.",
  phoneWhy:"Le compte portail ne renvoie pas encore le téléphone du patient ni la référence d’identité ; ils s’affichent Non renseigné.",nothing:"Aucune invitation pour l’instant."},
} as const;
const invState=(st:string):"New"|"Active"|"Suspended"|"Closed"=>st==="ACTIVE"?"Active":st==="SUSPENDED"?"Suspended":st==="CLOSED"?"Closed":"New";
export const invitationsWords=(lang:Lang)=>({name:INV[lang].title});
/** Portal accounts as invitations, with the state each one has reached. */
export function PortalInvitationsScreen({lang,onWorkflow}:{lang:Lang;onWorkflow:()=>void}){
 const w=INV[lang],l=L[lang];const list=useStaffList<AccountRow&{phone?:string|null;identity_evidence?:string|null}>("accounts");
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):w.noName;
 const rows=list.rows.map(r=>({...r,label:name(r.subject_ref),st:invState(r.status)}));
 return <Dw20>
  <Head icon="mail-forward" title={w.title} sub={w.sub} actions={<Btn primary icon="plus" label={w.invite} onClick={onWorkflow}/>}/>
  {list.phase==="loading"&&<p role="status">{w.loading}</p>}
  {list.phase!=="loading"&&list.phase!=="ready"&&<p role="alert">{w.fail}</p>}
  <ListCard rows={rows} rowKey={r=>r.id} text={r=>r.label} tableLabel={w.title} exportName="portal-invitations" emptyText={w.nothing} onPrint={(columns,rows)=>printRegister({title:w.title,table:{columns,rows}},lang)}
   chipOf={r=>({key:r.st,label:w[r.st]})}
   plain={r=>[r.label,r.phone??w.notRecorded,r.identity_evidence??w.notRecorded,w[r.st]]}
   t={{all:l.all,search:l.search,sort:l.sort,asListed:l.asListed,byName:l.byName,nothing:w.nothing,export:l.export,printList:l.printList}}
   columns={[{label:w.record,render:r=><strong>{r.label}</strong>},{label:w.phone,render:r=>r.phone??<span title={w.phoneWhy}>{w.notRecorded}</span>},
    {label:w.checked,render:r=>r.identity_evidence??<span title={w.phoneWhy}>{w.notRecorded}</span>},{label:w.state,render:r=><Pill tone={r.st==="Active"?"ok":r.st==="New"?"warn":r.st==="Suspended"?"urg":"rou"}>{w[r.st]}</Pill>},
    {label:w.open,render:()=><Btn icon="eye" label={w.open} onClick={onWorkflow}/>}]}/>
 </Dw20>;
}
