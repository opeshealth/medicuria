"use client";
/**
 * Two pages of the owner's laboratory drawing (6-laboratory.html, 17 December 2026):
 * Analyser results (results sent by the machines, checked one by one before they enter the record) and Sent out tests (tests sent to outside
 * laboratories). Each keeps its drawn place, tabs, columns and buttons, and no row is made up: a list that could not be read says so.
 * Machine messages without a known sample come from GET analyser-messages (matched or rejected by a person). Analyser results waiting for review are read from GET results/submissions (wired 19 Dec);
 * Sent out tests read and write the send-out record and the outside laboratory register (V620: GET/POST sendouts, outside-labs; 19 Dec).
 */
import {shownPatientNumber} from "../../../lib/registry/patient-number.mjs";
import {PhoneInput} from "../../ui/PhoneInput";
import {DateInput} from "../../ui/DateInput";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Check,CheckCheck,Eye,FileInput,Filter,Link2,List,Plus,Printer,RefreshCw,Truck,X} from "lucide-react";
import {DualPreview,type PreviewContent} from "../../drawn-support/DualPreview";
import {useCurrencyCode} from "../../../lib/facility-currency";
import {AMOUNT_WORDS,typedMajor} from "../../../lib/typed-amount";
import {TaskLink,useLab,useLabList,usePatientLabel,useTestNames,s as str,when,type Row,whenDay} from "../lab-kit";
import {plainCode} from "../lab-text";
import {dispatchBatch} from "../../../lib/lab/row-words";
import {facilityDayOf,useFacilityProfile} from "../../../lib/facility-profile";
import {criticalGap} from "../../../lib/lab/critical-check.mjs";
import {DrawnTable,EmptyLine,ReadLine,readLabSettings} from "../lab-drawn-bits";
import {NotConnected} from "./NotConnected";
import {useKeepFocus} from "./use-keep-focus";
import {staffName} from "../../notes/use-staff-names";
import {useStaffNames} from "../lab-kit";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {pages as css,f} from "../lab-classes";
import {useLabRights} from "./LabViewer";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {LabPrintTable} from "../LabPrintTable";

const WORDS={
 en:{later:"Not available yet",
  anNone:"The laboratory service does not list analyser results waiting for review. A result from a machine reaches the patient record only through the service.",
  anCols:["Received","Analyser","Sample","Patient","Values","Machine note","State"],anEmpty:"No analyser result is waiting for review.",anFailed:"The analyser results could not be read. This does not mean there are none.",anLabel:"Analyser results",review:"Review",log:"Connection log",printList:"Print worklist of analyser results",
  soTabs:["All","To send","Sent","Result received","Reviewed"],soCols:["N°","Patient","Test","Outside laboratory","Result due","State"],soLabel:"Tests sent to outside laboratories",
  soNone:"The laboratory service has no record of tests sent to outside laboratories.",soNew:"New send-out",soFailed:"The send-outs could not be read. This does not mean there are none.",soEmpty:"No send-out in this list.",labsFailed:"The outside laboratories could not be read.",labsEmpty:"No outside laboratory is registered yet. Add one.",labsSecond:"Another person approves each new laboratory before it is used.",labsAlone:"The person who adds a laboratory may also approve it.",
  labsTitle:"Outside laboratories",labsCols:["Name","Does","Telephone"],labsNone:"The laboratory service keeps no list of the hospital's outside laboratories.",labsAdd:"Add a laboratory",logCols:["Time","Analyser","Message"],steps:"Steps for one result (not connected)",logNone:"The laboratory service does not keep a log of analyser connections."},
 fr:{later:"Pas encore disponible",
  anNone:"Le service du laboratoire ne liste pas les résultats d’automate à vérifier. Un résultat d’appareil n’entre dans le dossier du patient que par le service.",
  anCols:["Reçu","Automate","Échantillon","Patient","Valeurs","Note de l’appareil","État"],anEmpty:"Aucun résultat d’automate n’attend de vérification.",anFailed:"Les résultats des automates n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas.",anLabel:"Résultats des automates",review:"Vérifier",log:"Journal de connexion",printList:"Imprimer la liste des résultats d’automate",
  soTabs:["Toutes","À envoyer","Envoyées","Résultat reçu","Vérifiées"],soCols:["N°","Patient","Analyse","Laboratoire extérieur","Résultat attendu","État"],soLabel:"Analyses envoyées à des laboratoires extérieurs",
  soNone:"Le service du laboratoire n’a aucun enregistrement des analyses envoyées à l’extérieur.",soNew:"Nouvel envoi",soFailed:"Les envois n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas.",soEmpty:"Aucun envoi dans cette liste.",labsFailed:"Les laboratoires extérieurs n’ont pas pu être lus.",labsEmpty:"Aucun laboratoire extérieur enregistré. Ajoutez-en un.",labsSecond:"Une autre personne approuve chaque nouveau laboratoire avant son utilisation.",labsAlone:"La personne qui ajoute un laboratoire peut aussi l’approuver.",
  labsTitle:"Laboratoires extérieurs",labsCols:["Nom","Fait","Téléphone"],labsNone:"Le service du laboratoire ne tient aucune liste des laboratoires extérieurs de l’hôpital.",labsAdd:"Ajouter un laboratoire",logCols:["Heure","Automate","Message"],steps:"Étapes pour un résultat (non connecté)",logNone:"Le service du laboratoire ne tient pas de journal des connexions des automates."},
};


type Field={id:string;en:string;fr:string;kind?:"text"|"select"|"date"|"number"|"tel"|"file";options?:[string,string][]};
/** A drawn dialog or form (6-laboratory.html MP.box / MP.form) shown in its place with its fields; it saves nothing: the save button is
 * disabled and the "Not available yet" panel says why. */
function DrawnDialog({lang,title,fields,save,why,onClose,children,extra}:{lang:"en"|"fr";title:string;fields?:Field[];save?:string;why:string;onClose:()=>void;children?:ReactNode;extra?:ReactNode}){
 const id="lab-dlg-"+title.replace(/\W+/g,"-").toLowerCase();
 const box=useRef<HTMLDivElement>(null);useKeepFocus(true,box,onClose);
 return <div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div ref={box} className={f.box} role="dialog" aria-modal="true" aria-labelledby={id}>
  <button type="button" className={f.close} aria-label={lang==="fr"?"Fermer":"Close"} onClick={onClose} autoFocus><X aria-hidden="true"/></button>
  <h3 id={id}>{title}</h3>{children}
  {fields?.map(x=><div key={x.id} className={f.f}><label htmlFor={id+x.id}>{lang==="fr"?x.fr:x.en}</label>
   {x.kind==="select"?<select id={id+x.id} className={f.in} disabled><option value="">—</option>{x.options?.map(o=><option key={o[0]}>{lang==="fr"?o[1]:o[0]}</option>)}</select>
    :<DateInput id={id+x.id} className={f.in} type={x.kind??"text"} disabled/>}</div>)}
  {why&&<NotConnected lang={lang} title={title} reason={why}/>}
  {save&&<div className={f.acts}><button type="button" className={css.chip+" "+css.chipPrimary} disabled>{save}</button>
   <button type="button" className={css.chip} onClick={onClose}>{lang==="fr"?"Annuler":"Cancel"}</button></div>}
  {extra&&<div className={f.acts}>{extra}</div>}
 </div></div>;
}

