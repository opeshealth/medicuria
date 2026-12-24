"use client";
/**
 * "Import identity numbers" (staff register, for whoever may edit staff files). The file is read in this browser and never sent; each number goes
 * on its own through POST staff/{id}/details, the command of "Edit details", with its version check, history and audit. Numbers are shown masked.
 */
import {Check,FileUp,Square,X} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {allPages} from "../../../lib/hr/all-pages";
import {call,newKey,type Page} from "../../../lib/hr/client";
import {MAX_BYTES,MAX_ROWS,check,decode,finder,mask,oldIds,parse,toSend,type Checked,type FileProblem,type Held,type LineState} from "../../../lib/hr/identity-import";
import {loadAllStaff} from "../../../lib/hr/people/source";
import {containDialogFocus} from "../../../lib/ui/dialog";
import {DwNote,DwTable} from "../dw/Dw";
import {Btn,Pill} from "./blocks";
import {usePeople} from "./Frame";
import styles from "./people.module.css";

type Note={id:string;fields?:{on?:string;note?:string}};
type Detail={version:number;identity?:{idCard?:string|null}|null};
/** Read or sent together; a pause between groups lets the person stop. */
const GROUP=25,AT_ONCE=5;
type Told={saved:number;refused:{name:string;why:string}[];stopped:boolean};

