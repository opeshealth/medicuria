"use client";
/** Medical devices and gateways (clinical area, module M36). Calls the devices service through lib/devices-and-gateways/client. Proposals are decided
 * here, and an identifier is never shown in place of a device name. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {Steps} from "../ui/Steps";
import {uuidV4} from "../../lib/uuid";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {facilityInputToIso,Badge,Button,FacilityDateTimeInput,Field as KitField,FormActions,FormError,FormSection,InFrontDialog,InFrontDisclosure,Panel,RequiredNote,SearchFilterBar,StateMessage,TabList,TabPanel,WorklistTable,useInFrontAwareConfirm,type Column} from "../dashboards/kit";
import {PatientPicker,usePatientIdentities} from "../shared-pickers/pickers";
import {personName,statusTone,word} from "../integrations/labels";
import {useStaffNames} from "../notes/use-staff-names";
import {serverMessage,refusedMessage} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {Activity,Archive,Check,Eye,Link2,LogIn,MapPin,Play,PlusCircle,Send,ShieldAlert,ShieldCheck,Unlock,Unlink,X} from "lucide-react";
import {api,gatewayKey,ref,unitRe,uuid,str,type Row} from "../../lib/devices-and-gateways/client";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import type {Screen} from "../../lib/devices-and-gateways/screens";
import styles from "./devices-and-gateways.module.css";
/** Facility time zone and format (M02 zone, M29 profile), never the browser clock. */
const when=(v:unknown)=>typeof v==="string"&&!Number.isNaN(new Date(v).getTime())?showTime(v):"—";