const E=(en:string,fr:string):[string,string]=>[en,fr];
type Dlg={title:[string,string];fields?:Field[];save?:[string,string];table?:[string,string][];kv?:[string,string][];acts?:[string,string,ReactNode][]};
/** Every drawn analyser-result step (6-laboratory.html anOpen, anAccept, anReject, anRerun, anMatch). */
const AN_DLG:Record<string,Dlg>={
 review:{title:E("Analyser result","Résultat d’automate"),table:[E("Test","Analyse"),E("Value","Valeur"),E("Unit","Unité"),E("Reference","Référence"),E("Flag","Signal"),E("Previous","Précédent")],
  acts:[["Match to a sample","Rattacher à un échantillon",<Link2 key="i" aria-hidden="true"/>],["Accept into the result","Accepter dans le résultat",<Check key="i" aria-hidden="true"/>],["Run again","Repasser",<RefreshCw key="i" aria-hidden="true"/>],["Reject","Rejeter",<X key="i" aria-hidden="true"/>]]},
 accept:{title:E("Accept the analyser result","Accepter le résultat de l’automate"),save:E("Accept","Accepter"),fields:[{id:"c",en:"Comment",fr:"Commentaire"},{id:"crit",en:"Critical value: who was told",fr:"Valeur critique : qui a été prévenu"}]},
 reject:{title:E("Reject the analyser result","Rejeter le résultat"),save:E("Reject","Rejeter"),fields:[{id:"why",en:"Reason",fr:"Motif",kind:"select",options:[E("Instrument flag","Signal de l’appareil"),E("Wrong sample","Mauvais échantillon"),E("Failed quality control","Contrôle qualité échoué"),E("Duplicate message","Message en double")]}]},
 rerun:{title:E("Run again","Repasser"),save:E("Ask the analyser to run again","Demander la repasse")},
 match:{title:E("Match to a sample","Rattacher à un échantillon"),save:E("Match","Rattacher"),fields:[{id:"s",en:"Sample",fr:"Échantillon",kind:"select"},{id:"why",en:"How you checked",fr:"Comment vérifié"}]},
};
/** Every drawn send-out step (soOpen, soSend, soRes, soRev, soCancel). */
const SO_DLG:Record<string,Dlg>={
 open:{title:E("Send-out","Envoi"),kv:[E("Patient","Patient"),E("Test","Examen"),E("Outside laboratory","Laboratoire extérieur"),E("Reason","Motif"),E("Result due","Résultat prévu"),E("State","État"),E("Result","Résultat"),E("Requested by","Demandé par")]},
 courier:{title:E("Hand to courier","Remettre au coursier"),save:E("Record departure","Enregistrer le départ"),fields:[{id:"who",en:"Courier name",fr:"Nom du coursier"},{id:"temp",en:"Transport temperature",fr:"Température de transport",kind:"select",options:[E("2–8 °C","2–8 °C"),E("Room temperature","Température ambiante"),E("Frozen","Congelé")]},{id:"n",en:"Number of tubes or containers",fr:"Nombre de tubes",kind:"number"}]},
 result:{title:E("Record the outside result","Saisir le résultat extérieur"),save:E("Save","Enregistrer"),fields:[{id:"res",en:"Result as written on their report",fr:"Résultat tel qu’écrit"},{id:"ref",en:"Their report number",fr:"Numéro de leur rapport"},{id:"file",en:"Scan of their report",fr:"Numérisation du rapport",kind:"file"}]},
 review:{title:E("Review and attach to the record","Vérifier et joindre au dossier"),save:E("Attach to the record","Joindre au dossier"),fields:[{id:"ok",en:"Report matches the patient and the request",fr:"Rapport conforme au patient et à la demande",kind:"select",options:[E("Yes","Oui"),E("No","Non")]},{id:"c",en:"Comment for the doctor",fr:"Commentaire pour le médecin"}]},
 cancel:{title:E("Cancel send-out","Annuler l’envoi"),save:E("Cancel it","Annuler l’envoi"),fields:[{id:"why",en:"Reason",fr:"Motif"}]},
};
/** The three drawn papers (anList, soForm, soMan): letterhead and columns, no rows until the service serves them. */
function paper(kind:string,lang:"en"|"fr",why:string):PreviewContent{
 const fr=lang==="fr";
 const P:Record<string,[string,string,[string,string][]]>={
  an:["ANALYSER RESULTS RECEIVED","RÉSULTATS REÇUS DES AUTOMATES",[E("N°","N°"),E("Sample","Échantillon"),E("Patient","Patient"),E("Values","Valeurs")]],
  form:["OUTSIDE LABORATORY REQUEST","DEMANDE D’EXAMEN À UN LABORATOIRE EXTÉRIEUR",[E("N°","N°"),E("Patient","Patient"),E("Test","Examen"),E("Reason","Motif"),E("Temperature","Température")]],
  report:["OUTSIDE LABORATORY RESULT","RÉSULTAT D’UN LABORATOIRE EXTÉRIEUR",[E("Patient","Patient"),E("Test","Examen"),E("Performed by","Réalisé par"),E("Result","Résultat"),E("Reviewed by","Vérifié par")]],
  manifest:["SPECIMEN DISPATCH LIST","BORDEREAU D’ENVOI D’ÉCHANTILLONS",[E("N°","N°"),E("Patient","Patient"),E("Test","Examen"),E("Reason","Motif"),E("Temperature","Température")]],
 };
 const [en,frT,cols]=P[kind]!;
 return {title:fr?frT:en,warning:(fr?"Pas encore disponible : ":"Not available yet: ")+why,table:{columns:cols.map(c=>fr?c[1]:c[0]),rows:[]}};
}
/** Patient names for the printed papers of a whole list: the same registry read as the rows; empty while a record has no patient. */
function usePaperNames(list:Row[],lang:"en"|"fr"){
 const who=usePatientIdentities([...new Set(list.map(r=>str(r.patientId).toLowerCase()).filter(Boolean))]);
 return (id:unknown)=>str(id)?patientLabel(who[str(id).toLowerCase()],lang):"";
}

