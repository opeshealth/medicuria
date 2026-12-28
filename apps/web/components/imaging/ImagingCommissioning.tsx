"use client";
/** Imaging outside the request flow: examinations the scanner has not confirmed, and the settings of the image archive. */
import {ARCHIVE_NUMBERS,archiveProposal,stationsOf} from "../../lib/facility-configuration/medicine-settings";
import {serverMessage,stateLabel,refusedMessage,refusedWith} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useRef,useState} from "react";
import {commandIds,imaging,uuid} from "../../lib/imaging/client";
import {Badge,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage,useConfirmDialog} from "../dashboards/kit";
import type {StateProps} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {isOutage,type ReadFailure} from "../app-shell/ListRead";
import styles from "./imaging.module.css";
import {Archive,Check,RefreshCw,Save,Send} from "lucide-react";
const I={size:20,"aria-hidden":true};
/** Imaging parts outside the request flow: the examinations a scanner has not confirmed (shown to radiographers on S03 and S04)
 * and the administrator settings (PACS patient numbers and the PACS connection), which are kept apart from the clinical screens. */
type Waiting={requestId:string;accessionNumber:string;procedureDisplay:string;wanted:string;attempts:number;lastReason:string|null;updatedAt:string};
type Mapping={mappingId:string;patientId:string;issuer:string;externalId:string;status:string;proposedBy:string;approvedBy:string|null;proposedByMe?:boolean;
 /** The hospital lets the person who proposed the number approve it too (rule imaging archive second person off). */
 ownProposalAllowed?:boolean};
