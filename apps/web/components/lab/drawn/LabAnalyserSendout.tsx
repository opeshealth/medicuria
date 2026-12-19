"use client";
/**
 * Two pages of the owner's laboratory drawing (6-laboratory.html, 17 December 2026) that the laboratory service has no read for yet:
 * Analyser results (results sent by the machines, checked one by one before they enter the record) and Sent out tests (tests sent to outside
 * laboratories). Each keeps its drawn place, tabs, columns and buttons; no row is made up and no button pretends to work: each part carries a
 * "Not connected" panel with the reason. Analyser results waiting for review are read from GET results/submissions (wired 19 Dec);
 * the service still has no send-out record. The endpoints to build are in docs/drawings/contracts-needed/6-laboratory.yaml.
 */
import {useState,type ReactNode} from "react";
import {Check,Eye,Filter,Link2,List,Plus,Printer,RefreshCw,X} from "lucide-react";
import {DualPreview,type PreviewContent} from "../../drawn-support/DualPreview";
import {useCurrencyCode} from "../../../lib/facility-currency";
import {TaskLink,useLab,useLabList,usePatientLabel,s as str,when,type Row} from "../lab-kit";
import {plainCode} from "../lab-text";
import {DrawnTable,EmptyLine} from "../lab-drawn-bits";
import {NotConnected} from "./NotConnected";
import {pages as css,f} from "../lab-classes";

const WORDS={
 en:{later:"Not connected",
  anNone:"The laboratory service does not list analyser results waiting for review. A result from a machine reaches the patient record only through the service.",
  anCols:["Received","Analyser","Sample","Patient","Values","Machine note","State"],anEmpty:"No analyser result is waiting for review.",anFailed:"The analyser results could not be read. This does not mean there are none.",anLabel:"Analyser results",review:"Review",log:"Connection log",printList:"Print worklist of analyser results",
  soTabs:["All","To send","Sent","Result received","Reviewed"],soCols:["N°","Patient","Test","Outside laboratory","Result due","State"],soLabel:"Tests sent to outside laboratories",
  soNone:"The laboratory service has no record of tests sent to outside laboratories.",soNew:"New send-out",
  labsTitle:"Outside laboratories",labsCols:["Name","Does","Telephone"],labsNone:"The laboratory service keeps no list of the hospital's outside laboratories.",labsAdd:"Add a laboratory",logCols:["Time","Analyser","Message"],steps:"Steps for one result (not connected)",logNone:"The laboratory service does not keep a log of analyser connections."},
 fr:{later:"Non connecté",
  anNone:"Le service du laboratoire ne liste pas les résultats d’automate à vérifier. Un résultat d’appareil n’entre dans le dossier du patient que par le service.",
  anCols:["Reçu","Automate","Échantillon","Patient","Valeurs","Note de l’appareil","État"],anEmpty:"Aucun résultat d’automate n’attend de vérification.",anFailed:"Les résultats des automates n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas.",anLabel:"Résultats des automates",review:"Vérifier",log:"Journal de connexion",printList:"Imprimer la liste des résultats d’automate",
  soTabs:["Toutes","À envoyer","Envoyées","Résultat reçu","Vérifiées"],soCols:["N°","Patient","Analyse","Laboratoire extérieur","Résultat attendu","État"],soLabel:"Analyses envoyées à des laboratoires extérieurs",
  soNone:"Le service du laboratoire n’a aucun enregistrement des analyses envoyées à l’extérieur.",soNew:"Nouvel envoi",
  labsTitle:"Laboratoires extérieurs",labsCols:["Nom","Fait","Téléphone"],labsNone:"Le service du laboratoire ne tient aucune liste des laboratoires extérieurs de l’hôpital.",labsAdd:"Ajouter un laboratoire",logCols:["Heure","Automate","Message"],steps:"Étapes pour un résultat (non connecté)",logNone:"Le service du laboratoire ne tient pas de journal des connexions des automates."},
};


type Field={id:string;en:string;fr:string;kind?:"text"|"select"|"date"|"number"|"tel"|"file";options?:[string,string][]};
/** A drawn dialog or form (6-laboratory.html MP.box / MP.form) shown in its place with its fields; it saves nothing: the save button is
 * disabled and the "Not connected" panel says why. */