type Locale="en"|"fr";
type Load="loading"|"ready"|"signin"|"forbidden"|"error";
// One line under the page title: what the screen is for.
const LEADS:Record<Screen,[string,string]>={
 "M36-S01":["Devices and gateways registered at this hospital, with their state and connection.","Appareils et passerelles enregistrés dans cet hôpital, avec leur état et leur connexion."],
 "M36-S02":["Approve device models, enrol devices and match their fields to observations. A second person approves each proposal, unless the hospital settings allow the same one.","Approuver les modèles, enrôler les appareils et faire correspondre leurs champs aux observations. Une seconde personne approuve chaque proposition, sauf si les paramètres de l’hôpital permettent la même."],
 "M36-S03":["Link a device to a patient at the bedside. The link counts once a second person has checked identity and bed, unless the hospital settings allow the same one.","Associer un appareil à un patient au chevet. L’association compte dès qu’une seconde personne a vérifié l’identité et le lit, sauf si les paramètres de l’hôpital permettent la même."],
 "M36-S04":["Readings held back before they reach the chart. Release a reading to the linked patient or reject it.","Mesures retenues avant d’atteindre le dossier. Transmettez une mesure au patient associé ou refusez-la."],
 "M36-S05":["Gateway health, signing keys and the clock rules that decide when a reading is held back.","État des passerelles, clés de signature et règles d’horloge qui décident quand une mesure est retenue."]
};
const T={
 en:{language:"Language",loading:"Loading the list",signin:"Sign in with your hospital account to see this list.",signIn:"Sign in",forbidden:"Your role cannot see these records. Ask an administrator if you need them.",
  unavailable:"The list could not be loaded. Nothing was changed.",none:"Nothing has been set up here yet.",noMatch:"Nothing matches the search or the state chosen.",
  actionDenied:"Not done: ",done:"Saved.",invalid:"Check the values: references use letters, digits and . _ : / -.",
  select:"Select",state:"State",actions:"Actions",busy:"Saving",search:"Search by serial, model or location",
  device:"Device",devices:"Devices",serial:"Serial reference",model:"Model",location:"Location",firmware:"Firmware",connectivity:"Connection",lastSeen:"Last seen",
  all:"All",reason:"Reason code",relocate:"Move",newLocation:"New location reference",
  markMapped:"Mark fields as matched",activate:"Activate",quarantine:"Hold for review",release:"Release from review",retire:"Retire for good",
  confirmActivate:"Activate this device to receive clinical readings?",confirmQuarantine:"Hold this device for review? New readings will wait for a decision.",
  confirmRelease:"Release this device from review?",confirmRetire:"Retire it for good? This cannot be undone.",
  gateways:"Gateways",gateway:"Gateway",queue:"Waiting messages",
  models:"Approved device models",vendor:"Supplier reference",modelRef:"Model reference",protocol:"Protocol reference",proposeModel:"Propose model",
  approve:"Approve",reject:"Reject",retireModel:"Retire",decision:"Decision",pendingHint:"Another person than the proposer approves, unless the hospital settings allow the same one.",
  enrol:"Enrol device",credentialRef:"Credential reference (vault pointer only)",noModels:"No approved model exists. Propose and approve a model first.",
  mappings:"Field matching",source:"Source field code",observation:"Observation code",unit:"Unit (as declared, no conversion)",proposeMapping:"Propose a field match",
  mapNote:"No unit conversion or plausibility limit is applied: a reading whose unit differs from the approved match is held for review.",
  selectDevice:"Select a device",
  assocNew:"Request a patient link",patient:"Patient",startsAt:"Starts at",ends:"Ends",verifier:"Checked by",
  verify:"Confirm identity and bed",rejectAssoc:"Reject",end:"End the link",confirmEnd:"End this link between patient and device now?",
  assocNote:"The person who confirms attests the patient's identity at the bedside.",noActive:"No active device is available.",
  readings:"Device readings",status:"Status",value:"Value",deviceTime:"Device time",skew:"Clock difference (s)",why:"Why it is held",
  association:"Patient links",assocPick:"Checked patient link",note:"Review note code",releaseReading:"Release to the chart",rejectReading:"Reject reading",
  confirmRelease2:"Release this reading? It will be sent to the chart of the linked patient.",confirmReject:"Reject this reading for good?",
  releaseHint:"Readings held for a unit, field match or inactive device can only be rejected. The others need a checked patient link covering the device time.",
  register:"Register gateway",gatewayRef:"Gateway reference",reports:"Recent reports",reported:"Reported",drift:"Clock drift (s)",retry:"Retries",lastDelivery:"Last delivery",error:"Error",
  policy:"Clock and signal rules",maxSkew:"Largest clock difference (s)",stale:"Signal out of date after (s)",proposePolicy:"Propose rules",
  policyNone:"No rules are approved: the connection state is not known and every reading is held for review.",
  diagnostics:"Requested diagnostics",runDiagnostic:"Run authorized diagnostic",requested:"Requested",answerBy:"Answer due by",outcome:"Outcome",
  diagNote:"A request is not a result. A result appears here only after the gateway returns it with a valid signature.",
  confirmDiagnostic:"Ask this gateway to run a diagnostic now?",diagSent:"Diagnostic requested. No result has been received yet.",
  diagUnconfirmed:"The request was not confirmed. Select the button again to retry the same request safely.",
  stREQUESTED:"Requested, waiting for the gateway",stPICKED_UP:"Picked up by the gateway, no result yet",stOBSERVED:"Signed result received",
  stFAILED:"Gateway reported a failure",stTIMED_OUT:"Timed out, no result received",
  errKey:"This gateway has no approved signing key. Propose a key and have another person approve it first.",
  errOpen:"A diagnostic is already open for this gateway. Wait for its result or for it to time out.",
  errRole:"Your role is not authorized to run gateway diagnostics.",
  errArriving:"Your new rights are arriving. Wait a few seconds and try again.",
  keys:"Gateway signing keys",publicKey:"Ed25519 public key (base64)",proposeKey:"Propose key",
  invalidKey:"Enter the gateway's Ed25519 public key in base64 (60 characters). Never enter a private key."},
 fr:{language:"Langue",loading:"Chargement de la liste",signin:"Connectez-vous avec votre compte hospitalier pour voir cette liste.",signIn:"Se connecter",forbidden:"Votre rôle ne permet pas de voir ces enregistrements. Adressez-vous à un administrateur si nécessaire.",
  unavailable:"La liste n'a pas pu être chargée. Rien n'a été modifié.",none:"Rien n'est encore configuré ici.",noMatch:"Rien ne correspond à la recherche ou à l'état choisi.",
  actionDenied:"Non effectué : ",done:"Enregistré.",invalid:"Vérifiez les valeurs : références en lettres, chiffres et . _ : / -.",
  select:"Sélectionner",state:"État",actions:"Actions",busy:"Enregistrement",search:"Rechercher par série, modèle ou emplacement",
  device:"Appareil",devices:"Appareils",serial:"Référence de série",model:"Modèle",location:"Emplacement",firmware:"Micrologiciel",connectivity:"Connexion",lastSeen:"Dernière activité",
  all:"Tous",reason:"Code du motif",relocate:"Déplacer",newLocation:"Nouvelle référence d'emplacement",
  markMapped:"Marquer les champs comme mis en correspondance",activate:"Activer",quarantine:"Retenir pour revue",release:"Lever la retenue",retire:"Retirer définitivement",
  confirmActivate:"Activer cet appareil pour recevoir des mesures cliniques ?",confirmQuarantine:"Retenir cet appareil pour revue ? Les nouvelles mesures attendront une décision.",
  confirmRelease:"Lever la retenue de cet appareil ?",confirmRetire:"Le retirer définitivement ? Action irréversible.",
  gateways:"Passerelles",gateway:"Passerelle",queue:"Messages en attente",
  models:"Modèles d'appareils approuvés",vendor:"Référence fournisseur",modelRef:"Référence du modèle",protocol:"Référence du protocole",proposeModel:"Proposer le modèle",
  approve:"Approuver",reject:"Refuser",retireModel:"Retirer",decision:"Décision",pendingHint:"L'approbation vient d'une autre personne que le proposant, sauf si les paramètres de l'hôpital permettent la même personne.",
  enrol:"Enrôler l'appareil",credentialRef:"Référence d'identifiant (pointeur du coffre uniquement)",noModels:"Aucun modèle approuvé. Proposez et approuvez d'abord un modèle.",
  mappings:"Correspondance des champs",source:"Code du champ source",observation:"Code d'observation",unit:"Unité (déclarée, sans conversion)",proposeMapping:"Proposer une correspondance",
  mapNote:"Aucune conversion d'unité ni limite de plausibilité n'est appliquée : une mesure dont l'unité diffère de la correspondance approuvée est retenue pour revue.",
  selectDevice:"Sélectionnez un appareil",
  assocNew:"Demander une association au patient",patient:"Patient",startsAt:"Début",ends:"Fin",verifier:"Contrôlé par",
  verify:"Confirmer l'identité et le lit",rejectAssoc:"Refuser",end:"Terminer l'association",confirmEnd:"Terminer maintenant cette association entre le patient et l'appareil ?",
  assocNote:"La personne qui confirme atteste l'identité du patient au chevet.",noActive:"Aucun appareil actif disponible.",
  readings:"Mesures d'appareil",status:"État",value:"Valeur",deviceTime:"Heure de l'appareil",skew:"Écart d'horloge (s)",why:"Motif de la retenue",
  association:"Associations au patient",assocPick:"Association contrôlée",note:"Code de la note de revue",releaseReading:"Transmettre au dossier",rejectReading:"Refuser la mesure",
  confirmRelease2:"Transmettre cette mesure ? Elle sera envoyée au dossier du patient associé.",confirmReject:"Refuser définitivement cette mesure ?",
  releaseHint:"Les mesures retenues pour l'unité, la correspondance ou un appareil inactif ne peuvent qu'être refusées. Les autres exigent une association contrôlée couvrant l'heure de l'appareil.",
  register:"Enregistrer la passerelle",gatewayRef:"Référence de la passerelle",reports:"Rapports récents",reported:"Signalé",drift:"Dérive d'horloge (s)",retry:"Reprises",lastDelivery:"Dernière livraison",error:"Erreur",
  policy:"Règles d'horloge et de signal",maxSkew:"Écart d'horloge maximal (s)",stale:"Signal périmé après (s)",proposePolicy:"Proposer les règles",
  policyNone:"Aucune règle approuvée : l'état de la connexion n'est pas connu et toute mesure est retenue pour revue.",
  diagnostics:"Diagnostics demandés",runDiagnostic:"Lancer un diagnostic autorisé",requested:"Demandé",answerBy:"Réponse attendue avant",outcome:"Issue",
  diagNote:"Une demande n'est pas un résultat. Un résultat n'apparaît ici qu'après son renvoi par la passerelle avec une signature valide.",
  confirmDiagnostic:"Demander à cette passerelle de lancer un diagnostic maintenant ?",diagSent:"Diagnostic demandé. Aucun résultat n'a encore été reçu.",
  diagUnconfirmed:"La demande n'a pas été confirmée. Sélectionnez de nouveau le bouton pour renvoyer la même demande sans risque.",
  stREQUESTED:"Demandé, en attente de la passerelle",stPICKED_UP:"Pris en charge par la passerelle, pas encore de résultat",stOBSERVED:"Résultat signé reçu",
  stFAILED:"La passerelle a signalé un échec",stTIMED_OUT:"Délai dépassé, aucun résultat reçu",
  errKey:"Cette passerelle n'a pas de clé de signature approuvée. Proposez une clé et faites-la approuver par une autre personne.",
  errOpen:"Un diagnostic est déjà en cours pour cette passerelle. Attendez son résultat ou l'expiration du délai.",
  errRole:"Votre rôle n'autorise pas le diagnostic des passerelles.",
  errArriving:"Vos nouveaux droits arrivent. Attendez quelques secondes et réessayez.",
  keys:"Clés de signature de la passerelle",publicKey:"Clé publique Ed25519 (base64)",proposeKey:"Proposer la clé",
  invalidKey:"Saisissez la clé publique Ed25519 de la passerelle en base64 (60 caractères). Ne saisissez jamais une clé privée."}
} as const;
type Dict=Record<keyof (typeof T)["en"],string>;
type Shared={t:Dict;lang:Locale};