/** One analyser result waiting for review; Review opens the drawn analyser-result dialog (Accept / Run again / Reject), which records the
 * verification through POST results/{id}/verifications (VERIFIED, or RETURNED with the reason). The database refuses a verifier who entered it. */
function AnalyserRow({r,lang,review,onReview}:{r:Row;lang:"en"|"fr";review:string;onReview:(r:Row)=>void}){
 const who=usePatientLabel(r.patientId);
 const value=str(r.valueKind)==="QUANTITY"?[str(r.valueNumeric),str(r.unit)].filter(Boolean).join(" "):str(r.valueText);
 return <tr>
  <td>{when(r.enteredAt)}</td><td>{str(r.sourceSystem)||"—"}</td><td><b>{str(r.accessionNo)||"—"}</b></td><td>{who||"—"}</td>
  <td>{plainCode(str(r.analyteCode),lang)}: {value||"—"}</td><td>{[str(r.machineNote),str(r.interpretation)&&str(r.interpretation)!=="NOT_EVALUATED"?plainCode(str(r.interpretation),lang):""].filter(Boolean).join(" · ")||"—"}</td>
  <td>{lang==="fr"?"À vérifier":"To review"}</td>
  <td><button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>onReview(r)}><Eye aria-hidden="true"/>{review}</button></td>
 </tr>;
}

/** The connection log (GET analyser-connections): what arrived, never a claim that a machine is connected. */
function ConnectionLog({lang,label,head}:{lang:"en"|"fr";label:string;head:string[]}){
 const fr=lang==="fr",log=useLabList("analyser-connections","log");
 return <DrawnTable label={label} head={head} note={!log.rows?<ReadLine inside failed={log.failed} reload={()=>void log.load()} words={fr?"Le journal n’a pas pu être lu.":"The log could not be read."}/>
   :!log.rows.length&&<EmptyLine inside>{fr?"Aucun message reçu.":"No message received."}</EmptyLine>}>{(log.rows??[]).map((r,n)=><tr key={n}><td>{when(r.receivedAt)}</td><td>{str(r.sourceSystem)}</td>
   <td>{r.outcome==="WAITING"?(fr?"Résultat reçu, échantillon inconnu":"Result received, sample unknown"):fr?"Résultat reçu":"Result received"}{str(r.accessionNo)?" · "+str(r.accessionNo):""}{str(r.machineNote)?" · "+str(r.machineNote):""}</td></tr>)}</DrawnTable>;
}
/** Machine messages whose sample number the laboratory does not know (GET analyser-messages): matched by a person who says how they checked. */
function UnmatchedMessages({lang,onMatched}:{lang:"en"|"fr";onMatched:()=>void}){
 const fr=lang==="fr",i=fr?1:0,{post,busy,t:lt,notSavedText}=useLab(),list=useLabList("analyser-messages","messages"),may=useLabRights();
 const [cur,setCur]=useState<Row|null>(null),[sample,setSample]=useState(""),[how,setHow]=useState(""),[err,setErr]=useState("");
 // A message that belongs to no sample is rejected with a reason, never deleted.
 const [rejecting,setRejecting]=useState(false),[why,setWhy]=useState("");
 const waiting=(list.rows??[]).filter(r=>r.status==="WAITING");
 const save=async()=>{
  if(!cur)return;
  if(rejecting){
   if(!why){setErr(fr?"Choisissez un motif.":"Choose a reason.");return;}
   if(await post("analyser-messages/"+str(cur.messageId)+"/reject",{reasonCode:why})){setCur(null);void list.load();}else setErr(notSavedText());
   return;
  }
  if(!sample.trim()||how.trim().length<3){setErr(fr?"Indiquez l’échantillon et comment vous avez vérifié.":"Give the sample and how you checked.");return;}
  if(await post("analyser-messages/"+str(cur.messageId)+"/match",{accessionNo:sample.trim(),checkedHow:how.trim()})){setCur(null);void list.load();onMatched();}else setErr(notSavedText());
 };
 // Not read is said: a result without its sample may be waiting here.
 if(!list.rows&&list.failed)return <ReadLine failed reload={()=>void list.load()} words={fr?"Les résultats d’automate sans échantillon n’ont pas pu être lus. Il peut y en avoir.":"The analyser results without a sample could not be read. There may be some."}/>;
 if(!waiting.length)return null;
 return <><DrawnTable label={fr?"Résultats sans échantillon":"Unmatched results"} head={fr?["Reçu","Automate","Échantillon","Valeurs","Note","État",""]:["Received","Analyser","Sample","Values","Machine note","State",""]}>{waiting.map(r=><tr key={str(r.messageId)}>
   <td>{when(r.receivedAt)}</td><td>{str(r.sourceSystem)}</td><td><b>{str(r.accessionNo)}</b></td><td>{plainCode(str(r.analyteCode),lang)}: {[str(r.value),str(r.unit)].filter(Boolean).join(" ")}</td><td>{str(r.machineNote)||"—"}</td>
   <td><span className={css.pill+" "+css.warn}>{fr?"Non rattaché":"Unmatched"}</span></td>
   <td>{may("lab:result_enter")&&<><button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>{setCur(r);setRejecting(false);setSample("");setHow("");setErr("");}}><Link2 aria-hidden="true"/>{AN_DLG.match!.title[i]}</button>
    <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>{setCur(r);setRejecting(true);setWhy("");setErr("");}}><X aria-hidden="true"/>{AN_DLG.reject!.save![i]}</button></>}</td></tr>)}</DrawnTable>
  {cur&&rejecting&&<LiveDialog lang={lang} title={AN_DLG.reject!.title[i]} save={AN_DLG.reject!.save![i]} busy={busy} onSave={()=>void save()} onClose={()=>setCur(null)}>
   <Fld id="an-mr" label={fr?"Motif":"Reason"}><select id="an-mr" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{AN_DLG.reject!.fields![0]!.options!.map(o=><option key={o[0]} value={o[0].toUpperCase().replace(/ /g,"_")}>{o[i]}</option>)}</select></Fld>
   {err&&<p role="alert">{err}</p>}</LiveDialog>}
  {cur&&!rejecting&&<LiveDialog lang={lang} title={AN_DLG.match!.title[i]} save={AN_DLG.match!.save![i]} busy={busy} onSave={()=>void save()} onClose={()=>setCur(null)}>
   <Fld id="an-ms" label={fr?"Échantillon":"Sample"}><input id="an-ms" className={f.in} maxLength={64} autoComplete="off" value={sample} onChange={e=>setSample(e.target.value)}/></Fld>
   <Fld id="an-mh" label={fr?"Comment vérifié":"How you checked"}><input id="an-mh" className={f.in} maxLength={300} value={how} onChange={e=>setHow(e.target.value)}/></Fld>
   <p>{fr?"Le résultat attend ensuite la validation.":"The result then waits for validation."}</p>
   {err&&<p role="alert">{err}</p>}</LiveDialog>}</>;
}