function DrawnDialog({lang,title,fields,save,why,onClose,children,extra}:{lang:"en"|"fr";title:string;fields?:Field[];save?:string;why:string;onClose:()=>void;children?:ReactNode;extra?:ReactNode}){
 const id="lab-dlg-"+title.replace(/\W+/g,"-").toLowerCase();
 return <div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div className={f.box} role="dialog" aria-modal="true" aria-labelledby={id}>
  <button type="button" className={f.close} aria-label={lang==="fr"?"Fermer":"Close"} onClick={onClose} autoFocus><X aria-hidden="true"/></button>
  <h3 id={id}>{title}</h3>{children}
  {fields?.map(x=><div key={x.id} className={f.f}><label htmlFor={id+x.id}>{lang==="fr"?x.fr:x.en}</label>
   {x.kind==="select"?<select id={id+x.id} className={f.in} disabled><option value="">—</option>{x.options?.map(o=><option key={o[0]}>{lang==="fr"?o[1]:o[0]}</option>)}</select>
    :<input id={id+x.id} className={f.in} type={x.kind??"text"} disabled/>}</div>)}
  <NotConnected lang={lang} title={title} reason={why}/>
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
 cancel:{title:E("Cancel send-out","Annuler l’envoi"),save:E("Cancel it","Annuler"),fields:[{id:"why",en:"Reason",fr:"Motif"}]},
};
function StepDialog({d,lang,why,onClose,onPaper}:{d:Dlg;lang:"en"|"fr";why:string;onClose:()=>void;onPaper?:(k:string)=>void}){
 const i=lang==="fr"?1:0;
 return <DrawnDialog lang={lang} title={d.title[i]} why={why} onClose={onClose} fields={d.fields} save={d.save?.[i]}
  extra={<>{d.acts?.map(a=><button key={a[0]} type="button" className={css.chip} disabled>{a[2]}{a[i]}</button>)}
   {onPaper&&<><button type="button" className={css.chip+" "+css.chipPrimary} onClick={()=>onPaper("form")}><Printer aria-hidden="true"/>{i?"Demande d’examen":"Request form"}</button>
    <button type="button" className={css.chip} onClick={()=>onPaper("manifest")}><Printer aria-hidden="true"/>{i?"Bordereau d’envoi":"Dispatch list"}</button>
    <button type="button" className={css.chip} onClick={()=>onPaper("report")}><Printer aria-hidden="true"/>{i?"Compte rendu":"Result report"}</button></>}</>}>
  {d.table&&<DrawnTable label={d.title[i]} head={d.table.map(x=>x[i])}>{null}</DrawnTable>}
  {d.kv&&<dl>{d.kv.map(k=><div key={k[0]}><dt>{k[i]}</dt><dd>—</dd></div>)}</dl>}
 </DrawnDialog>;
}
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
 return {title:fr?frT:en,warning:(fr?"Non connecté : ":"Not connected: ")+why,table:{columns:cols.map(c=>fr?c[1]:c[0]),rows:[]}};
}
function Steps({lang,list,open,label}:{lang:"en"|"fr";list:Record<string,Dlg>;open:(k:string)=>void;label:string}){
 const i=lang==="fr"?1:0;
 return <div className={css.bar} role="group" aria-label={label}>{Object.entries(list).map(([k,d])=><button key={k} type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>open(k)}><Eye aria-hidden="true"/>{d.title[i]}</button>)}</div>;
}

/** One analyser result waiting for review; Review opens Verify and release (M11-S07) for its order, where the verification is recorded. */
function AnalyserRow({r,lang,review}:{r:Row;lang:"en"|"fr";review:string}){
 const who=usePatientLabel(r.patientId);
 const value=str(r.valueKind)==="QUANTITY"?[str(r.valueNumeric),str(r.unit)].filter(Boolean).join(" "):str(r.valueText);
 return <tr>
  <td>{when(r.enteredAt)}</td><td>{str(r.sourceSystem)||"—"}</td><td><b>{str(r.accessionNo)||"—"}</b></td><td>{who||"—"}</td>
  <td>{plainCode(str(r.analyteCode),lang)}: {value||"—"}</td><td>{str(r.interpretation)&&str(r.interpretation)!=="NOT_EVALUATED"?plainCode(str(r.interpretation),lang):"—"}</td>
  <td>{lang==="fr"?"À vérifier":"To review"}</td>
  <td><TaskLink screen="M11-S07" context={{order:str(r.orderId)}} icon={Eye}>{review}</TaskLink></td>
 </tr>;
}