function loadState(status:number):Load{return status===401?"signin":status===403?"forbidden":"error";}
function Field({lang,label,value,onChange,type="text",required=false}:{lang:Locale;label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean}){
 if(type==="datetime-local")return <KitField lang={lang} label={label} required={required}><FacilityDateTimeInput lang={lang} required={required} value={value} onChange={onChange}/></KitField>;
 return <KitField lang={lang} label={label} required={required}><DateInput autoComplete="off" spellCheck={false} type={type}
  value={value} onChange={e=>onChange(e.target.value)}/></KitField>;
}
/** Device names come from the device list; an identifier is never shown. */
const deviceName=(rows:Row[],id:unknown)=>{const d=rows.find(x=>x.device_id===id);return d?str(d.serial_ref):"—";};
const modelName=(m:Row)=>str(m.vendor_ref)+" / "+str(m.model_ref);
/** A list that loads when the screen opens and refreshes itself. A null route reads nothing. */
function useList(route:string|null,query?:Record<string,string|number>){
 const [rows,setRows]=useState<Row[]>([]);
 const [state,setState]=useState<Load>("loading");
 const key=JSON.stringify(query??{});
 const reload=useCallback(async()=>{
  if(!route){setRows([]);setState("ready");return;}
  const r=await api<Row[]>("GET",route,{query:JSON.parse(key)});
  if(r.status===401){setState(stayOpen("ready","signin"));return;}
  if(!r.ok){setRows([]);setState(loadState(r.status));return;}
  setRows(r.data);setState("ready");
 },[route,key]);
 useEffect(()=>{void reload();},[reload]);
 useAutoRefresh(reload,!!route&&state!=="signin"&&state!=="forbidden");
 return {rows,state,reload};
}
type List=ReturnType<typeof useList>;
/** Loading, sign-in, not-permitted and failed states of a list; the rows only after a successful read. */
function Gate({list,t,lang,children}:Shared&{list:List;children:ReactNode}){
 if(list.state==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(list.state==="signin")return <StateMessage kind="login" message={t.signin} action={<a href="/login"><LogIn aria-hidden="true" className="icon-md"/> {t.signIn}</a>}/>;
 if(list.state==="forbidden")return <StateMessage kind="denied" message={t.forbidden}/>;
 if(list.state==="error")return <StateMessage kind="error" message={t.unavailable} onRetry={()=>void list.reload()} lang={lang}/>;
 return <>{children}</>;
}
function StateBadge({lang,code}:{lang:Locale;code:unknown}){return <Badge tone={statusTone(code)}>{word(lang,code)}</Badge>;}
function DataTable({caption,head,rows,render,selectedId,onSelect,idKey,nameKey,empty,t}:{caption:string;head:string[];rows:Row[];render:(r:Row)=>ReactNode[];
 selectedId?:string;onSelect?:(r:Row)=>void;idKey:string;nameKey?:string;empty?:string;t:Dict}){
 const pick:Column<Row>[]=onSelect?[{key:"select",label:t.select,render:r=><button type="button" className="button-secondary" aria-haspopup="dialog" data-record-id={str(r[idKey])}
  aria-label={nameKey?t.select+" "+str(r[nameKey]):undefined} onClick={()=>onSelect(r)}><Eye aria-hidden="true"/>{t.select}</button>}]:[];
 const columns:Column<Row>[]=[...pick,...head.map((label,i)=>({key:"c"+i,label,render:(r:Row)=>render(r)[i]}))];
 return <WorklistTable caption={caption} columns={columns} rows={rows} rowKey={r=>str(r[idKey])}
  state={rows.length?undefined:{kind:"empty",message:empty??t.none}}/>;
}
type Confirm={label:string;name:string;text?:string;danger?:boolean};
/** Runs one change, after a confirmation that names the action and the record when one is asked for. */
function useRunner(t:Dict,lang:Locale,after:()=>Promise<unknown>|void){
 // Render {bridge} inside an open InFrontDialog: its confirmations then use that dialog's bar, never a stacked modal.
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const [busy,setBusy]=useState(false);
 const [notice,setNoticeText]=useState("");
 const [failed,setFailed]=useState(false);
 const setNotice=(message:string)=>{setFailed(true);setNoticeText(message);};
 /** Counts the saves the service confirmed: a form opened in front closes on the next one. */
 const [saved,setSaved]=useState(0);
 const run=async(route:string,body:Record<string,unknown>,confirm?:Confirm)=>{
  if(busy)return false;
  if(confirm){
   const question=confirm.text?confirm.name+". "+confirm.text:(lang==="fr"?confirm.label+" : "+confirm.name+" ?":confirm.label+": "+confirm.name+"?");
   const ok=await ask({title:confirm.label,message:question,confirmLabel:confirm.label,tone:confirm.danger?"danger":"primary"});
   if(!ok)return false;
  }
  setBusy(true);setNoticeText("");
  try{
   const r=await api<Row>("POST",route,{body});
   if(!r.ok){setNotice(refusedMessage(t.actionDenied,r.error,lang));return false;}
   // Recorded once the service confirmed it; the refresh that follows can fail without turning a save into "not done".
   setFailed(false);setNoticeText(t.done);setSaved(n=>n+1);
   try{await after();}catch{/* the lists show their own read failure */}
   return true;
  }finally{setBusy(false);}
 };
 const feedback=failed?<FormError message={notice}/>:notice?<p className={styles.status} role="status" aria-live="polite">{notice}</p>:null;
 return {busy,setNotice,run,dialog,feedback,bridge,saved,failed};
}
type Runner=ReturnType<typeof useRunner>;
/** A create or propose form of a list: its button stands in the head of the list, above the rows, never under them. The form opens in front,
 * shows a refusal inside, and closes once the service confirmed the save. */
function Front({label,icon,r,lang,primary,children}:{label:string;icon:typeof Send;r:Runner;lang:Locale;primary?:boolean;children:ReactNode}){
 return <Steps of="M36"><InFrontDisclosure label={label} title={label} icon={icon} variant={primary?"primary":"secondary"} lang={lang} busy={r.busy} closeSignal={r.saved}>
  {r.failed&&r.feedback}{children}
 </InFrontDisclosure></Steps>;
}
/** Approve, reject or retire one proposal; each is confirmed by name. */
function Decision({row,route,name,r,t,retire=true}:{row:Row;route:string;name:string;r:Runner;t:Dict;retire?:boolean}){
 const decide=(decision:string,label:string,danger=false)=>void r.run(route,{decision},{label,name,danger,text:decision==="RETIRE"?t.confirmRetire:undefined});
 return <Steps of="M36"><span className={styles.actions}>
  {row.decision==="PENDING"&&<><Button icon={Check} disabled={r.busy} onClick={()=>decide("APPROVE",t.approve)}>{t.approve}</Button>
   <Button icon={X} disabled={r.busy} onClick={()=>decide("REJECT",t.reject,true)}>{t.reject}</Button></>}
  {retire&&row.decision==="APPROVED"&&<Button icon={Archive} variant="danger" disabled={r.busy} onClick={()=>decide("RETIRE",t.retireModel,true)}>{t.retireModel}</Button>}
 </span></Steps>;
}

function Fleet({t,lang}:Shared){
 const [filter,setFilter]=useState("all");
 const [query,setQuery]=useState("");
 const dev=useList("devices",{limit:100});
 const gws=useList("gateways",{limit:100});
 const [sel,setSel]=useState<Row|null>(null);
 const [reason,setReason]=useState("");
 const [loc,setLoc]=useState("");
 const r=useRunner(t,lang,dev.reload);
 useEffect(()=>{setSel(p=>dev.rows.find(x=>x.device_id===p?.device_id)??null);},[dev.rows]);
 const act=(action:string,label:string,text?:string,danger=false)=>{
  if(!sel)return;
  if(["QUARANTINE","RETIRE"].includes(action)&&!ref.test(reason)){r.setNotice(t.invalid);return;}
  if(action==="RELOCATE"&&!ref.test(loc)){r.setNotice(t.invalid);return;}
  void r.run("devices/"+sel.device_id+"/actions",{action,expectedVersion:sel.version,
   reasonCode:["QUARANTINE","RETIRE"].includes(action)?reason:null,locationRef:action==="RELOCATE"?loc:null},{label,name:str(sel.serial_ref),text,danger});
 };
 const s=sel?String(sel.state):"";
 const states=["ENROLLED","MAPPED","ACTIVE","QUARANTINED","RETIRED"];
 const needle=query.trim().toLowerCase();
 const shown=dev.rows.filter(x=>(filter==="all"||x.state===filter)&&(!needle||[x.serial_ref,x.vendor_ref,x.model_ref,x.location_ref].map(str).join(" ").toLowerCase().includes(needle)));
 return <>
  <Panel title={t.devices}>
   <Gate list={dev} t={t} lang={lang}><div className={styles.stack}>
    <SearchFilterBar query={query} onQueryChange={setQuery} placeholder={t.search} lang={lang} totalCount={dev.rows.length} filteredCount={shown.length}/>
    <TabList idPrefix="m36-device-state" label={t.state} active={filter} onChange={setFilter}
     tabs={[{key:"all",label:t.all,count:dev.rows.length},...states.map(x=>({key:x,label:word(lang,x),count:dev.rows.filter(d=>d.state===x).length,urgent:x==="QUARANTINED"&&dev.rows.some(d=>d.state===x)}))]}/>
    <TabPanel idPrefix="m36-device-state" tabKey={filter} active>
     <DataTable t={t} caption={t.devices} idKey="device_id" nameKey="serial_ref" rows={shown} selectedId={sel?String(sel.device_id):undefined} onSelect={setSel}
      empty={dev.rows.length?t.noMatch:t.none} head={[t.serial,t.model,t.location,t.state,t.connectivity,t.firmware,t.lastSeen]}
      render={x=>[str(x.serial_ref),modelName(x),str(x.location_ref),<StateBadge key="s" lang={lang} code={x.state}/>,
       word(lang,x.connectivity),str(x.firmware_ref),when(x.last_seen_at)]}/>
    </TabPanel></div></Gate>
  </Panel>
  {/* The chosen device opens in front of the list, not below it. */}
  <InFrontDialog open={sel!==null} onClose={()=>setSel(null)} lang={lang} busy={r.busy} icon={Eye}
   title={sel?str(sel.serial_ref):t.device} description={sel?<StateBadge lang={lang} code={sel.state}/>:undefined}>
  {sel&&<div className={styles.stack}>
    {r.bridge}{r.feedback}
    <Steps of="M36"><FormSection legend={t.device} columns={2}>
     <Field lang={lang} label={t.reason} value={reason} onChange={setReason}/>
     <Field lang={lang} label={t.newLocation} value={loc} onChange={setLoc}/></FormSection>
    <div className={styles.actions}>
     {s==="ENROLLED"&&<Button variant="primary" icon={Check} disabled={r.busy} onClick={()=>act("MARK_MAPPED",t.markMapped)}>{t.markMapped}</Button>}
     {s==="MAPPED"&&<Button variant="primary" icon={Play} disabled={r.busy} onClick={()=>act("ACTIVATE",t.activate,t.confirmActivate)}>{t.activate}</Button>}
     {s==="QUARANTINED"&&<Button variant="primary" icon={Unlock} disabled={r.busy} onClick={()=>act("RELEASE",t.release,t.confirmRelease)}>{t.release}</Button>}
     {s!=="RETIRED"&&<Button icon={MapPin} disabled={r.busy} onClick={()=>act("RELOCATE",t.relocate)}>{t.relocate}</Button>}
     {s==="ACTIVE"&&<Button icon={ShieldAlert} variant="danger" disabled={r.busy} onClick={()=>act("QUARANTINE",t.quarantine,t.confirmQuarantine,true)}>{t.quarantine}</Button>}
     {s!=="RETIRED"&&<Button icon={Archive} variant="danger" disabled={r.busy} onClick={()=>act("RETIRE",t.retire,t.confirmRetire,true)}>{t.retire}</Button>}
    </div></Steps>
   </div>}
  </InFrontDialog>
  {r.feedback}
  <Panel title={t.gateways}>
   <Gate list={gws} t={t} lang={lang}>
    <DataTable t={t} caption={t.gateways} idKey="gateway_id" rows={gws.rows}
     head={[t.gateway,t.location,t.state,t.connectivity,t.queue,t.reported]}
     render={x=>[str(x.gateway_ref),str(x.location_ref),<StateBadge key="s" lang={lang} code={x.status_code}/>,word(lang,x.connectivity),str(x.queue_depth),when(x.reported_at)]}/></Gate>
  </Panel>
  {r.dialog}
 </>;
}

/** Registers device models and devices, and maps what a device sends to an observation and its unit. */
function Enrolment({t,lang}:Shared){
 const models=useList("models",{limit:100});
 const devs=useList("devices",{limit:100});
 const [vendor,setVendor]=useState("");const [modelRef,setModelRef]=useState("");const [proto,setProto]=useState("");
 const [modelId,setModelId]=useState("");const [serial,setSerial]=useState("");const [loc,setLoc]=useState("");
 const [fw,setFw]=useState("");const [cred,setCred]=useState("");
 const [devId,setDevId]=useState("");const [src,setSrc]=useState("");const [obs,setObs]=useState("");const [unit,setUnit]=useState("");
 const [mapSaved,setMapSaved]=useState(0);
 const maps=useList(devId&&uuid.test(devId)?"devices/"+devId+"/mappings":null);
 const r=useRunner(t,lang,()=>Promise.all([models.reload(),devs.reload(),maps.reload()]));
 const approved=models.rows.filter(m=>m.decision==="APPROVED");
 return <>
  <Panel title={t.models} description={t.pendingHint} action={<div className="button-row" data-head-actions="">
   {/* "Enrol a device" of the drawn page opens the marked form, not the one that proposes a model. */}
   <Front label={t.proposeModel} icon={Send} r={r} lang={lang}>
  <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   if(![vendor,modelRef,proto].every(v=>ref.test(v))){r.setNotice(t.invalid);return;}
   void r.run("models",{vendorRef:vendor,modelRef,protocolRef:proto});}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.proposeModel} columns={2}><Field lang={lang} label={t.vendor} value={vendor} onChange={setVendor} required/>
    <Field lang={lang} label={t.modelRef} value={modelRef} onChange={setModelRef} required/>
    <Field lang={lang} label={t.protocol} value={proto} onChange={setProto} required/></FormSection>
   <FormActions primary={t.proposeModel} icon={<Send aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps>
   </Front>
   <span style={{display:"contents"}} data-older-form="create">{models.state==="ready"&&<Front label={t.enrol} icon={PlusCircle} r={r} lang={lang} primary>
    {!approved.length?<StateMessage kind="empty" message={t.noModels}/>:
  <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   if(!uuid.test(modelId)||!ref.test(serial)||(loc&&!ref.test(loc))||(fw&&!ref.test(fw))||(cred&&!ref.test(cred))){r.setNotice(t.invalid);return;}
   void r.run("devices",{modelId,serialRef:serial,locationRef:loc||null,firmwareRef:fw||null,credentialRef:cred||null,gatewayId:null});}}>
   <FormSection legend={t.enrol} columns={2}>
    <KitField lang={lang} label={t.model} required><select value={modelId} onChange={e=>setModelId(e.target.value)}>
     <option value="">{t.select}</option>{approved.map(m=><option key={String(m.model_id)} value={String(m.model_id)}>{modelName(m)}</option>)}</select></KitField>
    <Field lang={lang} label={t.serial} value={serial} onChange={setSerial} required/>
    <Field lang={lang} label={t.location} value={loc} onChange={setLoc}/>
    <Field lang={lang} label={t.firmware} value={fw} onChange={setFw}/>
    <Field lang={lang} label={t.credentialRef} value={cred} onChange={setCred}/></FormSection>
   <FormActions primary={t.enrol} icon={<PlusCircle aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps>}
   </Front>}</span>
  </div>}>
   <Gate list={models} t={t} lang={lang}>
    <DataTable t={t} caption={t.models} idKey="model_id" rows={models.rows} head={[t.vendor,t.modelRef,t.protocol,t.decision,t.actions]}
     render={m=>[str(m.vendor_ref),str(m.model_ref),str(m.protocol_ref),<StateBadge key="d" lang={lang} code={m.decision}/>,
      <Decision key="a" row={m} route={"models/"+m.model_id+"/decision"} name={modelName(m)} r={r} t={t}/>]}/></Gate>
  </Panel>
  <Panel title={t.mappings} description={t.mapNote}>
   <Gate list={devs} t={t} lang={lang}><div className={styles.stack}>
    <KitField lang={lang} label={t.device}><select value={devId} onChange={e=>setDevId(e.target.value)}>
     <option value="">{t.selectDevice}</option>{devs.rows.filter(d=>d.state!=="RETIRED").map(d=>
      <option key={String(d.device_id)} value={String(d.device_id)}>{str(d.serial_ref)} — {word(lang,d.state)}</option>)}</select></KitField>
    {devId&&<Gate list={maps} t={t} lang={lang}>
     <DataTable t={t} caption={t.mappings} idKey="mapping_id" rows={maps.rows} head={[t.source,t.observation,t.unit,t.decision,t.actions]}
      render={m=>[str(m.source_code),str(m.observation_code),str(m.unit),<StateBadge key="d" lang={lang} code={m.decision}/>,
       <Decision key="a" row={m} route={"mappings/"+m.mapping_id+"/decision"} name={str(m.source_code)+" → "+str(m.observation_code)} r={r} t={t}/>]}/></Gate>}
   </div></Gate>
  </Panel>
  {devId&&<Steps of="M36"><InFrontDisclosure label={t.proposeMapping} icon={Send} variant="primary" title={t.proposeMapping} description={deviceName(devs.rows,devId)} lang={lang} busy={r.busy} closeSignal={mapSaved}>
   <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   if(!ref.test(src)||!ref.test(obs)||!unitRe.test(unit)){r.setNotice(t.invalid);return;}
   void r.run("devices/"+devId+"/mappings",{sourceCode:src,observationCode:obs,unit}).then(ok=>{if(ok)setMapSaved(n=>n+1);});}}>
   <FormSection legend={t.proposeMapping+" · "+deviceName(devs.rows,devId)} columns={2}><Field lang={lang} label={t.source} value={src} onChange={setSrc} required/>
    <Field lang={lang} label={t.observation} value={obs} onChange={setObs} required/>
    <Field lang={lang} label={t.unit} value={unit} onChange={setUnit} required/></FormSection>
   {r.feedback}
   <FormActions primary={t.proposeMapping} icon={<Send aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps></InFrontDisclosure></Steps>}
  {r.feedback}
  {r.dialog}
 </>;
}