/** Results received from analysers that wait for a person to verify them. */
export function AnalyserResults(){
 const {lang}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];
 const [log,setLog]=useState(false);
 // GET results/submissions (M11): inbound analyser results still ENTERED, waiting for a person to verify them.
 const list=useLabList("results/submissions","submissions");
 const {post,busy,t:lt,notSavedText}=useLab();const may=useLabRights();const i=l==="fr"?1:0;const nameOf=usePaperNames(list.rows??[],l);
 const [cur,setCur]=useState<Row|null>(null),[mode,setMode]=useState<""|"accept"|"reject"|"rerun">(""),[af,setAf]=useState({c:"",why:"",crit:""}),[err,setErr]=useState("");
 const valueOf=(r:Row)=>str(r.valueKind)==="QUANTITY"?[str(r.valueNumeric),str(r.unit)].filter(Boolean).join(" "):str(r.valueText);
 const closeAn=()=>{setCur(null);setMode("");setErr("");setAf({c:"",why:"",crit:""});};
 const decide=async()=>{
  if(!cur)return;
  const why=AN_DLG.reject!.fields![0]!.options!.find(o=>o[0]===af.why);
  if(mode!=="accept"&&mode!=="rerun"&&!why){setErr(i?"Choisissez un motif.":"Choose a reason.");return;}
  const note=mode==="accept"?af.c.trim():mode==="rerun"?((i?"Repasser":"Run again")+(af.c.trim()?" : "+af.c.trim():"")):(why![0]+(af.c.trim()?" : "+af.c.trim():""));
  // Accept only puts the value into the result; another person validates it on the Results page (V1167). Reject and run again send it back.
  const critical=str(cur.interpretation).startsWith("CRITICAL");
  if(mode==="accept"&&critical&&af.crit.trim().length<2){setErr(i?"Une valeur critique exige le nom de la personne prévenue.":"A critical value needs the name of the person told.");return;}
  const body:Record<string,unknown>={...(mode==="accept"?(critical?{criticalToldTo:af.crit.trim()}:{}):{decision:"RETURNED"}),...(note?{note:note.slice(0,300)}:{})};
  if(await post("results/"+str(cur.resultId)+(mode==="accept"?"/accept":"/verifications"),body)){closeAn();void list.load();}
  else setErr(notSavedText());
 };
 /** The rows of the page on paper: a critical value in red, one outside its range marked. */
 const anRows=(list.rows??[]).map((r,n)=>{const v=str(r.interpretation),critical=v.startsWith("CRITICAL"),off=critical||v==="OUTSIDE_REFERENCE"||v==="HIGH"||v==="LOW";
  return [String(n+1),str(r.accessionNo)||"—",nameOf(r.patientId)||"—",{text:plainCode(str(r.analyteCode),l)+": "+(valueOf(r)||"—"),...(off?{note:plainCode(v,l)}:{}),...(critical?{tone:"critical" as const}:{alert:off})}];});
 return <div className={css.page}>
  {cur&&!mode&&<LiveDialog lang={l} title={AN_DLG.review!.title[i]+" · "+(str(cur.sourceSystem)||"—")} busy={busy} onClose={closeAn}>
   <DrawnTable label={AN_DLG.review!.title[i]} head={AN_DLG.review!.table!.map(x=>x[i])}><tr><td>{plainCode(str(cur.analyteCode),l)}</td><td>{valueOf(cur)||"—"}</td><td>{str(cur.unit)||"—"}</td><td>{str(cur.referenceLower)||str(cur.referenceUpper)?(str(cur.referenceLower)||"…")+"–"+(str(cur.referenceUpper)||"…"):"—"}</td>
    <td>{str(cur.interpretation)&&str(cur.interpretation)!=="NOT_EVALUATED"?plainCode(str(cur.interpretation),l):"—"}</td><td>{str(cur.previousValueNumeric)||str(cur.previousValueText)?[str(cur.previousValueNumeric)||str(cur.previousValueText),str(cur.previousUnit)].filter(Boolean).join(" "):"—"}</td></tr></DrawnTable>
   {/* No critical limit was compared with this value: the person who accepts it is told. */}
   {criticalGap(cur,l,true)&&<p role="note">{criticalGap(cur,l,true)!.words}</p>}
   <div className={f.acts}>
    {/* Drawn: only a result without a sample offers this. The service matches by sample number before a result is listed here. */}
    {!str(cur.accessionNo)&&<TaskLink screen="M11-S07" icon={Link2}>{AN_DLG.review!.acts![0]![i]}</TaskLink>}
    {(may("lab:result_enter")||may("lab:verify"))&&<button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>setMode("accept")}><Check aria-hidden="true"/>{AN_DLG.review!.acts![1]![i]}</button>}
    {may("lab:verify")&&<><button type="button" className={css.chip} disabled={busy} onClick={()=>setMode("rerun")}><RefreshCw aria-hidden="true"/>{AN_DLG.review!.acts![2]![i]}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setMode("reject")}><X aria-hidden="true"/>{AN_DLG.review!.acts![3]![i]}</button></>}
   </div>
  </LiveDialog>}
  {cur&&mode&&<LiveDialog lang={l} title={AN_DLG[mode]!.title[i]} save={AN_DLG[mode]!.save![i]} busy={busy} onSave={()=>void decide()} onClose={()=>{setMode("");setErr("");}}>
   {mode==="reject"&&<Fld id="an-why" label={i?"Motif":"Reason"}><select id="an-why" className={f.in} value={af.why} onChange={e=>setAf({...af,why:e.target.value})}><option value="">—</option>{AN_DLG.reject!.fields![0]!.options!.map(o=><option key={o[0]} value={o[0]}>{o[i]}</option>)}</select></Fld>}
   <Fld id="an-c" label={i?"Commentaire":"Comment"}><input id="an-c" className={f.in} maxLength={250} value={af.c} onChange={e=>setAf({...af,c:e.target.value})}/></Fld>
   {mode==="accept"&&str(cur.interpretation).startsWith("CRITICAL")&&<Fld id="an-crit" label={AN_DLG.accept!.fields![1]![i?"fr":"en"]}><input id="an-crit" className={f.in} maxLength={200} value={af.crit} onChange={e=>setAf({...af,crit:e.target.value})}/></Fld>}
   {mode==="accept"&&<p>{i?"Il attend ensuite la validation.":"It then waits for validation."}</p>}
   {err&&<p role="alert">{err}</p>}
  </LiveDialog>}
  {log&&<DrawnDialog lang={l} title={w.log} why="" onClose={()=>setLog(false)}><ConnectionLog lang={l} label={w.log} head={w.logCols}/></DrawnDialog>}
  <DrawnTable label={w.anLabel} head={[...w.anCols,<span key="a" className="visually-hidden">{w.review}</span>]} note={!list.rows?<ReadLine inside failed={list.failed} reload={()=>void list.load()} words={w.anFailed}/>:!list.rows.length&&<EmptyLine inside>{w.anEmpty}</EmptyLine>}>{(list.rows??[]).map(r=><AnalyserRow key={str(r.resultId)} r={r} lang={l} review={w.review} onReview={x=>{setCur(x);setMode("");}}/>)}</DrawnTable>
  <UnmatchedMessages lang={l} onMatched={()=>void list.load()}/>
  {/* Drawn order: the table, then Connection log and Print worklist under it. */}
  <div className={css.bar}>
   <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setLog(true)}><List aria-hidden="true"/>{w.log}</button>
   <LabPrintTable title={paper("an",l,"").title} head={paper("an",l,"").table!.columns} rows={anRows}/>
  </div>
 </div>;
}

