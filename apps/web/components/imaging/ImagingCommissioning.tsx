"use client";
import {serverMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useRef,useState} from "react";
import {imaging,uuid} from "../../lib/imaging/client";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {PatientPicker} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import local from "./imaging.module.css";
import {Archive,Check,RefreshCw,Save,Send} from "lucide-react";
const I={size:20,"aria-hidden":true};
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+local.root,primaryAction:local.primaryAction,panel:baseStyles.panel+" "+local.panel};
/** Parts of the existing M12 screens: the modality worklist that the scanner has not confirmed (S03, S04) and the patient numbers a PACS uses (S05). */
type Waiting={requestId:string;accessionNumber:string;procedureDisplay:string;wanted:string;attempts:number;lastReason:string|null;updatedAt:string};
type Mapping={mappingId:string;patientId:string;issuer:string;externalId:string;status:string;proposedBy:string;approvedBy:string|null};
const dict={
 en:{worklist:"Scanner worklist not confirmed",worklistNote:"The booking is saved in Medicuria. These examinations are not confirmed on the scanner worklist. Check the patient by hand at the scanner until they are.",
  refresh:"Refresh list",sync:"Send again",empty:"Every examination is confirmed.",show:"Show on scanner",remove:"Remove from scanner",attempts:"Attempts",noReason:"Waiting",
  denied:"Action refused: ",confirmed:"Confirmed by the worklist server: ",stopped:"Stopped: ",
  ids:"Patient numbers in the PACS",idsNote:"The Medicuria patient number stays the reference. A PACS number is used only after a second person approved it.",
  patient:"Patient",issuer:"Issuer of the number",number:"Patient number in the PACS",propose:"Propose number",approve:"Approve",retire:"Retire",none:"No numbers recorded.",invalid:"Check the entered values.",ok:"The server accepted the action.",
  status:{PROPOSED:"Proposed",ACTIVE:"Active",RETIRED:"Retired"},
  reasons:{worklist_adapter_not_configured:"No worklist server is configured",worklist_unavailable:"The worklist server did not answer",worklist_credential_refused:"The worklist server refused the credential of this hospital",worklist_credential_unavailable:"The credential of this hospital is missing"}},
 fr:{worklist:"Liste de travail du scanner non confirmée",worklistNote:"La réservation est enregistrée dans Medicuria. Ces examens ne sont pas confirmés sur la liste de travail du scanner. Vérifiez le patient manuellement au scanner en attendant.",
  refresh:"Actualiser la liste",sync:"Renvoyer",empty:"Tous les examens sont confirmés.",show:"À afficher au scanner",remove:"À retirer du scanner",attempts:"Tentatives",noReason:"En attente",
  denied:"Action refusée : ",confirmed:"Confirmés par le serveur de liste de travail : ",stopped:"Arrêt : ",
  ids:"Numéros du patient dans le PACS",idsNote:"Le numéro patient Medicuria reste la référence. Un numéro PACS n'est utilisé qu'après l'approbation d'une deuxième personne.",
  patient:"Patient",issuer:"Émetteur du numéro",number:"Numéro du patient dans le PACS",propose:"Proposer le numéro",approve:"Approuver",retire:"Retirer",none:"Aucun numéro enregistré.",invalid:"Vérifiez les valeurs saisies.",ok:"Action acceptée par le serveur.",
  status:{PROPOSED:"Proposé",ACTIVE:"Actif",RETIRED:"Retiré"},
  reasons:{worklist_adapter_not_configured:"Aucun serveur de liste de travail n'est configuré",worklist_unavailable:"Le serveur de liste de travail n'a pas répondu",worklist_credential_refused:"Le serveur de liste de travail a refusé l'identifiant d'accès de cet hôpital",worklist_credential_unavailable:"L'identifiant d'accès de cet hôpital est absent"}}
} as const;
type Lang=keyof typeof dict;
const text=(map:Record<string,string>,code:string)=>map[code]??code.replaceAll("_"," ");
function useList<T>(name:string){
 const [items,setItems]=useState<T[]|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null),[busy,setBusy]=useState(false);
 const ticket=useRef(0);useEffect(()=>{ticket.current=0;return()=>{ticket.current=-1;};},[]);
 const load=useCallback(async()=>{const mine=++ticket.current;const r=await imaging<{items:T[]}>("GET","worklists/"+name);if(mine!==ticket.current)return;
  if(r.ok){setItems(r.data.items);setFailure(null);}else{setItems(null);setFailure({status:r.status,code:r.error});}},[name]);
 useEffect(()=>{void load();},[load]);
 return {items,failure,busy,setBusy,load};
}
export function ScannerWorklist({lang}:{lang:Lang}){
 const t=dict[lang],list=useList<Waiting>("modality-worklist"),[notice,setNotice]=useState("");
 const sync=async()=>{if(list.busy)return;list.setBusy(true);setNotice("");
  const r=await imaging<{confirmed:number;reason:string|null}>("POST","modality-worklist/sync",{});list.setBusy(false);
  if(!r.ok){setNotice(t.denied+text(t.reasons,r.error));return;}
  setNotice(t.confirmed+r.data.confirmed+(r.data.reason?". "+t.stopped+text(t.reasons,r.data.reason):""));await list.load();};
 return <div className={styles.panel}><h2>{t.worklist}</h2><p>{t.worklistNote}</p>
  <div className={styles.actions}><button type="button" className={actions.secondary} disabled={list.busy} onClick={()=>void list.load()}><RefreshCw {...I}/>{t.refresh}</button><button type="button" className={actions.secondary} disabled={list.busy} onClick={()=>void sync()}><Send {...I}/>{t.sync}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!list.items?<UnreadList failure={list.failure}/>:!list.items.length?<p role="status">{t.empty}</p>:<ul>{list.items.map(x=><li key={x.requestId}>{x.accessionNumber} · {x.procedureDisplay} · {x.wanted==="ABSENT"?t.remove:t.show} · {t.attempts}: {x.attempts} · {x.lastReason?text(t.reasons,x.lastReason):t.noReason}</li>)}</ul>}</div>;
}
export function PacsPatientNumbers({lang}:{lang:Lang}){
 const t=dict[lang],list=useList<Mapping>("patient-identifiers"),[notice,setNotice]=useState(""),[patient,setPatient]=useState(""),[issuer,setIssuer]=useState(""),[number,setNumber]=useState(""),[tried,setTried]=useState(false);
 const patientName=usePatientNames(list.items?.map(x=>x.patientId)??[]);
 const send=async(route:string,body:Record<string,unknown>)=>{if(list.busy)return;list.setBusy(true);setNotice("");
  const r=await imaging<Record<string,unknown>>("POST",route,body);list.setBusy(false);
  setNotice(r.ok?t.ok:t.denied+serverMessage(r.error,lang));if(r.ok)await list.load();};
 const propose=()=>{setTried(true);if(!uuid.test(patient.trim())||!issuer.trim()||!number.trim()){setNotice(t.invalid);return;}
  setTried(false);void send("patient-identifiers",{commandId:crypto.randomUUID(),patientId:patient.trim().toLowerCase(),issuer:issuer.trim(),externalId:number.trim()});};
 return <div className={styles.panel}><h2>{t.ids}</h2><p>{t.idsNote}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}><RequiredNote lang={lang}/>
   <FormSection legend={t.patient}><PatientPicker id="im-pid" lang={lang} value={patient} onChange={setPatient}/>{tried&&!uuid.test(patient)&&<FormError message={t.invalid}/>}</FormSection>
   <FormSection legend={t.number} columns={2}>
    <Field label={t.issuer} lang={lang} required error={tried&&!issuer.trim()?t.invalid:null}><input id="im-iss" value={issuer} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setIssuer(e.target.value)}/></Field>
    <Field label={t.number} lang={lang} required error={tried&&!number.trim()?t.invalid:null}><input id="im-num" value={number} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setNumber(e.target.value)}/></Field></FormSection>
   <FormActions primary={t.propose} primaryClassName={local.primaryAction} icon={<Send {...I}/>} busy={list.busy} secondary={<button type="button" className={actions.secondary} disabled={list.busy} onClick={()=>void list.load()}><RefreshCw {...I}/>{t.refresh}</button>}/></form>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!list.items?<UnreadList failure={list.failure}/>:!list.items.length?<p role="status">{t.none}</p>:<ul>{list.items.map(x=><li key={x.mappingId}>{patientName(x.patientId)} · {x.issuer} · {x.externalId} · {text(t.status,x.status)}
   <div className={styles.actions}>{x.status==="PROPOSED"&&<button type="button" className={actions.secondary} disabled={list.busy} onClick={()=>void send("patient-identifiers/"+x.mappingId+"/approve",{})}><Check {...I}/>{t.approve}</button>}
   {x.status!=="RETIRED"&&<button type="button" className={actions.secondary} disabled={list.busy} onClick={()=>void send("patient-identifiers/"+x.mappingId+"/retire",{})}><Archive {...I}/>{t.retire}</button>}</div></li>)}</ul>}</div>;
}
type Version={configId:string;version:number;status:string;content:Record<string,string|number>};
const FIELDS=["viewerUrl","dicomwebUrl","patientIdIssuer","launchSeconds","sessionSeconds","worklistUrl","worklistZone"] as const;
const NUMBERS:Record<string,[number,number]>={launchSeconds:[30,300],sessionSeconds:[60,900]};
const connection={
 en:{title:"PACS and scanner worklist connection",note:"A second person approves each change, then it applies at once. An approved version replaces all connection settings; a field left empty is off. Credentials are kept in the secret store and are never shown.",
  draft:"Save as draft",refresh:"Refresh list",approve:"Approve",retire:"Retire",none:"No version is saved: the installation settings apply.",invalid:"Check the entered values.",ok:"The server accepted the action.",denied:"Action refused: ",set:"set",missing:"not set",
  fields:{viewerUrl:"Viewer address (https)",dicomwebUrl:"DICOMweb address (https)",patientIdIssuer:"Issuer of patient numbers",launchSeconds:"Launch token, seconds (30 to 300, default 120)",sessionSeconds:"Viewer session, seconds (60 to 900, default 900)",worklistUrl:"Worklist server address (https)",worklistZone:"Time zone of the scanners (for example Africa/Douala)"},
  status:{DRAFT:"Draft",ACTIVE:"Active",RETIRED:"Retired"},credentials:{archiveToken:"Archive credential",launchKey:"Launch signing key",worklistToken:"Worklist credential"}},
 fr:{title:"Connexion au PACS et à la liste de travail du scanner",note:"Une deuxième personne approuve chaque changement, qui s'applique alors aussitôt. Une version approuvée remplace tous les réglages de connexion ; un champ vide est désactivé. Les identifiants d'accès restent dans le coffre à secrets et ne sont jamais affichés.",
  draft:"Enregistrer le brouillon",refresh:"Actualiser la liste",approve:"Approuver",retire:"Retirer",none:"Aucune version enregistrée : les réglages de l'installation s'appliquent.",invalid:"Vérifiez les valeurs saisies.",ok:"Action acceptée par le serveur.",denied:"Action refusée : ",set:"défini",missing:"non défini",
  fields:{viewerUrl:"Adresse de la visionneuse (https)",dicomwebUrl:"Adresse DICOMweb (https)",patientIdIssuer:"Émetteur des numéros de patient",launchSeconds:"Jeton d'ouverture, secondes (30 à 300, 120 par défaut)",sessionSeconds:"Session de la visionneuse, secondes (60 à 900, 900 par défaut)",worklistUrl:"Adresse du serveur de liste de travail (https)",worklistZone:"Fuseau horaire des scanners (par exemple Africa/Douala)"},
  status:{DRAFT:"Brouillon",ACTIVE:"Active",RETIRED:"Retirée"},credentials:{archiveToken:"Identifiant d'accès à l'archive",launchKey:"Clé de signature d'ouverture",worklistToken:"Identifiant d'accès à la liste de travail"}}
} as const;
/** M12-S05: the connection settings of this facility. */
export function PacsConnection({lang}:{lang:Lang}){
 const t=connection[lang],[data,setData]=useState<{items:Version[];credentials:Record<string,boolean>}|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null),[values,setValues]=useState<Record<string,string>>({}),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=async()=>{const r=await imaging<{items:Version[];credentials:Record<string,boolean>}>("GET","config/pacs-connections");
  if(!r.ok){setData(null);setFailure({status:r.status,code:r.error});return;}
  setData(r.data);setFailure(null);const active=r.data.items.find(x=>x.status==="ACTIVE");if(active)setValues(Object.fromEntries(Object.entries(active.content).map(([k,v])=>[k,String(v)])));};
 // eslint-disable-next-line react-hooks/exhaustive-deps -- saved versions are shown when the screen opens
 useEffect(()=>{void load();},[]);
 const send=async(route:string,body:Record<string,unknown>)=>{if(busy)return;setBusy(true);setNotice("");const r=await imaging<Record<string,unknown>>("POST",route,body);setBusy(false);setNotice(r.ok?t.ok:t.denied+serverMessage(r.error,lang));if(r.ok)await load();};
 const draft=()=>{const content:Record<string,string|number>={};
  for(const f of FIELDS){const v=(values[f]??"").trim(),range=NUMBERS[f];if(!v)continue;const n=Number(v);
   if(range?!Number.isInteger(n)||n<range[0]||n>range[1]:f.endsWith("Url")&&!v.startsWith("https://")){setNotice(t.invalid);return;}content[f]=range?n:v;}
  if(!Object.keys(content).length||!content.viewerUrl!==!content.dicomwebUrl||!content.worklistUrl!==!content.worklistZone){setNotice(t.invalid);return;}
  void send("config",{commandId:crypto.randomUUID(),kind:"PACS_CONNECTION",key:"default",content});};
 return <div className={styles.panel}><h2>{t.title}</h2><p>{t.note}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();draft();}}>
   <FormSection legend={t.title} columns={2}>{FIELDS.map(f=><Field key={f} label={t.fields[f]} lang={lang}><input id={"im-c-"+f} type={NUMBERS[f]?"number":f.endsWith("Url")?"url":"text"} value={values[f]??""} maxLength={500} spellCheck={false} autoComplete="off" onChange={e=>setValues({...values,[f]:e.target.value})}/></Field>)}</FormSection>
   <FormActions primary={t.draft} primaryClassName={local.primaryAction} icon={<Save {...I}/>} busy={busy} secondary={<button type="button" className={actions.secondary} disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.refresh}</button>}/></form>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!data?<UnreadList failure={failure}/>:<><ul>{Object.entries(data.credentials).map(([k,v])=><li key={k}>{text(t.credentials,k)}: {v?t.set:t.missing}</li>)}</ul>
   {!data.items.length?<p role="status">{t.none}</p>:<ul>{data.items.map(x=><li key={x.configId}>v{x.version} · {text(t.status,x.status)} · {Object.entries(x.content).map(([k,v])=>text(t.fields,k)+": "+v).join(" · ")}{" "}
    {x.status==="DRAFT"&&<button type="button" className={actions.secondary} disabled={busy} onClick={()=>void send("config/"+x.configId+"/approve",{})}><Check {...I}/>{t.approve}</button>}{" "}
    {x.status!=="RETIRED"&&<button type="button" className={actions.secondary} disabled={busy} onClick={()=>void send("config/"+x.configId+"/retire",{})}><Archive {...I}/>{t.retire}</button>}</li>)}</ul>}</>}</div>;
}