/** Links an active device to a patient and ends the link. */
function Associations({t,lang}:Shared){
 const devs=useList("devices",{limit:100,state:"ACTIVE"});
 const as=useList("associations",{limit:100});
 const all=useList("devices",{limit:100});
 const staff=useStaffNames();
 const patients=usePatientIdentities(as.rows.map(a=>str(a.patient_ref)));
 const [devId,setDevId]=useState("");const [patient,setPatient]=useState("");const [loc,setLoc]=useState("");const [start,setStart]=useState("");
 const r=useRunner(t,lang,()=>Promise.all([devs.reload(),as.reload()]));
 const noName=lang==="fr"?"Nom non disponible":"Name not available";
 const patientOf=(a:Row)=>patients[str(a.patient_ref)]?.name??noName;
 const linkName=(a:Row)=>deviceName(all.rows,a.device_id)+" · "+patientOf(a);
 const step=(a:Row,action:string,label:string,danger=false,text?:string)=>void r.run("associations/"+a.association_id+"/actions",{action},{label,name:linkName(a),danger,text});
 return <>
  {r.feedback}
  <Panel title={t.association} action={<Front label={t.assocNew} icon={Link2} r={r} lang={lang} primary>
   <Gate list={devs} t={t} lang={lang}>
    {!devs.rows.length?<StateMessage kind="empty" message={t.noActive}/>:
   <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
    const when_=start?new Date(facilityInputToIso(start)):null;
    if(!uuid.test(devId)||!uuid.test(patient)||!ref.test(loc)||!when_||Number.isNaN(when_.getTime())){r.setNotice(t.invalid);return;}
    void r.run("associations",{deviceId:devId,patientRef:patient,locationRef:loc,startsAt:when_.toISOString()});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.assocNew} columns={2} note={t.assocNote}>
     <KitField lang={lang} label={t.device} required><select value={devId} onChange={e=>setDevId(e.target.value)}>
      <option value="">{t.select}</option>{devs.rows.map(d=><option key={String(d.device_id)} value={String(d.device_id)}>{str(d.serial_ref)}</option>)}</select></KitField>
     <div className="field-wide"><PatientPicker id="m36-patient" lang={lang} value={patient} onChange={setPatient} label={t.patient}/></div>
     <Field lang={lang} label={t.location} value={loc} onChange={setLoc} required/>
     <Field lang={lang} label={t.startsAt} type="datetime-local" value={start} onChange={setStart} required/></FormSection>
    <FormActions primary={t.assocNew} icon={<Link2 aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps>}</Gate>
  </Front>}>
   <Gate list={as} t={t} lang={lang}>
    <DataTable t={t} caption={t.association} idKey="association_id" rows={as.rows} head={[t.device,t.patient,t.location,t.startsAt,t.ends,t.state,t.verifier,t.actions]}
     render={a=>[deviceName(all.rows,a.device_id),patientOf(a),str(a.location_ref),when(a.starts_at),when(a.ends_at),
      <StateBadge key="s" lang={lang} code={a.state}/>,a.verified_by?personName(staff,a.verified_by,lang):"—",
      <Steps of="M36" key="a"><span className={styles.actions}>
       {a.state==="PENDING_VERIFICATION"&&<><Button icon={ShieldCheck} disabled={r.busy} onClick={()=>step(a,"VERIFY",t.verify)}>{t.verify}</Button>
        <Button icon={X} disabled={r.busy} onClick={()=>step(a,"REJECT",t.rejectAssoc,true)}>{t.rejectAssoc}</Button></>}
       {a.state==="ACTIVE"&&<Button icon={Unlink} variant="danger" disabled={r.busy} onClick={()=>step(a,"END",t.end,true,t.confirmEnd)}>{t.end}</Button>}</span></Steps>]}/></Gate>
  </Panel>
  {r.dialog}
 </>;
}