const SO_STATUS=["","TO_SEND","SENT","RESULT_RECEIVED","REVIEWED"] as const;
const SO_WORD:Record<string,[string,string]>={TO_SEND:["To send","À envoyer"],SENT:["Sent","Envoyée"],RESULT_RECEIVED:["Result received","Résultat reçu"],REVIEWED:["Reviewed","Vérifiée"],CANCELLED:["Cancelled","Annulée"],
 PROPOSED:["Awaiting approval","En attente d’approbation"],ACTIVE:["Approved","Approuvé"],INACTIVE:["No longer used","Plus utilisé"]};
const SO_REASONS:[string,string,string][]=[["NOT_DONE_ON_SITE","Not done on site","Non réalisé sur place"],["ANALYZER_OUT_OF_SERVICE","Analyser out of service","Automate hors service"],["CONFIRMATION","Confirmation","Confirmation"],["DOCTOR_ASKED","Doctor asked","Demandé par le médecin"]];
const SO_TEMPS:[string,string,string][]=[["COLD_2_8","2–8 °C","2–8 °C"],["ROOM","Room temperature","Température ambiante"],["FROZEN","Frozen","Congelé"]];
const pick=(list:[string,string,string][],code:unknown,i:number)=>list.find(x=>x[0]===str(code))?.[i+1]??(str(code)||"—");
const lastEvent=(r:Row,kind:string)=>(Array.isArray(r.events)?r.events as Row[]:[]).filter(e=>e.eventKind===kind).at(-1);

/** The drawn pill colour of each send-out state: work still to do is amber, reviewed is green, on its way or cancelled has no colour. */
const SO_TONE:Record<string,string>={TO_SEND:css.warn,RESULT_RECEIVED:css.warn,REVIEWED:css.ok};
/** The drawn next step of a send-out, offered on its own row. */
const SO_NEXT:Record<string,{dlg:string;/** The right the service asks for this step. */right:string;label:[string,string];icon:ReactNode}>={
 TO_SEND:{dlg:"courier",right:"lab:specimen",label:E("Hand to courier","Remettre au coursier"),icon:<Truck aria-hidden="true"/>},
 SENT:{dlg:"result",right:"lab:result_enter",label:E("Record the result","Saisir le résultat"),icon:<FileInput aria-hidden="true"/>},
 RESULT_RECEIVED:{dlg:"review",right:"lab:verify",label:E("Review and attach","Vérifier et joindre"),icon:<CheckCheck aria-hidden="true"/>},
};

/** A working form in the drawing's dialog frame (6-laboratory.html MP.form): the same box, fields and buttons as DrawnDialog, now saving. */
function LiveDialog({lang,title,onClose,onSave,save,busy,children}:{lang:"en"|"fr";title:string;onClose:()=>void;onSave?:()=>void;save?:string;busy:boolean;children:ReactNode}){
 const id="lab-dlg-"+title.replace(/\W+/g,"-").toLowerCase();
 const box=useRef<HTMLDivElement>(null);useKeepFocus(true,box,onClose);
 return <div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div ref={box} className={f.box} role="dialog" aria-modal="true" aria-labelledby={id}>
  <button type="button" className={f.close} aria-label={lang==="fr"?"Fermer":"Close"} onClick={onClose} autoFocus><X aria-hidden="true"/></button>
  <h3 id={id}>{title}</h3>{children}
  {save&&onSave&&<div className={f.acts}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={onSave}>{save}</button>
   <button type="button" className={css.chip} onClick={onClose}>{lang==="fr"?"Annuler":"Cancel"}</button></div>}
 </div></div>;
}
/** One field of a form: the label above its field, as in every other laboratory form (side by side, "Patient" and "Test" were cut in two). */
function Fld({id,label,children}:{id:string;label:string;children:ReactNode}){return <div><label htmlFor={id}>{label}</label>{children}</div>;}

function SendoutRow({r,lang,may,onOpen}:{r:Row;lang:"en"|"fr";may:(right:string)=>boolean;onOpen:(r:Row,step:string)=>void}){
 const who=usePatientLabel(r.patientId);const i=lang==="fr"?1:0;const st=str(r.status),next=SO_NEXT[st];
 // Long names fold, so that the second button of the row is not cut off on a small screen.
 return <tr>
  <td><b>{str(r.sendoutNo)||"—"}</b></td><td style={{whiteSpace:"normal"}}>{who||"—"}</td><td style={{whiteSpace:"normal"}}>{str(r.testText)||"—"}</td><td style={{whiteSpace:"normal"}}>{str(r.outsideLabName)||"—"}</td>
  <td>{whenDay(r.resultDueOn)}</td><td><span className={css.pill+" "+(SO_TONE[st]??"")}>{SO_WORD[st]?.[i]??plainCode(st,lang)}</span></td>
  <td>{next&&may(next.right)&&<button type="button" className={css.chip+" "+css.chipPrimary} aria-haspopup="dialog" onClick={()=>onOpen(r,next.dlg)}>{next.icon}{next.label[i]}</button>}
   <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>onOpen(r,"open")}><Eye aria-hidden="true"/>{i?"Ouvrir":"Open"}</button></td>
 </tr>;
}
/** One order in the list: the patient, the tests by the names of the hospital's test list, and the moment of the request. */
function OrderOption({o,names}:{o:Row;names:(codes:unknown)=>string}){
 const who=usePatientLabel(o.patientId);
 return <option value={str(o.orderId)}>{(who||shownPatientNumber(str(o.patientId)))+" · "+names(o.testCodes)+" · "+when(o.requestedAt)}</option>;
}