export function IdentityImport({onClose}:{onClose:()=>void}){
 const {t}=usePeople();
 const ref=useRef<HTMLDialogElement>(null),alive=useRef(true),stop=useRef(false),keys=useRef(new Map<string,string>());
 const [rows,setRows]=useState<Checked[]|null>(null),[extra,setExtra]=useState(false),[ticked,setTicked]=useState<ReadonlySet<string>>(new Set());
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[told,setTold]=useState<Told|null>(null);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();alive.current=true;return()=>{alive.current=false;stop.current=true;};},[]);
 const close=()=>{stop.current=true;onClose();};
 const problem:Record<FileProblem,string>={empty:t("The file has no line to read.","Le fichier ne contient aucune ligne."),
  header:t("The first line must name the columns: Staff number (or Old staff ID) and ID card number.","La première ligne doit nommer les colonnes : Matricule (ou Ancien matricule) et Numéro de carte d’identité."),
  too_many:t(`At most ${MAX_ROWS} lines in one file.`,`Au plus ${MAX_ROWS} lignes par fichier.`)};
 const state:Record<LineState,[string,"g"|"i"|"w"|"r"|"n"]>={ready:[t("Matched, will be saved","Trouvé, sera enregistré"),"g"],filled:[t("Another number is already filled","Un autre numéro est déjà enregistré"),"w"],same:[t("Already filled with this number","Déjà enregistré avec ce numéro"),"n"],
  not_found:[t("Person not found","Personne introuvable"),"r"],repeated_person:[t("This person is in the file more than once","Cette personne figure plusieurs fois dans le fichier"),"r"],repeated_number:[t("Repeated number: another person has it","Numéro répété : une autre personne le porte"),"r"],
  bad_number:[t("Not a usable number (Excel may have shortened it)","Numéro inutilisable (Excel l’a peut-être abrégé)"),"r"],no_number:[t("No number on this line","Aucun numéro sur cette ligne"),"n"],unread:[t("The staff file could not be read","Le dossier n’a pas pu être lu"),"r"]};

 const read=async(file:File|undefined)=>{
  if(!file)return;
  setRows(null);setTold(null);setTicked(new Set());setError("");
  if(/\.(xlsx?|ods)$/i.test(file.name)){setError(t("In Excel choose Save as, CSV, then pick that file here.","Dans Excel, choisissez Enregistrer sous, CSV, puis prenez ce fichier ici."));return;}
  if(file.size>MAX_BYTES){setError(problem.too_many);return;}
  const parsed=parse(decode(await file.arrayBuffer()));
  setExtra(parsed.extra);
  if(parsed.problem){setError(problem[parsed.problem]);return;}
  setBusy(t("Finding the people…","Recherche des personnes…"));
  const [staff,notes]=await Promise.all([loadAllStaff(),allPages<Note>((page,size)=>call<Page<Note>>("GET","staff-records",{query:{kind:"note",page,size}}))]);
  if(!alive.current)return;
  if(!staff.ok||!notes.ok){setBusy("");setError(t("The HR service did not answer. Pick the file again.","Le service RH n’a pas répondu. Reprenez le fichier."));return;}
  const find=finder(staff.data,oldIds(notes.data.map(n=>({on:n.fields?.on??"",note:n.fields?.note??""}))));
  const ids=[...new Set(parsed.rows.map(r=>find(r.ref)?.id).filter((x):x is string=>!!x))],held=new Map<string,Held>();
  for(let i=0;i<ids.length;i+=AT_ONCE){
   const some=ids.slice(i,i+AT_ONCE),got=await Promise.all(some.map(id=>call<Detail>("GET",`staff/${id}`)));
   if(!alive.current)return;
   got.forEach((g,n)=>{if(g.ok)held.set(some[n],{version:g.data.version,card:g.data.identity?.idCard||null});});
   setBusy(t(`Reading staff files: ${Math.min(i+AT_ONCE,ids.length)} of ${ids.length}…`,`Lecture des dossiers : ${Math.min(i+AT_ONCE,ids.length)} sur ${ids.length}…`));
  }
  setBusy("");setRows(check(parsed.rows,find,held));
 };
 /** Sends the ticked numbers one person at a time, and can be stopped between two people. A refusal is noted by name and the rest goes on. */
 const send=async()=>{
  const list=toSend(rows??[],ticked),refused:Told["refused"]=[],saved=new Map<string,Held>();
  let stopped=false;stop.current=false;setTold(null);
  for(let i=0;i<list.length;i++){
   if(stop.current){stopped=true;break;}
   if(i%GROUP===0)await new Promise(r=>setTimeout(r,0));
   setBusy(t(`Saving ${i+1} of ${list.length}…`,`Enregistrement ${i+1} sur ${list.length}…`));
   const r=list[i],intent=r.person!.id+"|"+r.card;
   // One key per person and number, kept until an answer: sending again after a lost answer changes nothing twice.
   const key=keys.current.get(intent)??newKey();keys.current.set(intent,key);
   const a=await call("POST",`staff/${r.person!.id}/details`,{key,body:{expectedVersion:r.held!.version,idCard:r.card}});
   // The number was already there (a job that sees it masked cannot tell before): nothing to do.
   if(!a.ok&&a.details.includes("nothing_changed")){saved.set(r.person!.id,{version:r.held!.version,card:null});continue;}
   if(a.ok){saved.set(r.person!.id,{version:r.held!.version+1,card:null});continue;}
   if(a.status<400||a.status>=500||a.status===401||a.status===408||a.status===429){stopped=true;break;}
   keys.current.delete(intent);
   refused.push({name:`${r.person!.givenName} ${r.person!.familyName}`,why:a.code==="editor_must_be_independent"?t("this is your own file: another person of HR enters it","c’est votre propre dossier : une autre personne des RH le remplit")
    :a.code==="stale_version"?t("the file changed meanwhile: pick the file again","le dossier a changé entre-temps : reprenez le fichier"):a.status===403?t("your job may not edit this file","votre poste ne permet pas de modifier ce dossier"):t("the HR service refused it","le service RH l’a refusé")});
  }
  if(!alive.current)return;
  setBusy("");setTold({saved:saved.size,refused,stopped});
  setRows(old=>old?.map(r=>r.person&&saved.has(r.person.id)?{...r,state:"same" as const}:r)??null);
 };
 const ready=toSend(rows??[],ticked),count=(s:LineState)=>(rows??[]).filter(r=>r.state===s).length;
 const shown=[...(rows??[])].sort((a,b)=>Number(a.state==="ready"||a.state==="same")-Number(b.state==="ready"||b.state==="same")||a.line-b.line);
 return <dialog ref={ref} className={`${styles.dialog} ${styles.wide}`} aria-labelledby="hr-idimport" onKeyDown={containDialogFocus} onClose={onClose} onCancel={e=>{e.preventDefault();close();}}>
  <div className="cx-form">
   <div className="ch"><h2 id="hr-idimport">{t("Import identity numbers","Importer les numéros d’identité")}</h2><Btn label={t("Close","Fermer")} icon={X} onClick={close}/></div>
   <p className="fnote">{t("A CSV file with the columns Staff number (or Old staff ID) and ID card number. The file stays on this computer; only the numbers you confirm are saved, one person at a time.","Un fichier CSV avec les colonnes Matricule (ou Ancien matricule) et Numéro de carte d’identité. Le fichier reste sur cet ordinateur ; seuls les numéros confirmés sont enregistrés, une personne à la fois.")}</p>
   <label><span><FileUp aria-hidden="true" className="icon-md"/> {t("CSV file","Fichier CSV")}</span><input type="file" accept=".csv,text/csv" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";void read(f);}}/></label>
   <p className={styles.err} role="alert">{error}</p>
   <p className="fnote" role="status">{busy}</p>
   {told&&<DwNote tone={told.refused.length||told.stopped?"warn":"ok"}>{t(`Saved: ${told.saved}.`,`Enregistrés : ${told.saved}.`)} {told.stopped&&t("Stopped before the end. Press Save again to continue: nothing is saved twice.","Arrêté avant la fin. Appuyez de nouveau sur Enregistrer pour continuer : rien n’est enregistré deux fois.")}
    {told.refused.length>0&&<ul>{told.refused.map((x,i)=><li key={i}><b>{x.name}</b>: {x.why}</li>)}</ul>}</DwNote>}
   {rows&&<>
    {extra&&<DwNote>{t("Type and expiry are in the file but are not saved: the staff file has no place for them yet.","Le type et l’expiration figurent dans le fichier mais ne sont pas enregistrés : le dossier n’a pas encore de champ pour eux.")}</DwNote>}
    <p><b>{(Object.keys(state) as LineState[]).filter(s=>count(s)).map(s=>`${state[s][0]}: ${count(s)}`).join(" · ")}</b></p>
    <DwTable label={t("Check before saving","Contrôle avant enregistrement")} cols={[t("Line","Ligne"),t("In the file","Dans le fichier"),t("Person","Personne"),t("New number","Nouveau numéro"),t("Number now","Numéro actuel"),t("Result","Résultat")]} keys={shown.map(r=>String(r.line))}
     rows={shown.map(r=>[r.line,r.ref||"—",r.person?<span key="p"><b>{r.person.givenName} {r.person.familyName}</b><small>{r.person.staffNumber}</small></span>:"—",mask(r.card)||"—",mask(r.held?.card)||"—",
      <span key="s"><Pill tone={state[r.state][1]}>{state[r.state][0]}</Pill>{r.state==="filled"&&<label className={styles.confirm}><input type="checkbox" disabled={!!busy} checked={ticked.has(r.person!.id)} aria-label={t("Replace the number of ","Remplacer le numéro de ")+r.person!.givenName+" "+r.person!.familyName}
       onChange={e=>{const on=e.target.checked,id=r.person!.id;setTicked(old=>{const x=new Set(old);if(on)x.add(id);else x.delete(id);return x;});}}/> {t("Replace it","Le remplacer")}</label>}</span>])}/>
    <div className="cx-row"><Btn kind="p" label={t(`Save ${ready.length} numbers`,`Enregistrer ${ready.length} numéros`)} icon={Check} disabled={!!busy||!ready.length} title={t("Nothing to save","Rien à enregistrer")} onClick={()=>void send()}/>
     {busy&&<Btn label={t("Stop","Arrêter")} icon={Square} onClick={()=>{stop.current=true;}}/>}</div></>}
  </div></dialog>;
}