const READING_STATES=["QUARANTINED","ACCEPTED","RELEASED","REJECTED"];
/** Readings held back (quarantine) and those already accepted, released or rejected. */
function Review({t,lang}:Shared){
 const [status,setStatus]=useState("QUARANTINED");
 const held=useList("readings",{limit:100,status:"QUARANTINED"});
 const accepted=useList("readings",{limit:100,status:"ACCEPTED"});
 const released=useList("readings",{limit:100,status:"RELEASED"});
 const rejected=useList("readings",{limit:100,status:"REJECTED"});
 const lists:Record<string,List>={QUARANTINED:held,ACCEPTED:accepted,RELEASED:released,REJECTED:rejected};
 const rd=lists[status]??held;
 const devs=useList("devices",{limit:100});
 const [sel,setSel]=useState<Row|null>(null);
 const [assocId,setAssocId]=useState("");const [note,setNote]=useState("");
 const as=useList(sel?"associations":null,sel?{limit:100,deviceId:String(sel.device_id)}:undefined);
 const r=useRunner(t,lang,async()=>{setSel(null);await Promise.all(READING_STATES.map(x=>lists[x].reload()));});
 const pick=(x:Row)=>{setSel(x);setAssocId("");};
 const readingName=(x:Row)=>deviceName(devs.rows,x.device_id)+" · "+str(x.source_code)+" · "+when(x.device_time);
 const releasable=sel&&["NO_ASSOCIATION","CLOCK_POLICY_MISSING","CLOCK_SKEW_EXCEEDED"].includes(String(sel.quarantine_reason));
 const covering=sel?as.rows.filter(a=>["ACTIVE","ENDED"].includes(String(a.state))&&a.verified_by):[];
 return <>
  <Panel title={t.readings}>
   <div className={styles.stack}>
    <TabList idPrefix="m36-reading-status" label={t.status} active={status} onChange={x=>{setStatus(x);setSel(null);}}
     tabs={READING_STATES.map(x=>({key:x,label:word(lang,x),count:lists[x].state==="ready"?lists[x].rows.length:undefined,urgent:x==="QUARANTINED"&&held.rows.length>0}))}/>
    <TabPanel idPrefix="m36-reading-status" tabKey={status} active>
     <Gate list={rd} t={t} lang={lang}>
      <DataTable t={t} caption={t.readings} idKey="reading_id" nameKey="source_code" rows={rd.rows} selectedId={sel?String(sel.reading_id):undefined} onSelect={pick}
       head={[t.device,t.source,t.value,t.deviceTime,t.skew,t.status,t.why]}
       render={x=>[deviceName(devs.rows,x.device_id),str(x.source_code),str(x.value_num)+" "+str(x.unit),when(x.device_time),str(x.clock_skew_seconds),
        <StateBadge key="s" lang={lang} code={x.status}/>,x.quarantine_reason?word(lang,x.quarantine_reason):"—"]}/></Gate>
    </TabPanel>
   </div>
  </Panel>
  {/* A held reading opens in front of the list for release or rejection. */}
  <InFrontDialog open={sel!==null&&sel.status==="QUARANTINED"} onClose={()=>setSel(null)} lang={lang} busy={r.busy} icon={ShieldCheck}
   title={sel?readingName(sel):t.readings} description={t.releaseHint}>
  {sel&&<div className={styles.stack}>
    {r.bridge}{r.feedback}
    {releasable&&as.state!=="ready"&&<Gate list={as} t={t} lang={lang}>{null}</Gate>}
    <Steps of="M36"><FormSection legend={t.readings} columns={2}>
     {releasable&&<KitField lang={lang} label={t.assocPick}><select value={assocId} onChange={e=>setAssocId(e.target.value)}>
      <option value="">{t.select}</option>{covering.map(a=><option key={String(a.association_id)} value={String(a.association_id)}>
       {str(a.location_ref)} · {when(a.starts_at)}</option>)}</select></KitField>}
     <Field lang={lang} label={t.note} value={note} onChange={setNote}/></FormSection>
    <div className={styles.actions}>
     {releasable&&<Button variant="primary" icon={Unlock} disabled={r.busy} onClick={()=>{
      if(!uuid.test(assocId)||!ref.test(note)){r.setNotice(t.invalid);return;}
      void r.run("readings/"+sel.reading_id+"/review",{decision:"RELEASE",associationId:assocId,noteCode:note},{label:t.releaseReading,name:readingName(sel),text:t.confirmRelease2});}}>{t.releaseReading}</Button>}
     <Button icon={X} variant="danger" disabled={r.busy} onClick={()=>{
      if(!ref.test(note)){r.setNotice(t.invalid);return;}
      void r.run("readings/"+sel.reading_id+"/review",{decision:"REJECT",associationId:null,noteCode:note},{label:t.rejectReading,name:readingName(sel),text:t.confirmReject,danger:true});}}>{t.rejectReading}</Button>
    </div></Steps>
   </div>}
  </InFrontDialog>
  {r.feedback}{r.dialog}
 </>;
}

