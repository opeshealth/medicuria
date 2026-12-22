"use client";
/**
 * The department part of "Open workforce account": which department, and member, head or assistant head. The account belongs to the identity service, the
 * department to HR, so they are two saves. When the account request is saved and the department is refused, the panel says so and sends only the department
 * again; it never makes a second account. What waits for an approval is shown as waiting.
 */
import {Building2,RefreshCw,X} from "lucide-react";
import {useEffect,useMemo,useState,type ReactElement,type ReactNode} from "react";
import {call,newKey} from "../../lib/hr/client";
import {choiceProblem,departmentRoleBody,NO_CHOICE,outcomeLines,presentHolder,stableKey,type DepartmentChoice,type OutcomeLine} from "../../lib/hr/department-role";
import {DepartmentRoleFields,refusalWords,sendDepartmentRole,useDepartmentLists} from "../hr/people/DepartmentRoleFields";
import {Button,Field,FormActions,FormError,FormSection,Panel} from "../dashboards/kit";
import styles from "../../app/workforce/access-admin/access-admin.module.css";

type Person={id:string;user_ref:string|null;display_name:string;department:string|null};
/** present: the department HR had for the person when the account was sent (the form is cleared after that). */
type Open={staffId:string|null;present:string;name:string;lines:OutcomeLine[]|null;error:string};

