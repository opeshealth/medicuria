"use client";
/** The text of the messages the platform sends: every text with its versions, and a new version that waits until somebody puts it in use:
 * another person than its author, unless the hospital lets the author do it. */
import {Check,Pencil,Plus,Send} from "lucide-react";
import {useState} from "react";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {MESSAGE_FIELDS,mayPutInUse,messageGroups,messageTextBody,type MessageRow} from "../../../../lib/facility-configuration/office-forms";
import {Badge,Field,FormActions,FormSection,RequiredNote,StateMessage} from "../../../dashboards/kit";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import {api} from "../../../notifications/NotificationWorkbench";
import {words} from "../parts";
import {Outcome,Unread,formStyles as styles,useRead,useSure,type FormProps} from "./governed";

const PATH="connectors/M37/templates",NEW="";
const SAYS:Record<(typeof MESSAGE_FIELDS)[number],[string,string]>={reference:["Reference","Référence"],dueAt:["Due time","Échéance"],severity:["Urgency","Urgence"],facility:["Hospital","Hôpital"]};
const LANGUAGE={en:"English",fr:"Français"} as const;

export function MessageTemplates({locale,onSaved}:FormProps){
 const tr=words(locale),staff=useStaffNames(),{answer,load}=useRead<MessageRow[]>("/api/operations/proxy/"+PATH),{sure,dialog}=useSure(locale);
 const [pick,setPick]=useState(NEW),[v,setV]=useState({name:"",locale:locale as string,text:""}),[tried,setTried]=useState(false);
 const [busy,setBusy]=useState(false),[done,setDone]=useState(""),[error,setError]=useState("");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const groups=messageGroups(answer.data),names=[...new Set(groups.map(g=>g.name))];
 // Putting a text in use answers without content, which the client of the notifications page understands.
 const run=async(path:string,body:object,said:string)=>{
  if(busy)return false;
  setBusy(true);setDone("");setError("");
  const r=await api("POST",path,body);setBusy(false);
  if(r.ok){setDone(said);await load();onSaved();return true;}
  setError(r.status===0?tr("The answer was lost. Look at the list before you send it again.","La réponse s’est perdue. Regardez la liste avant de renvoyer."):serverMessage(r.error,locale));void load();
  return false;
 };
 const start=(name:string,language:string,text:string)=>{setPick(names.includes(name)?name:NEW);setV({name,locale:language,text});setTried(false);setDone("");setError("");};
 const choose=(name:string)=>{const now=groups.find(g=>g.name===name&&g.locale===v.locale);start(name,v.locale,(now?.rows.find(r=>r.state==="ACTIVE")??now?.rows[0])?.body??"");};
 const save=async()=>{setTried(true);const body=messageTextBody(v);if(body&&await run(PATH,body,tr("Saved as a new version. It is sent once it is put in use.","Enregistré comme nouvelle version. Elle est envoyée une fois mise en usage.")))start(NEW,v.locale,"");};
 const use=async(r:MessageRow)=>{
  if(await sure({title:tr("Put this text in use?","Mettre ce texte en usage ?"),message:r.templateRef+" ("+LANGUAGE[r.locale]+", "+tr("version ","version ")+r.version+"): "+r.body,confirmLabel:tr("Put in use","Mettre en usage"),cancelLabel:tr("Cancel","Annuler")}))
   await run(PATH+"/activate",{templateRef:r.templateRef,locale:r.locale,version:r.version},tr("In use for the next messages.","En usage pour les prochains messages."));
 };
 const state={ACTIVE:tr("In use","En usage"),WAITING:tr("Waiting","En attente"),EARLIER:tr("Earlier","Précédente")};
 return <div className={styles.stack}>
  {groups.length===0?<StateMessage kind="empty" message={tr("No text yet. Write the first one below.","Aucun texte. Écrivez le premier ci-dessous.")}/>:groups.map(g=><section key={g.name+g.locale} className={styles.version} aria-label={g.name+", "+LANGUAGE[g.locale]}>
   <h3 className={styles.title}>{g.name} · {LANGUAGE[g.locale]}</h3>
   {g.rows.map(r=><div key={r.version} className={styles.stack}>
    <p lang={r.locale}><Badge tone={r.state==="ACTIVE"?"good":undefined}>{state[r.state]}</Badge> {tr("Version","Version")} {r.version}: {r.body}</p>
    {r.state!=="ACTIVE"&&(!mayPutInUse(r)?<p className={styles.note}>{tr("You wrote this. Another person puts it in use.","Vous l’avez écrit. Une autre personne le met en usage.")}</p>
     :<><p className={styles.note}>{tr("Written by","Écrit par")}: {staffName(staff,r.createdBy,locale)}</p><div className={styles.buttons}><button type="button" className="button-secondary" disabled={busy} aria-label={tr("Put in use","Mettre en usage")+": "+g.name+", "+LANGUAGE[g.locale]+", "+r.version} onClick={()=>void use(r)}><Check aria-hidden="true"/>{tr("Put in use","Mettre en usage")}</button></div></>)}
   </div>)}
   <div className={styles.buttons}><button type="button" className="button-secondary" disabled={busy} aria-label={tr("Write a new version","Écrire une nouvelle version")+": "+g.name+", "+LANGUAGE[g.locale]} onClick={()=>{start(g.name,g.locale,g.rows[0].body);document.getElementById("message-text")?.focus();}}><Pencil aria-hidden="true"/>{tr("Write a new version","Écrire une nouvelle version")}</button></div>
  </section>)}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={locale}/>
   <FormSection legend={tr("Write a text","Écrire un texte")} columns={2} note={tr("Never write a patient's name or illness in a message.","N’écrivez jamais le nom ni la maladie d’un patient dans un message.")}>
    <Field lang={locale} label={tr("Text","Texte")} required><select value={pick} onChange={e=>choose(e.target.value)}><option value={NEW}>{tr("A new text","Un nouveau texte")}</option>{names.map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
    <Field lang={locale} label={tr("Language","Langue")} required><select value={v.locale} onChange={e=>setV({...v,locale:e.target.value})}><option value="en">English</option><option value="fr">Français</option></select></Field>
    {pick===NEW&&<Field lang={locale} label={tr("Name of the new text","Nom du nouveau texte")} required wide error={tried&&!v.name.trim()?tr("Give the text a name.","Donnez un nom au texte."):null}><input value={v.name} maxLength={160} autoComplete="off" onChange={e=>setV({...v,name:e.target.value})}/></Field>}
    <Field lang={locale} label={tr("Message","Message")} required wide hint={v.text.length+" / 480"} error={tried&&v.name.trim()&&!messageTextBody(v)?tr("Write 1 to 480 characters, without < or >. Between double braces only the four fields below are allowed.","Écrivez 1 à 480 caractères, sans < ni >. Entre doubles accolades, seuls les quatre champs ci-dessous sont permis."):null}><textarea id="message-text" rows={4} maxLength={480} value={v.text} onChange={e=>setV({...v,text:e.target.value})}/></Field>
    <div className={"field-wide "+styles.buttons} role="group" aria-label={tr("Add a field to the message","Ajouter un champ au message")}>{MESSAGE_FIELDS.map(f=><button key={f} type="button" className="button-secondary" onClick={()=>setV({...v,text:(v.text+"{{"+f+"}}").slice(0,480)})}><Plus aria-hidden="true"/>{tr(...SAYS[f])}</button>)}</div>
   </FormSection>
   <Outcome done={done} error={error}/>
   <FormActions primary={tr("Save the text","Enregistrer le texte")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  {dialog}
 </div>;
}