const diagState:Record<string,keyof Dict>={REQUESTED:"stREQUESTED",PICKED_UP:"stPICKED_UP",OBSERVED:"stOBSERVED",FAILED:"stFAILED",TIMED_OUT:"stTIMED_OUT"};
const diagError:Record<string,keyof Dict>={gateway_key_required:"errKey",diagnostic_already_open:"errOpen",capability_denied:"errRole",workforce_grant_not_current:"errArriving"};
/** Operator request and its outcome. Mounted per gateway (key=gateway_id), so a pending command never crosses gateways. */
function DiagnosticRuns({gatewayId,gatewayName,t,lang,onClosed}:Shared&{gatewayId:string;gatewayName:string;onClosed:()=>void}){
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const runs=useList("gateways/"+gatewayId+"/diagnostics",{limit:20});
 const keys=useList("gateways/"+gatewayId+"/keys");
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [failed,setFailed]=useState(false);
 const [pending,setPending]=useState<string|null>(null);
 const [pk,setPk]=useState("");
 const k=useRunner(t,lang,keys.reload);
 const {reload}=runs;
 const open=runs.rows.some(x=>x.state==="REQUESTED"||x.state==="PICKED_UP");
 useEffect(()=>{
  if(!open)return;
  const timer=setInterval(()=>void reload(),10000);
  return ()=>{clearInterval(timer);onClosed();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open,reload]);
 /** Asks a gateway to run a diagnostic. An unconfirmed request keeps its id and is sent again without a new question, so the gateway runs it once. */
 const request=async()=>{
  if(busy)return;
  if(!pending){
   const ok=await ask({title:t.runDiagnostic,message:gatewayName+". "+t.confirmDiagnostic,confirmLabel:t.runDiagnostic,tone:"primary"});
   if(!ok)return;
  }
  const commandId=pending??uuidV4();
  setBusy(true);setNotice("");setFailed(false);setPending(commandId);
  try{
   const r=await api<Row>("POST","gateways/"+gatewayId+"/diagnostics",{commandId});
   if(!r.ok&&(r.status===0||r.status>=500)){setFailed(true);setNotice(t.diagUnconfirmed);return;}
   setPending(null);
   if(r.ok){setNotice(t.diagSent);}
   else{const m=diagError[r.error];setFailed(true);setNotice(m?t[m]:refusedMessage(t.actionDenied,r.error,lang));}
   await reload();
  }finally{setBusy(false);}
 };
 return <>
  <Panel title={t.diagnostics+" · "+gatewayName} description={t.diagNote}>
   <div className={styles.stack}>
    <Steps of="M36"><div className={styles.actions}><Button icon={Activity} disabled={busy||open} onClick={()=>void request()}>{t.runDiagnostic}</Button></div></Steps>
    {failed?<FormError message={notice}/>:notice&&<p className={styles.status} role="status" aria-live="polite">{notice}</p>}
    <Gate list={runs} t={t} lang={lang}>
     <DataTable t={t} caption={t.diagnostics} idKey="diagnostic_id" rows={runs.rows} head={[t.requested,t.outcome,t.answerBy,t.reported,t.state,t.queue,t.retry,t.drift,t.lastDelivery,t.error]}
      render={x=>{const m=diagState[str(x.state)];return [when(x.requested_at),<Badge key="s" tone={statusTone(x.state)}>{m?t[m]:word(lang,x.state)}</Badge>,
       when(x.expires_at),when(x.reported_at),x.status_code?word(lang,x.status_code):"—",str(x.queue_depth),str(x.retry_count),str(x.clock_drift_seconds),
       when(x.last_delivery_at),x.error_code?serverMessage(x.error_code,lang):"—"];}}/></Gate>
   </div>
  </Panel>
  <Panel title={t.keys+" · "+gatewayName} description={t.pendingHint} action={keys.state==="ready"?<Front label={t.proposeKey} icon={Send} r={k} lang={lang} primary>
   <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   if(!gatewayKey.test(pk)){k.setNotice(t.invalidKey);return;}
   void k.run("gateways/"+gatewayId+"/keys",{publicKey:pk});}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.proposeKey+" · "+gatewayName}><Field lang={lang} label={t.publicKey} value={pk} onChange={setPk} required/></FormSection>
   <FormActions primary={t.proposeKey} icon={<Send aria-hidden="true"/>} busy={k.busy} busyLabel={t.busy}/></form></Steps>
  </Front>:undefined}>
   <Gate list={keys} t={t} lang={lang}>
    <DataTable t={t} caption={t.keys} idKey="key_id" rows={keys.rows} head={[t.publicKey,t.decision,t.actions]}
     render={x=>[str(x.public_key),<StateBadge key="d" lang={lang} code={x.decision}/>,
      <Decision key="a" row={x} route={"gateway-keys/"+x.key_id+"/decision"} name={gatewayName} r={k} t={t}/>]}/></Gate>
  </Panel>
  {k.feedback}
  {k.dialog}{dialog}{bridge}{k.bridge}
 </>;
}