export function useDepartmentStep(on:boolean,lang:"en"|"fr",subject:string){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const lists=useDepartmentLists(on);
 const [people,setPeople]=useState<Person[]|null>(null);
 const [choice,setChoice]=useState<DepartmentChoice>(NO_CHOICE);
 const [open,setOpen]=useState<Open|null>(null);const [busy,setBusy]=useState(false);
 const key=useMemo(()=>stableKey(newKey),[]);
 useEffect(()=>{if(!on)return;const c=new AbortController();
  void call<{items:Person[]}>("GET","staff-directory",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setPeople(r.ok?r.data.items:[]);});
  return()=>c.abort();},[on]);
 const person=people?.find(p=>p.user_ref===subject);
 // the department HR has for this person today; the position is asked only when another one is chosen
 const present=lists.org?.departments.find(d=>d.name===person?.department)?.id??"";
 useEffect(()=>{if(subject)setChoice({...NO_CHOICE,departmentId:present});},[subject,present]);
 const leads=lists.leads.find(d=>d.id===choice.departmentId);
 const staffId=open?.staffId??person?.id??null;
 const positionNeeded=!!choice.departmentId&&choice.departmentId!==(open?.present??present);
 const readable=lists.phase==="ready";
 const check=()=>choiceProblem(choice,{holder:presentHolder(choice,leads,staffId),positionNeeded},t);
 /** What the account form must still ask before it is sent. Where this job cannot read the HR lists the account is not held back; the panel says what is left. */
 const problem=():string|null=>open&&!open.lines&&open.staffId?t("Finish or close the department step above first.","Terminez ou fermez d’abord l’étape du service ci-dessus."):lists.phase==="loading"?t("The list of departments is still loading. Try again in a moment.","La liste des services se charge encore. Réessayez dans un instant."):readable?check():null;
 const send=async(id:string,name:string,c:DepartmentChoice,was:string)=>{
  setBusy(true);
  const r=await sendDepartmentRole(id,c,key(departmentRoleBody(c)));
  setBusy(false);
  if(!r.ok){setOpen({staffId:id,present:was,name,lines:null,error:refusalWords(lang,r)});if(r.kind==="conflict")lists.reload();return;}
  setOpen({staffId:id,present:was,name,lines:outcomeLines(r.data,t),error:""});setChoice(NO_CHOICE);lists.reload();
 };
 /** Called before the account is sent (the form is cleared afterwards); the returned step runs once the account request is saved. */
 const prepare=(name:string)=>{const id=person?.id??null,c=choice,was=present;return async()=>{
  if(id&&readable)await send(id,name,c,was);
  else setOpen({staffId:null,present:was,name,lines:null,error:readable?t("This person has no staff record in HR yet.","Cette personne n’a pas encore de fiche aux RH."):t("Your job cannot read or change departments in HR.","Votre poste ne permet pas de lire ou modifier les services aux RH.")});
 };};
 const wrap=(o:{label:string;required:boolean;hint?:string;control:ReactNode})=><Field key={o.label} lang={lang} label={o.label} required={o.required} hint={o.hint}>{o.control as ReactElement<Record<string,unknown>>}</Field>;
 const note=(_tone:"warn"|undefined,children:ReactNode)=><p role="note" className={styles.note}>{children}</p>;
 const inputs=<DepartmentRoleFields lists={lists} value={choice} onChange={setChoice} t={t} staffId={staffId} positionNeeded={positionNeeded} disabled={busy} wrap={wrap} note={note}/>;
 const legend=t("Department","Service");
 const fields=<FormSection legend={legend} columns={2}>{readable||lists.phase==="loading"?inputs:<p role="note" className={styles.note}>{lists.failure?.kind==="forbidden"
  ?t("Your job cannot read the departments of HR. The account can still be asked for; HR then records the department and the role in it on the person’s staff file, under Work and career.","Votre poste ne permet pas de lire les services des RH. Le compte peut être demandé ; les RH enregistrent ensuite le service et le rôle sur le dossier de la personne, sous Poste et carrière.")
  :<>{t("The list of departments could not be read.","La liste des services n’a pas pu être lue.")} <button type="button" className="button-secondary" onClick={lists.reload}><RefreshCw aria-hidden="true"/>{t("Try again","Réessayer")}</button></>}</p>}</FormSection>;
 const stillOpen=!!open&&!open.lines;
 const panel=open&&<Panel title={t("Department of ","Service de ")+open.name}>
  <p role="status" className={styles.note}>{t("The account request is saved. It waits for a second person to verify it.","La demande de compte est enregistrée. Une seconde personne doit la vérifier.")}</p>
  {open.lines?<>{open.lines.map(l=><p key={l.text} role="status" className={styles.note}><b>{l.tone==="warn"?t("Waiting: ","En attente : "):t("Saved: ","Enregistré : ")}</b>{l.text}</p>)}
    <div><Button icon={X} onClick={()=>setOpen(null)}>{t("Close","Fermer")}</Button></div></>
   :<form className="form-stack" noValidate aria-label={t("Save the department","Enregistrer le service")} onSubmit={e=>{e.preventDefault();if(!open.staffId||busy)return;const p=check();if(p){setOpen({...open,error:p});return;}void send(open.staffId,open.name,choice,open.present);}}>
    <FormError message={t("The department is not saved. ","Le service n’est pas enregistré. ")+open.error}/>
    {open.staffId?<><FormSection legend={legend} columns={2}>{inputs}</FormSection>
     <p role="note" className={styles.note}>{t("Only the department is sent again. No second account is made.","Seul le service est renvoyé. Aucun second compte n’est créé.")}</p>
     <FormActions primary={t("Save the department again","Enregistrer à nouveau le service")} icon={<Building2 aria-hidden="true"/>} busy={busy} secondary={<Button icon={X} onClick={()=>setOpen(null)}>{t("Leave it to HR","Laisser aux RH")}</Button>}/></>
     :<><p role="note" className={styles.note}>{t("HR records it on the person’s staff file, under Work and career.","Les RH l’enregistrent sur le dossier de la personne, sous Poste et carrière.")}</p><div><Button icon={X} onClick={()=>setOpen(null)}>{t("Close","Fermer")}</Button></div></>}
   </form>}
 </Panel>;
 // while a department step is open its panel holds the fields; the account form asks for them again once it is closed
 return {fields:stillOpen&&open?.staffId?null:fields,panel,problem,prepare};
}