/** Samples sent to outside laboratories, and the list of those laboratories. */
export function SentOutTests(){
 const may=useLabRights(true);
 const {lang,post,busy,confirm,t:lt,notSavedText}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];const i=l==="fr"?1:0;
 const [tab,setTab]=useState(0),[open,setOpen]=useState<""|"new"|"lab">(""),[dlg,setDlg]=useState(""),[cur,setCur]=useState<Row|null>(null),[pv,setPv]=useState<PreviewContent|null>(null);
 const money=useCurrencyCode()??"";
 useFacilityProfile();
 const so=useLabList("sendouts","sendouts"),labs=useLabList("outside-labs","outsideLabs"),orders=useLabList("orders","orders");
 const [nf,setNf]=useState({order:"",test:"",code:"",lab:"",why:"",due:"",cost:""}),[lf,setLf]=useState({n:"",d:"",t:""});
 const [sf,setSf]=useState({who:"",temp:"",n:"",res:"",ref:"",ok:"",c:"",why:""}),[err,setErr]=useState("");
 const testNames=useTestNames();
 // Hospital setting lab.outsideLabSecondPerson: the service refuses the proposer's own approval while it is on.
 const [secondForLab,setSecondForLab]=useState(true);
 useEffect(()=>{let live=true;void readLabSettings().then(r=>{if(live&&r)setSecondForLab(r.outsideLabSecondPerson!==false);});return()=>{live=false;};},[]);
 // Choosing the order writes its test, so it is not typed again; a test typed by hand is kept.
 const testsOf=(id:string)=>{const o=(orders.rows??[]).find(x=>str(x.orderId)===id);return o?testNames(o.testCodes).replace(/^—$/,"").slice(0,200):"";};
 // The test that goes out is chosen by its code: the answer then stands for that test and does not hold the others.
 const codesOf=(id:string)=>{const o=(orders.rows??[]).find(x=>str(x.orderId)===id);return Array.isArray(o?.testCodes)?o.testCodes.map(str).filter(Boolean):[];};
 const pickOrder=(id:string)=>{const codes=codesOf(id);setNf({...nf,order:id,code:codes.length===1?codes[0]!:"",test:codes.length>1?"":!nf.test.trim()||nf.test===testsOf(nf.order)?testsOf(id):nf.test});};
 const pickTest=(code:string)=>setNf({...nf,code,test:testNames([code]).slice(0,200)});
 const people=useStaffNames(),nameOf=usePaperNames(so.rows??[],l);
 const all=so.rows??[];const count=(k:number)=>so.rows?String(k===0?all.length:all.filter(r=>r.status===SO_STATUS[k]).length):"—";
 const shown=tab===0?all:all.filter(r=>r.status===SO_STATUS[tab]);
 const activeLabs=(labs.rows??[]).filter(x=>x.status==="ACTIVE");
 const reload=()=>{void so.load();void labs.load();};
 const close=()=>{setOpen("");setDlg("");setErr("");};
 /** A step opened from its row or from the record starts with empty fields, never with what was typed for another send-out. */
 const start=(r:Row,step:string)=>{setSf({who:"",temp:"",n:"",res:"",ref:"",ok:"",c:"",why:""});setErr("");setCur(r);setDlg(step);};
 /** The drawing names what is missing on each form. */
 const need=(ok:boolean,en:string,fr:string)=>{if(!ok)setErr(l==="fr"?fr:en);return ok;};
 const submitNew=async()=>{
  if(!need(!!nf.order&&!!nf.test.trim()&&!!nf.lab&&!!nf.why&&!!nf.due,"Fill in patient, test, laboratory, reason and date.","Renseignez patient, examen, laboratoire, motif et date."))return;
  const quoted=nf.cost.trim()?typedMajor(nf.cost,money):"";if(!need(quoted!==null,AMOUNT_WORDS.en,AMOUNT_WORDS.fr))return;
  if(await post("sendouts",{orderId:nf.order,testText:nf.test.trim(),...(nf.code?{testCode:nf.code}:{}),outsideLabId:nf.lab,reasonCode:nf.why,...(nf.due?{resultDueOn:nf.due}:{}),...(quoted?{quotedPrice:quoted}:{})})){
   setNf({order:"",test:"",code:"",lab:"",why:"",due:"",cost:""});close();reload();}
  else setErr(notSavedText());
 };
 const submitLab=async()=>{
  if(!need(!!lf.n.trim()&&!!lf.d.trim(),"Name and tests are needed.","Nom et examens requis."))return;
  if(await post("outside-labs",{name:lf.n.trim(),...(lf.d.trim()?{testsDone:lf.d.trim()}:{}),...(lf.t.trim()?{telephone:lf.t.trim()}:{})})){setLf({n:"",d:"",t:""});close();reload();}
  else setErr(notSavedText());
 };
 const labAction=async(x:Row,act:"approve"|"retire")=>{
  const title=act==="approve"?(i?"Approuver":"Approve"):(i?"Ne plus utiliser":"Stop using");
  if(!await confirm({title,message:title+" : "+str(x.name),confirmLabel:title,tone:act==="retire"?"danger":"primary"}))return;
  if(await post("outside-labs/"+str(x.outsideLabId)+"/"+act,{}))reload();
 };
 const submitStep=async()=>{
  if(!cur)return;const id=str(cur.sendoutId);let route="",body:Record<string,unknown>={};
  if(dlg==="courier"){if(!need(!!sf.who.trim()&&!!sf.temp&&Number(sf.n)>0,"Courier, temperature and number are needed.","Coursier, température et nombre requis."))return;route="dispatch";body={courierName:sf.who.trim(),transportTemperature:sf.temp,containerCount:Number(sf.n)};}
  else if(dlg==="result"){// The drawn message also names the scan; no store holds that file yet, so only what can be given is asked for.
   if(!need(!!sf.res.trim()&&!!sf.ref.trim(),"Result and report number are needed.","Résultat et numéro requis."))return;route="result";body={resultText:sf.res.trim(),theirReportNo:sf.ref.trim()};}
  else if(dlg==="review"){
   if(!need(!!sf.ok,"Say whether the report matches.","Indiquez si le rapport est conforme."))return;
   // It does not match: back to "Sent" with a note, so the outside laboratory can send the right one.
   if(sf.ok==="no"){if(!need(!!sf.c.trim(),"Write what does not match.","Écrivez ce qui n’est pas conforme."))return;route="return";body={note:sf.c.trim()};}
   else{route="review";body={reportMatches:true,...(sf.c.trim()?{comment:sf.c.trim()}:{})};}}
  else if(dlg==="cancel"){if(!need(!!sf.why.trim(),"Give the reason.","Indiquez le motif."))return;route="cancel";body={reason:sf.why.trim()};}
  if(!route)return;
  if(await post("sendouts/"+id+"/"+route,body)){setSf({who:"",temp:"",n:"",res:"",ref:"",ok:"",c:"",why:""});setCur(null);close();reload();}
  else setErr(notSavedText());
 };
 const rowsFor=(list:Row[])=>list.map(r=>[str(r.sendoutNo),nameOf(r.patientId)||"—",str(r.testText),pick(SO_REASONS,r.reasonCode,i),pick(SO_TEMPS,lastEvent(r,"DISPATCHED")?.transportTemperature,i)]);
 const paperOf=(k:string,r:Row):PreviewContent=>{
  const base=paper(k,l,"");const res=lastEvent(r,"RESULT_RECEIVED"),rev=lastEvent(r,"REVIEWED");
  const rowsK=k==="manifest"?rowsFor(dispatchBatch(all,r,facilityDayOf))
   :k==="report"?[[nameOf(r.patientId)||"—",str(r.testText),str(r.outsideLabName),str(res?.resultText)||"—",rev?staffName(people,str(rev.performedBy)||null,l)+" · "+when(rev.performedAt):"—"]]:rowsFor([r]);
  return {...base,warning:null,table:{columns:base.table!.columns,rows:rowsK}};
 };
 const step=SO_DLG[dlg];const st=str(cur?.status);
 const inp=(k:keyof typeof sf,label:string,extra:Record<string,unknown>={})=><Fld id={"so-"+k} label={label}><DateInput id={"so-"+k} className={f.in} value={sf[k]} onChange={e=>setSf({...sf,[k]:e.target.value})} {...extra}/></Fld>;
 return <div className={css.page}>
  {cur&&dlg==="open"&&<LiveDialog lang={l} title={SO_DLG.open!.title[i]} busy={busy} onClose={()=>{setCur(null);close();}}>
   <dl>{([[0,<PatientName id={cur.patientId}/>],[1,str(cur.testText)],[2,str(cur.outsideLabName)],[3,pick(SO_REASONS,cur.reasonCode,i)],[4,whenDay(cur.resultDueOn)],
    [5,SO_WORD[st]?.[i]??st],[6,str(lastEvent(cur,"RESULT_RECEIVED")?.resultText)||"—"],[7,staffName(people,str(cur.requestedBy)||null,l)]] as [number,ReactNode][]).map(([n,v])=><div key={n}><dt>{SO_DLG.open!.kv![n]![i]}</dt><dd>{v}</dd></div>)}</dl>
   <div className={f.acts}>
    {st==="TO_SEND"&&may("lab:specimen")&&<button type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>setDlg("courier")}>{SO_DLG.courier!.title[i]}</button>}
    {st==="SENT"&&may("lab:result_enter")&&<button type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>setDlg("result")}>{SO_DLG.result!.title[i]}</button>}
    {st==="RESULT_RECEIVED"&&may("lab:verify")&&<button type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>setDlg("review")}><Check aria-hidden="true"/>{SO_DLG.review!.title[i]}</button>}
    {(st==="TO_SEND"||st==="SENT")&&may("lab:specimen")&&<button type="button" className={css.chip} onClick={()=>setDlg("cancel")}><X aria-hidden="true"/>{SO_DLG.cancel!.title[i]}</button>}
    <button type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>setPv(paperOf("form",cur))}><Printer aria-hidden="true"/>{i?"Demande d’examen":"Request form"}</button>
    <button type="button" className={css.chip} onClick={()=>setPv(paperOf("manifest",cur))}><Printer aria-hidden="true"/>{i?"Bordereau d’envoi":"Dispatch list"}</button>
    <button type="button" className={css.chip} onClick={()=>setPv(paperOf("report",cur))}><Printer aria-hidden="true"/>{i?"Compte rendu":"Result report"}</button>
   </div>
  </LiveDialog>}
  {cur&&step&&dlg!=="open"&&<LiveDialog lang={l} title={step.title[i]} save={step.save?.[i]} busy={busy} onSave={()=>void submitStep()} onClose={()=>{setCur(null);close();}}>
   {dlg==="courier"&&<>{inp("who",i?step.fields![0]!.fr:step.fields![0]!.en,{autoComplete:"off"})}
    <Fld id="so-temp" label={i?step.fields![1]!.fr:step.fields![1]!.en}><select id="so-temp" className={f.in} value={sf.temp} onChange={e=>setSf({...sf,temp:e.target.value})}><option value="">—</option>{SO_TEMPS.map(o=><option key={o[0]} value={o[0]}>{o[i+1]}</option>)}</select></Fld>
    {inp("n",i?step.fields![2]!.fr:step.fields![2]!.en,{type:"number",min:1,max:99,inputMode:"numeric"})}</>}
   {dlg==="result"&&<>{inp("res",i?step.fields![0]!.fr:step.fields![0]!.en)}{inp("ref",i?step.fields![1]!.fr:step.fields![1]!.en)}</>}
   {/* As drawn: the reviewer reads the patient, the test and the outside result above the question. */}
   {dlg==="review"&&<><p><b><PatientName id={cur.patientId}/></b> · {str(cur.testText)}<br/>{str(lastEvent(cur,"RESULT_RECEIVED")?.resultText)||"—"}{str(lastEvent(cur,"RESULT_RECEIVED")?.theirReportNo)&&<small> · {str(lastEvent(cur,"RESULT_RECEIVED")?.theirReportNo)}</small>}</p>
    <Fld id="so-ok" label={i?step.fields![0]!.fr:step.fields![0]!.en}><select id="so-ok" className={f.in} value={sf.ok} onChange={e=>setSf({...sf,ok:e.target.value})}><option value="">—</option><option value="yes">{i?"Oui":"Yes"}</option><option value="no">{i?"Non":"No"}</option></select></Fld>
    {inp("c",sf.ok==="no"?(i?"Ce qui n’est pas conforme":"What does not match"):i?step.fields![1]!.fr:step.fields![1]!.en)}
    {sf.ok==="no"&&<p>{i?"La demande repasse à « Envoyée ». Ce résultat ne sera pas joint au dossier.":"The request goes back to “Sent”. This result is not attached to the record."}</p>}</>}
   {dlg==="cancel"&&inp("why",i?step.fields![0]!.fr:step.fields![0]!.en)}
   {err&&<p role="alert">{err}</p>}
  </LiveDialog>}
  <DualPreview content={pv} lang={l} onClose={()=>setPv(null)}/>
  {open==="new"&&<LiveDialog lang={l} title={w.soNew} save={l==="fr"?"Créer":"Create"} busy={busy} onSave={()=>void submitNew()} onClose={close}>
   <Fld id="so-new-order" label={i?"Patient":"Patient"}><select id="so-new-order" className={f.in} value={nf.order} onChange={e=>pickOrder(e.target.value)}><option value="">—</option>{(orders.rows??[]).filter(o=>o.status!=="CANCELLED").map(o=><OrderOption key={str(o.orderId)} o={o} names={testNames}/>)}</select></Fld>
   <Fld id="so-new-test" label={i?"Examen":"Test"}>{codesOf(nf.order).length>1?<select id="so-new-test" className={f.in} value={nf.code} onChange={e=>pickTest(e.target.value)}><option value="">—</option>{codesOf(nf.order).map(c=><option key={c} value={c}>{testNames([c])}</option>)}</select>:<input id="so-new-test" className={f.in} value={nf.test} onChange={e=>setNf({...nf,test:e.target.value})}/>}</Fld>
   <Fld id="so-new-lab" label={i?"Laboratoire extérieur":"Outside laboratory"}><select id="so-new-lab" className={f.in} value={nf.lab} onChange={e=>setNf({...nf,lab:e.target.value})}><option value="">—</option>{activeLabs.map(x=><option key={str(x.outsideLabId)} value={str(x.outsideLabId)}>{str(x.name)}</option>)}</select></Fld>
   {!activeLabs.length&&<p className={css.hint} role="status">{!labs.rows?(labs.failed?w.labsFailed:""):i?"Aucun laboratoire extérieur n’est approuvé. Ajoutez-en un sous la liste des envois ; il est approuvé au même endroit avant d’être utilisé.":"No outside laboratory is approved yet. Add one under the list of send-outs; it is approved there before it can be used."}</p>}
   <Fld id="so-new-why" label={i?"Motif":"Reason"}><select id="so-new-why" className={f.in} value={nf.why} onChange={e=>setNf({...nf,why:e.target.value})}><option value="">—</option>{SO_REASONS.map(o=><option key={o[0]} value={o[0]}>{o[i+1]}</option>)}</select></Fld>
   <Fld id="so-new-due" label={i?"Résultat attendu":"Result expected"}><DateInput id="so-new-due" type="date" className={f.in} value={nf.due} onChange={e=>setNf({...nf,due:e.target.value})}/></Fld>
   <Fld id="so-new-cost" label={(i?"Prix annoncé au patient":"Price told to the patient")+(money?` (${money})`:"")}><input id="so-new-cost" type="number" min={0} step="0.01" inputMode="decimal" className={f.in} value={nf.cost} onChange={e=>setNf({...nf,cost:e.target.value})}/></Fld>
   {err&&<p role="alert">{err}</p>}
  </LiveDialog>}
  {open==="lab"&&<LiveDialog lang={l} title={w.labsAdd} save={l==="fr"?"Envoyer pour approbation":"Send for approval"} busy={busy} onSave={()=>void submitLab()} onClose={close}>
   <Fld id="so-lab-n" label={i?"Nom":"Name"}><input id="so-lab-n" className={f.in} value={lf.n} onChange={e=>setLf({...lf,n:e.target.value})}/></Fld>
   <Fld id="so-lab-d" label={i?"Examens réalisés":"Tests done"}><input id="so-lab-d" className={f.in} value={lf.d} onChange={e=>setLf({...lf,d:e.target.value})}/></Fld>
   <Fld id="so-lab-t" label={i?"Téléphone":"Telephone"}><PhoneInput id="so-lab-t" className={f.in} value={lf.t} onValueChange={t=>setLf({...lf,t})}/></Fld>
   {err&&<p role="alert">{err}</p>}
  </LiveDialog>}
  <div className={css.bar} role="group" aria-label={w.soLabel}>
   {w.soTabs.map((n,k)=><button key={n} type="button" className={css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}><Filter aria-hidden="true"/>{n} ({count(k)})</button>)}
   <span className={css.spacer}/><PrintListLink list="lab-sent-out" className={css.chip} label={["Print tests sent out","Imprimer les envois"]}/><PrintListLink list="lab-outside" className={css.chip} label={["Print outside laboratories","Imprimer les laboratoires extérieurs"]}/>
   {may("lab:specimen")&&<button type="button" className={css.chip+" "+css.chipPrimary} aria-haspopup="dialog" onClick={()=>{setErr("");setOpen("new");}}><Plus aria-hidden="true"/>{w.soNew}</button>}
  </div>
  <DrawnTable label={w.soLabel} head={[...w.soCols,<span key="a" className="visually-hidden">{SO_DLG.open!.title[i]}</span>]} note={!so.rows?<ReadLine inside failed={so.failed} reload={()=>void so.load()} words={w.soFailed}/>:!shown.length&&<EmptyLine inside>{w.soEmpty}</EmptyLine>}>{shown.map(r=><SendoutRow key={str(r.sendoutId)} r={r} lang={l} may={may} onOpen={start}/>)}</DrawnTable>
  <section className={css.sectionCard} aria-labelledby="so-labs"><h3 id="so-labs" className={css.secTitle}>{w.labsTitle}</h3>
  <DrawnTable label={w.labsTitle} head={[...w.labsCols,<span key="a" className="visually-hidden">{i?"Actions":"Actions"}</span>]} note={!labs.rows?<ReadLine inside failed={labs.failed} reload={()=>void labs.load()} words={w.labsFailed}/>:!labs.rows.length&&<EmptyLine inside>{w.labsEmpty}</EmptyLine>}>{(labs.rows??[]).map(x=><tr key={str(x.outsideLabId)}>
   <td><b>{str(x.name)}</b>{x.status!=="ACTIVE"&&<small> · {SO_WORD[str(x.status)]?.[i]}</small>}</td><td>{str(x.testsDone)||"—"}</td><td>{str(x.telephone)||"—"}</td>
   <td>{x.status==="PROPOSED"&&may("lab:config_review")&&<button type="button" className={css.chip} disabled={busy} onClick={()=>void labAction(x,"approve")}><Check aria-hidden="true"/>{i?"Approuver":"Approve"}</button>}
    {x.status!=="INACTIVE"&&may("lab:config_review")&&<button type="button" className={css.chip} disabled={busy} onClick={()=>void labAction(x,"retire")}><X aria-hidden="true"/>{i?"Ne plus utiliser":"Stop using"}</button>}</td>
  </tr>)}</DrawnTable>
  <div className={css.bar} style={{margin:0}}>{may("lab:config_propose")&&<button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>{setErr("");setOpen("lab");}}><Plus aria-hidden="true"/>{w.labsAdd}</button>}<span className={css.hint}>{secondForLab?w.labsSecond:w.labsAlone}</span></div></section>
 </div>;
}
function PatientName({id}:{id:unknown}){return <>{usePatientLabel(id)||"—"}</>;}