function Diagnostics({t,lang}:Shared){
 const gws=useList("gateways",{limit:100});
 const pol=useList("policy");
 const [sel,setSel]=useState<Row|null>(null);
 const reps=useList(sel?"gateways/"+sel.gateway_id+"/reports":null,sel?{limit:20}:undefined);
 const [gref,setGref]=useState("");const [gloc,setGloc]=useState("");
 const [skew,setSkew]=useState("");const [stale,setStale]=useState("");
 const r=useRunner(t,lang,()=>Promise.all([gws.reload(),pol.reload()]));
 const fault=(x:Row)=>x.error_code?serverMessage(x.error_code,lang):"—";
 return <>
  <Panel title={t.gateways} action={<Front label={t.register} icon={PlusCircle} r={r} lang={lang} primary>
  <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   if(!ref.test(gref)||!ref.test(gloc)){r.setNotice(t.invalid);return;}
   void r.run("gateways",{gatewayRef:gref,locationRef:gloc});}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.register} columns={2}><Field lang={lang} label={t.gatewayRef} value={gref} onChange={setGref} required/>
    <Field lang={lang} label={t.location} value={gloc} onChange={setGloc} required/></FormSection>
   <FormActions primary={t.register} icon={<PlusCircle aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps>
  </Front>}>
   <Gate list={gws} t={t} lang={lang}>
    <DataTable t={t} caption={t.gateways} idKey="gateway_id" nameKey="gateway_ref" rows={gws.rows} selectedId={sel?String(sel.gateway_id):undefined} onSelect={setSel}
     head={[t.gateway,t.location,t.state,t.connectivity,t.queue,t.retry,t.drift,t.lastDelivery,t.error]}
     render={x=>[str(x.gateway_ref),str(x.location_ref),<StateBadge key="s" lang={lang} code={x.status_code}/>,word(lang,x.connectivity),str(x.queue_depth),str(x.retry_count),
      str(x.clock_drift_seconds),when(x.last_delivery_at),fault(x)]}/></Gate>
  </Panel>
  {/* The chosen gateway (reports, diagnostics and keys) opens in front of the list, not below it. */}
  <InFrontDialog open={sel!==null} onClose={()=>setSel(null)} lang={lang} size="wide" icon={Activity} initialFocus="close"
   title={sel?t.gateway+": "+str(sel.gateway_ref):t.gateways} description={sel?str(sel.location_ref):undefined}>
  {sel&&<Panel title={t.reports+" · "+str(sel.gateway_ref)}>
   <Gate list={reps} t={t} lang={lang}>
    <DataTable t={t} caption={t.reports} idKey="report_id" rows={reps.rows} head={[t.reported,t.state,t.queue,t.retry,t.drift,t.error]}
     render={x=>[when(x.reported_at),<StateBadge key="s" lang={lang} code={x.status_code}/>,str(x.queue_depth),str(x.retry_count),str(x.clock_drift_seconds),fault(x)]}/></Gate>
  </Panel>}
  {sel&&<DiagnosticRuns key={String(sel.gateway_id)} gatewayId={String(sel.gateway_id)} gatewayName={str(sel.gateway_ref)} t={t} lang={lang}
   onClosed={()=>{void gws.reload();void reps.reload();}}/>}
  </InFrontDialog>
  <Panel title={t.policy} description={t.pendingHint} action={pol.state==="ready"?<Front label={t.proposePolicy} icon={Send} r={r} lang={lang}>
   <Steps of="M36"><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
   const a=Number(skew),b=Number(stale);
   if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>86400||b<1||b>604800){r.setNotice(t.invalid);return;}
   void r.run("policy",{maxClockSkewSeconds:a,heartbeatStaleSeconds:b});}}>
   <FormSection legend={t.proposePolicy} columns={2}><Field lang={lang} label={t.maxSkew} type="number" value={skew} onChange={setSkew} required/>
    <Field lang={lang} label={t.stale} type="number" value={stale} onChange={setStale} required/></FormSection>
   <FormActions primary={t.proposePolicy} icon={<Send aria-hidden="true"/>} busy={r.busy} busyLabel={t.busy}/></form></Steps>
  </Front>:undefined}>
   <Gate list={pol} t={t} lang={lang}><div className={styles.stack}>
    {!pol.rows.some(p=>p.decision==="APPROVED")&&<p className={styles.note} role="status">{t.policyNone}</p>}
    <DataTable t={t} caption={t.policy} idKey="policy_id" rows={pol.rows} head={[t.maxSkew,t.stale,t.decision,t.actions]}
     render={p=>[str(p.max_clock_skew_seconds),str(p.heartbeat_stale_seconds),<StateBadge key="d" lang={lang} code={p.decision}/>,
      <Decision key="a" row={p} route={"policy/"+p.policy_id+"/decision"} name={t.policy} r={r} t={t} retire={false}/>]}/>
   </div></Gate>
  </Panel>
  {r.feedback}
  {r.dialog}
 </>;
}

export function M36Workbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t:Dict=T[lang];
 return <section className={styles.page} lang={lang} aria-labelledby="m36-heading" data-module-id="M36" data-screen-id={screen}>
  <div className={styles.head}>
   <div><h1 id="m36-heading">{screenLabel(screen,lang)}</h1><p className={styles.lead}>{LEADS[screen][lang==="fr"?1:0]}</p></div>
   <OutsideShell><select value={lang} aria-label={t.language} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></OutsideShell>
  </div>
  {screen==="M36-S01"&&<Fleet t={t} lang={lang}/>}
  {screen==="M36-S02"&&<Enrolment t={t} lang={lang}/>}
  {screen==="M36-S03"&&<Associations t={t} lang={lang}/>}
  {screen==="M36-S04"&&<Review t={t} lang={lang}/>}
  {screen==="M36-S05"&&<Diagnostics t={t} lang={lang}/>}
 </section>;
}