const dict={
 en:{worklist:"Not yet confirmed on the scanner",worklistNote:"The booking is saved. Until the scanner confirms these examinations, check the patient by hand at the scanner.",
  sync:"Send again",show:"To show on the scanner",remove:"To remove from the scanner",attempts:"Attempts",noReason:"Waiting",
  denied:"Not done: ",confirmed:"Confirmed on the scanner: ",stopped:"Stopped: ",loading:"Loading…",retry:"Try again",notRead:"This list could not be read. This does not mean it is empty.",noAccess:"Your role cannot open this list.",
  ids:"Patient numbers in the PACS",idsNote:"The hospital patient number stays the reference. A PACS number is used only after a second person has approved it.",
  patient:"Patient",issuer:"Issuer of the number",number:"Patient number in the PACS",propose:"Propose number",approve:"Approve",retire:"Retire",none:"No numbers recorded.",invalid:"Check the marked fields.",ok:"Saved.",
  ownProposal:"Your proposal: another person approves it.",proposedBy:"Proposed by",you:"you",staff:"another staff member",
  retireTitle:"Retire this PACS number?",retireBody:"The number {number} of {patient} will no longer be used.",
  status:{PROPOSED:"Proposed",ACTIVE:"Active",RETIRED:"Retired"},
  reasons:{worklist_adapter_not_configured:"The scanner worklist link is not set up",worklist_unavailable:"The scanner worklist did not answer",worklist_credential_refused:"The scanner worklist refused the access key of this hospital",worklist_credential_unavailable:"The access key of this hospital is missing"}},
 fr:{worklist:"Pas encore confirmé sur le scanner",worklistNote:"La réservation est enregistrée. Tant que le scanner n'a pas confirmé ces examens, vérifiez le patient manuellement au scanner.",
  sync:"Renvoyer",show:"À afficher au scanner",remove:"À retirer du scanner",attempts:"Tentatives",noReason:"En attente",
  denied:"Non effectué : ",confirmed:"Confirmés sur le scanner : ",stopped:"Arrêt : ",loading:"Chargement…",retry:"Réessayer",notRead:"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.",noAccess:"Votre rôle ne permet pas d'ouvrir cette liste.",
  ids:"Numéros du patient dans le PACS",idsNote:"Le numéro patient de l'hôpital reste la référence. Un numéro PACS n'est utilisé qu'après l'approbation d'une deuxième personne.",
  patient:"Patient",issuer:"Émetteur du numéro",number:"Numéro du patient dans le PACS",propose:"Proposer le numéro",approve:"Approuver",retire:"Retirer",none:"Aucun numéro enregistré.",invalid:"Vérifiez les champs signalés.",ok:"Enregistré.",
  ownProposal:"Votre proposition : une autre personne l'approuve.",proposedBy:"Proposé par",you:"vous",staff:"un autre membre du personnel",
  retireTitle:"Retirer ce numéro PACS ?",retireBody:"Le numéro {number} de {patient} ne sera plus utilisé.",
  status:{PROPOSED:"Proposé",ACTIVE:"Actif",RETIRED:"Retiré"},
  reasons:{worklist_adapter_not_configured:"La liaison avec la liste de travail du scanner n'est pas configurée",worklist_unavailable:"La liste de travail du scanner n'a pas répondu",worklist_credential_refused:"La liste de travail du scanner a refusé la clé d'accès de cet hôpital",worklist_credential_unavailable:"La clé d'accès de cet hôpital est absente"}}
} as const;
type Lang=keyof typeof dict;
/** A label the screen knows, else the shared plain wording: refusals through serverMessage, states and settings through stateLabel. */
const text=(map:Record<string,string>,code:string,lang:Lang)=>map[code]??stateLabel(code,lang);
const reason=(map:Record<string,string>,code:string,lang:Lang)=>map[code]??serverMessage(code,lang);
const refused=(failure:ReadFailure|null)=>!!failure&&(failure.status===401||failure.status===403||failure.status===404||failure.code==="module_not_authorized");
function useList<T>(name:string){
 const [items,setItems]=useState<T[]|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null),[busy,setBusy]=useState(false);
 const ticket=useRef(0);useEffect(()=>{ticket.current=0;return()=>{ticket.current=-1;};},[]);
 const load=useCallback(async()=>{const mine=++ticket.current;const r=await imaging<{items:T[]}>("GET","worklists/"+name);if(mine!==ticket.current)return;
  if(r.ok){setItems(r.data.items);setFailure(null);}else{setItems(null);setFailure({status:r.status,code:r.error});}},[name]);
 useEffect(()=>{void load();},[load]);
 return {items,failure,busy,setBusy,load};
}
/** What a list shows while it holds no rows: loading, no access, or a failed read with "Try again". Never "nothing here". */
function unread(lang:Lang,failure:ReadFailure|null,retry:()=>unknown):StateProps{
 const t=dict[lang];
 if(!failure)return {kind:"loading",message:t.loading};
 if(refused(failure))return {kind:"denied",message:t.noAccess};
 return {kind:isOutage(failure)?"unavailable":"error",message:t.notRead,action:<button type="button" className="button button-secondary" onClick={()=>void retry()}><RefreshCw {...I}/>{t.retry}</button>};
}
/** Shown only while an examination waits for the scanner; a role that may not read the list sees nothing. */
export function ScannerWorklist({lang}:{lang:Lang}){
 const t=dict[lang],list=useList<Waiting>("modality-worklist"),[notice,setNotice]=useState("");
 const sync=async()=>{if(list.busy)return;list.setBusy(true);setNotice("");
  const r=await imaging<{confirmed:number;reason:string|null}>("POST","modality-worklist/sync",{});list.setBusy(false);
  if(!r.ok){setNotice(refusedWith(t.denied,r.error,reason(t.reasons,r.error,lang)));return;}
  // The count shown is the service's; an answer without it is reported as unconfirmed, never as "undefined" confirmed.
  if(typeof r.data?.confirmed!=="number"){setNotice(t.denied+reason(t.reasons,"invalid_response",lang));await list.load();return;}
  setNotice(t.confirmed+r.data.confirmed+(r.data.reason?". "+t.stopped+reason(t.reasons,r.data.reason,lang):""));await list.load();};
 if(refused(list.failure)||(!list.failure&&!list.items)||(list.items&&!list.items.length&&!notice))return null;
 return <Panel title={t.worklist} description={t.worklistNote} action={list.items?.length?<button type="button" className="button button-secondary" disabled={list.busy} onClick={()=>void sync()}><Send {...I}/>{t.sync}</button>:undefined}>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!list.items?<StateMessage {...unread(lang,list.failure,list.load)}/>:<ul className={styles.list}>{list.items.map(x=><li key={x.requestId}><span>{x.accessionNumber} · {x.procedureDisplay}</span>
   <span><Badge tone="warning">{x.wanted==="ABSENT"?t.remove:t.show}</Badge>{t.attempts}: {x.attempts} · {x.lastReason?reason(t.reasons,x.lastReason,lang):t.noReason}</span></li>)}</ul>}</Panel>;
}
function PacsPatientNumbers({lang}:{lang:Lang}){
 const t=dict[lang],list=useList<Mapping>("patient-identifiers"),[notice,setNotice]=useState(""),[patient,setPatient]=useState(""),[issuer,setIssuer]=useState(""),[number,setNumber]=useState(""),[tried,setTried]=useState(false);
 const identities=usePatientIdentities(list.items?.map(x=>x.patientId)??[]);
 const {ask,dialog}=useConfirmDialog(lang);
 const intents=useRef(commandIds());
 const send=async(route:string,body:Record<string,unknown>)=>{if(list.busy)return;list.setBusy(true);setNotice("");
  const intent=route+" "+JSON.stringify(body);
  const r=await imaging<Record<string,unknown>>("POST",route,Object.keys(body).length?{commandId:intents.current.id(intent),...body}:{});intents.current.settle(intent,r.status);list.setBusy(false);
  setNotice(r.ok?t.ok:refusedMessage(t.denied,r.error,lang));if(r.ok)await list.load();};
 const propose=()=>{setTried(true);if(!uuid.test(patient.trim())||!issuer.trim()||!number.trim()){setNotice(t.invalid);return;}
  setTried(false);void send("patient-identifiers",{patientId:patient.trim().toLowerCase(),issuer:issuer.trim(),externalId:number.trim()});};
 const retire=async(x:Mapping)=>{if(await ask({title:t.retireTitle,message:t.retireBody.replace("{number}",x.externalId).replace("{patient}",patientLabel(identities[x.patientId],lang)),confirmLabel:t.retire,tone:"danger"}))void send("patient-identifiers/"+x.mappingId+"/retire",{});};
 return <Panel title={t.ids} description={t.idsNote}>
  <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();propose();}}><RequiredNote lang={lang}/>
   <FormSection legend={t.patient}><PatientPicker id="im-pid" lang={lang} value={patient} onChange={setPatient}/>{tried&&!uuid.test(patient)&&<FormError message={t.invalid}/>}</FormSection>
   <FormSection legend={t.number} columns={2}>
    <Field label={t.issuer} lang={lang} required error={tried&&!issuer.trim()?t.invalid:null}><input id="im-iss" value={issuer} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setIssuer(e.target.value)}/></Field>
    <Field label={t.number} lang={lang} required error={tried&&!number.trim()?t.invalid:null}><input id="im-num" value={number} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setNumber(e.target.value)}/></Field></FormSection>
   <FormActions primary={t.propose} icon={<Send {...I}/>} busy={list.busy}/></form>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!list.items?<StateMessage {...unread(lang,list.failure,list.load)}/>:!list.items.length?<StateMessage kind="empty" message={t.none}/>:<ul className={styles.list}>{list.items.map(x=><li key={x.mappingId}>
   <span>{patientLabel(identities[x.patientId],lang)} · {x.issuer} · {x.externalId}<Badge tone={x.status==="ACTIVE"?"good":x.status==="PROPOSED"?"warning":undefined}>{text(t.status,x.status,lang)}</Badge> · {t.proposedBy} {x.proposedByMe?t.you:t.staff}</span>
   <span className={"row "+styles.actions}>{x.status==="PROPOSED"&&x.proposedByMe&&!x.ownProposalAllowed&&<span className={styles.helper}>{t.ownProposal}</span>}{x.status==="PROPOSED"&&(!x.proposedByMe||x.ownProposalAllowed)&&<button type="button" className="button button-secondary" disabled={list.busy} onClick={()=>void send("patient-identifiers/"+x.mappingId+"/approve",{})}><Check {...I}/>{t.approve}</button>}
   {x.status!=="RETIRED"&&<button type="button" className="button button-secondary" disabled={list.busy} onClick={()=>void retire(x)}><Archive {...I}/>{t.retire}</button>}</span></li>)}</ul>}
  {dialog}</Panel>;
}
type Version={configId:string;version:number;status:string;content:Record<string,string|number>;draftedByMe?:boolean;ownProposalAllowed?:boolean};
type Connections={items:Version[];credentials:Record<string,boolean>};
const GROUPS={viewer:["viewerUrl","dicomwebUrl","patientIdIssuer","launchSeconds","sessionSeconds"],worklist:["worklistUrl","worklistZone"]} as const;
type ConnectionField=(typeof GROUPS)[keyof typeof GROUPS][number];
const connection={
 en:{title:"PACS and scanner connection",note:"A second person approves each change, which then applies at once. An approved version replaces all connection settings; a field left empty is off.",
  viewer:"Image viewer",worklist:"Scanner worklist",keys:"Access keys",versions:"Saved versions",
  draft:"Save as draft",approve:"Approve",retire:"Retire",none:"No version is saved: the installation settings apply.",invalid:"Check the entered values.",ok:"Saved.",denied:"Not done: ",set:"Set",missing:"Not set",
  ownDraft:"Your draft: another person approves it.",draftedBy:"Drafted by",you:"you",staff:"another staff member",
  retireTitle:"Retire this version?",retireBody:"Version {version} of the PACS and scanner connection will stop applying.",
  fields:{viewerUrl:"Viewer address (https)",dicomwebUrl:"Image archive address (https)",patientIdIssuer:"Issuer of patient numbers",launchSeconds:"Time to open the viewer, seconds (30 to 300, default 120)",sessionSeconds:"Viewer session, seconds (60 to 900, default 900)",worklistUrl:"DICOM worklist address",worklistZone:"Time zone of the scanners (for example Africa/Douala)",worklistStationAeTitles:"Scanner name for each room"},
  status:{DRAFT:"Draft",ACTIVE:"Active",RETIRED:"Retired"},credentials:{archiveToken:"Image archive access key",launchKey:"Viewer signing key",worklistToken:"Scanner worklist access key"}},
 fr:{title:"Connexion au PACS et au scanner",note:"Une deuxième personne approuve chaque changement, qui s'applique alors aussitôt. Une version approuvée remplace tous les réglages de connexion ; un champ vide est désactivé.",
  viewer:"Visionneuse d'images",worklist:"Liste de travail du scanner",keys:"Clés d'accès",versions:"Versions enregistrées",
  draft:"Enregistrer le brouillon",approve:"Approuver",retire:"Retirer",none:"Aucune version enregistrée : les réglages de l'installation s'appliquent.",invalid:"Vérifiez les valeurs saisies.",ok:"Enregistré.",denied:"Non effectué : ",set:"Définie",missing:"Non définie",
  ownDraft:"Votre brouillon : une autre personne l'approuve.",draftedBy:"Rédigé par",you:"vous",staff:"un autre membre du personnel",
  retireTitle:"Retirer cette version ?",retireBody:"La version {version} de la connexion au PACS et au scanner ne s'appliquera plus.",
  fields:{viewerUrl:"Adresse de la visionneuse (https)",dicomwebUrl:"Adresse de l'archive d'images (https)",patientIdIssuer:"Émetteur des numéros de patient",launchSeconds:"Délai d'ouverture de la visionneuse, secondes (30 à 300, 120 par défaut)",sessionSeconds:"Session de la visionneuse, secondes (60 à 900, 900 par défaut)",worklistUrl:"Adresse de la liste de travail DICOM",worklistZone:"Fuseau horaire des scanners (par exemple Africa/Douala)",worklistStationAeTitles:"Nom du scanner de chaque salle"},
  status:{DRAFT:"Brouillon",ACTIVE:"Active",RETIRED:"Retirée"},credentials:{archiveToken:"Clé d'accès à l'archive d'images",launchKey:"Clé de signature de la visionneuse",worklistToken:"Clé d'accès à la liste de travail du scanner"}}
} as const;
const readConnections=()=>imaging<Connections>("GET","config/pacs-connections");
/** Whether this account may read the imaging settings: null while the answer is awaited. A refusal hides the settings; it is the service that decides. */
export function useImagingSettingsAccess(enabled:boolean){
 const [allowed,setAllowed]=useState<boolean|null>(null);
 useEffect(()=>{if(!enabled){setAllowed(null);return;}let live=true;void readConnections().then(r=>{if(live)setAllowed(r.ok||!refused({status:r.status,code:r.error}));});return()=>{live=false;};},[enabled]);
 return allowed;
}
function PacsConnection({lang}:{lang:Lang}){
 const t=connection[lang],[data,setData]=useState<Connections|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null),[values,setValues]=useState<Record<string,string>>({}),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const {ask,dialog}=useConfirmDialog(lang);
 const load=async()=>{const r=await readConnections();
  if(!r.ok){setData(null);setFailure({status:r.status,code:r.error});return;}
  setData(r.data);setFailure(null);const active=r.data.items.find(x=>x.status==="ACTIVE");if(active)setValues(Object.fromEntries(Object.entries(active.content).map(([k,v])=>[k,String(v)])));};
 // eslint-disable-next-line react-hooks/exhaustive-deps -- saved versions are shown when the screen opens
 useEffect(()=>{void load();},[]);
 const intents=useRef(commandIds());
 const send=async(route:string,body:Record<string,unknown>)=>{if(busy)return;setBusy(true);setNotice("");const intent=route+" "+JSON.stringify(body);const r=await imaging<Record<string,unknown>>("POST",route,Object.keys(body).length?{commandId:intents.current.id(intent),...body}:{});intents.current.settle(intent,r.status);setBusy(false);setNotice(r.ok?t.ok:refusedMessage(t.denied,r.error,lang));if(r.ok)await load();};
 // An approved version replaces the whole connection, so the scanner names of the version in force go with it. They belong to the worklist: without its address they go too.
 const draft=()=>{const made=archiveProposal(values,(values.worklistUrl??"").trim()?stationsOf(values.worklistStationAeTitles):[]);
  if("bad" in made){setNotice(t.invalid);return;}
  void send("config",made.body);};
 const retire=async(x:Version)=>{if(await ask({title:t.retireTitle,message:t.retireBody.replace("{version}",String(x.version)),confirmLabel:t.retire,tone:"danger"}))void send("config/"+x.configId+"/retire",{});};
 const input=(f:ConnectionField)=><Field key={f} label={t.fields[f]} lang={lang}><input id={"im-c-"+f} type={ARCHIVE_NUMBERS[f]?"number":f.endsWith("Url")?"url":"text"} value={values[f]??""} maxLength={500} spellCheck={false} autoComplete="off" onChange={e=>setValues({...values,[f]:e.target.value})}/></Field>;
 return <Panel title={t.title} description={t.note}>
  <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();draft();}}>
   <FormSection legend={t.viewer} columns={2}>{GROUPS.viewer.map(input)}</FormSection>
   <FormSection legend={t.worklist} columns={2}>{GROUPS.worklist.map(input)}</FormSection>
   <FormActions primary={t.draft} icon={<Save {...I}/>} busy={busy}/></form>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!data?<StateMessage {...unread(lang,failure,load)}/>:<>
   <h3>{t.keys}</h3>
   <ul className={styles.list}>{Object.entries(data.credentials).map(([k,v])=><li key={k}><span>{text(t.credentials,k,lang)}</span><Badge tone={v?"good":"warning"}>{v?t.set:t.missing}</Badge></li>)}</ul>
   <h3>{t.versions}</h3>
   {!data.items.length?<StateMessage kind="empty" message={t.none}/>:<ul className={styles.list}>{data.items.map(x=><li key={x.configId}>
    <span><Badge tone={x.status==="ACTIVE"?"good":undefined}>{x.version} · {text(t.status,x.status,lang)}</Badge>{Object.entries(x.content).map(([k,v])=>text(t.fields,k,lang)+": "+v).join(" · ")} · {t.draftedBy} {x.draftedByMe?t.you:t.staff}</span>
    <span className={"row "+styles.actions}>{x.status==="DRAFT"&&x.draftedByMe&&!x.ownProposalAllowed&&<span className={styles.helper}>{t.ownDraft}</span>}{x.status==="DRAFT"&&(!x.draftedByMe||x.ownProposalAllowed)&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>void send("config/"+x.configId+"/approve",{})}><Check {...I}/>{t.approve}</button>}
    {x.status!=="RETIRED"&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>void retire(x)}><Archive {...I}/>{t.retire}</button>}</span></li>)}</ul>}</>}
  {dialog}</Panel>;
}
/** The administrator's imaging settings, one titled section each with its own save. Mounted apart from the request, report and viewer steps. */
export function ImagingSettings({lang}:{lang:Lang}){
 return <div className={styles.stack}><PacsConnection lang={lang}/><PacsPatientNumbers lang={lang}/></div>;
}