export function AnalyserResults(){
 const {lang}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];
 const [log,setLog]=useState(false),[dlg,setDlg]=useState(""),[pv,setPv]=useState<PreviewContent|null>(null);
 // GET results/submissions (M11): inbound analyser results still ENTERED, waiting for a person to verify them.
 const list=useLabList("results/submissions","submissions");
 return <div className={css.page}>
  {dlg&&<StepDialog d={AN_DLG[dlg]!} lang={l} why={w.anNone} onClose={()=>setDlg("")}/>}
  <DualPreview content={pv} lang={l} onClose={()=>setPv(null)}/>
  {log&&<DrawnDialog lang={l} title={w.log} why={w.logNone} onClose={()=>setLog(false)}><DrawnTable label={w.log} head={w.logCols}>{null}</DrawnTable></DrawnDialog>}
  <DrawnTable label={w.anLabel} head={[...w.anCols,<span key="a" className="visually-hidden">{w.review}</span>]}>{(list.rows??[]).map(r=><AnalyserRow key={str(r.resultId)} r={r} lang={l} review={w.review}/>)}</DrawnTable>
  {list.failed&&!list.rows?<NotConnected lang={l} title={w.anLabel} reason={w.anFailed}/>:list.rows&&!list.rows.length?<EmptyLine>{w.anEmpty}</EmptyLine>:null}
  {/* Drawn order: the table, then Connection log and Print worklist under it. */}
  <div className={css.bar}>
   <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setLog(true)}><List aria-hidden="true"/>{w.log}</button>
   <button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setPv(paper("an",l,w.anNone))}><Printer aria-hidden="true"/>{w.printList}</button>
  </div>
  <Steps lang={l} list={AN_DLG} open={setDlg} label={w.steps}/>
 </div>;
}

export function SentOutTests(){
 const {lang}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];
 const [tab,setTab]=useState(0),[open,setOpen]=useState<""|"new"|"lab">(""),[dlg,setDlg]=useState(""),[pv,setPv]=useState<PreviewContent|null>(null);const cur=useCurrencyCode()??"";
 const reasons:[string,string][]=[["Not done on site","Non réalisé sur place"],["Analyzer out of service","Automate hors service"],["Confirmation","Confirmation"],["Doctor asked","Demandé par le médecin"]];
 return <div className={css.page}>
  {dlg&&<StepDialog d={SO_DLG[dlg]!} lang={l} why={w.soNone} onClose={()=>setDlg("")} onPaper={dlg==="open"?k=>setPv(paper(k,l,w.soNone)):undefined}/>}
  <DualPreview content={pv} lang={l} onClose={()=>setPv(null)}/>
  {open==="new"&&<DrawnDialog lang={l} title={w.soNew} save={l==="fr"?"Créer":"Create"} why={w.soNone} onClose={()=>setOpen("")} fields={[
   {id:"n",en:"Patient",fr:"Patient",kind:"select"},{id:"test",en:"Test",fr:"Examen"},{id:"lab",en:"Outside laboratory",fr:"Laboratoire extérieur",kind:"select"},
   {id:"why",en:"Reason",fr:"Motif",kind:"select",options:reasons},{id:"due",en:"Result expected",fr:"Résultat attendu",kind:"date"},
   {id:"cost",en:`Price told to the patient${cur?` (${cur})`:""}`,fr:`Prix annoncé au patient${cur?` (${cur})`:""}`,kind:"number"}]}/>}
  {open==="lab"&&<DrawnDialog lang={l} title={w.labsAdd} save={l==="fr"?"Envoyer pour approbation":"Send for approval"} why={w.labsNone} onClose={()=>setOpen("")} fields={[
   {id:"n",en:"Name",fr:"Nom"},{id:"d",en:"Tests done",fr:"Examens réalisés"},{id:"t",en:"Telephone",fr:"Téléphone",kind:"tel"}]}/>}
  <div className={css.bar} role="group" aria-label={w.soLabel}>
   {w.soTabs.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={tab===i} onClick={()=>setTab(i)}><Filter aria-hidden="true"/>{n} (—)</button>)}
   <span className={css.spacer}/>
   <button type="button" className={css.chip+" "+css.chipPrimary} aria-haspopup="dialog" onClick={()=>setOpen("new")}><Plus aria-hidden="true"/>{w.soNew}</button>
  </div>
  <DrawnTable label={w.soLabel} head={[...w.soCols,<span key="a" className="visually-hidden">{w.later}</span>]}>{null}</DrawnTable>
  <NotConnected lang={l} title={w.soLabel} reason={w.soNone}/>
  <Steps lang={l} list={SO_DLG} open={setDlg} label={w.steps}/>
  <h3 className={css.secTitle}>{w.labsTitle}</h3>
  <DrawnTable label={w.labsTitle} head={w.labsCols}>{null}</DrawnTable>
  <NotConnected lang={l} title={w.labsTitle} reason={w.labsNone}/>
  <div className={css.bar}><button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setOpen("lab")}><Plus aria-hidden="true"/>{w.labsAdd}</button></div>
 </div>;
}
