"use client";
/**
 * The HR dialogs "Add staff member" and "Department and role" around the shared fields (DepartmentRoleFields.tsx).
 * Adding a person has two parts, the staff record and the post. When the first is saved and the second is refused, only the second is sent again.
 */
import {facilityToday} from "../../../lib/facility-profile";
import {DateInput} from "../../ui/DateInput";
import {Check,RefreshCw,X} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import {call,newKey,type Failure} from "../../../lib/hr/client";
import {choiceProblem,departmentRoleBody,NO_CHOICE,outcomeLines,presentHolder,stableKey,type DepartmentChoice,type OutcomeLine} from "../../../lib/hr/department-role";
import {containDialogFocus} from "../../../lib/ui/dialog";
import {refusedWith} from "../../../lib/clinical/server-message";
import {LOST_CODE} from "../../../lib/answer-lost";
import {DwNote} from "../dw/Dw";
import {Btn} from "./blocks";
import {DepartmentRoleFields,refusalWords,sendDepartmentRole,useDepartmentLists} from "./DepartmentRoleFields";
import {usePeople} from "./Frame";
import styles from "./people.module.css";

/** What was really saved, one line per part; a part that waits is marked as waiting. */
export function OutcomeNotes({lines}:{lines:OutcomeLine[]}){return <>{lines.map(l=><DwNote key={l.text} tone={l.tone}>{l.text}</DwNote>)}</>;}

/** The last word is taken as the family name; the person who enters it sees both boxes and corrects them. */
export const namesOf=(full:string)=>{const w=full.trim().split(/\s+/).filter(Boolean);return {given:w.slice(0,-1).join(" "),family:w.at(-1)??""};};
type Saved={id:string;version:number;name:string;number:string};
type Existing={id:string;version:number;name:string;number:string;status:string;departmentId:string};
/** "Add staff member" (no `person`), or "Department and role" of somebody already on file. */
export function DepartmentRoleDialog({person,candidate,departmentId,onClose,onSaved}:{person?:Existing;/** the department the page shows now: a new person is most often added to it */departmentId?:string;/** the full name of an accepted candidate */candidate?:string;onClose:()=>void;onSaved:()=>void}){
 const {lang,t,say}=usePeople();
 const ref=useRef<HTMLDialogElement>(null);
 const lists=useDepartmentLists();
 const [who,setWho]=useState({...namesOf(candidate??""),hire:facilityToday(),cls:"STANDARD",number:""});
 const [choice,setChoice]=useState<DepartmentChoice>({...NO_CHOICE,departmentId:person?.departmentId??departmentId??""});
 const [saved,setSaved]=useState<Saved|null>(null);
 const [failure,setFailure]=useState<Failure|null>(null);const [busy,setBusy]=useState(false);
 const [done,setDone]=useState<OutcomeLine[]|null>(null);
 const personKey=useMemo(()=>stableKey(newKey),[]);const roleKey=useMemo(()=>stableKey(newKey),[]);const startKey=useMemo(()=>stableKey(newKey),[]);
 const starting=person?person.status==="ONBOARDING":true;
 // HR creates the record with its department and position; the position is asked again only when an existing person moves.
 const positionNeeded=person?choice.departmentId!==person.departmentId:true;
 const letters=lists.org?.departments.find(d=>d.id===choice.departmentId)?.staffIdLetters;
 const holder=presentHolder(choice,lists.leads.find(d=>d.id===choice.departmentId),person?.id??saved?.id);
 // A department with one position only leaves nothing to choose.
 useEffect(()=>{if(!positionNeeded||choice.positionId||!choice.departmentId)return;
  const own=(lists.org?.positions??[]).filter(p=>p.departmentId===choice.departmentId);
  if(own.length===1)setChoice(c=>({...c,positionId:own[0].id}));},[lists.org,choice.departmentId,choice.positionId,positionNeeded]);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();d?.querySelector<HTMLElement>("input,select")?.focus();},[]);
 const missing=person||saved?null:!who.given.trim()?t("Fill in: Given name","À remplir : Prénom"):!who.family.trim()?t("Fill in: Family name","À remplir : Nom"):!who.hire?t("Fill in: Hired on","À remplir : Embauché le"):null;
 const problem=lists.phase==="failed"?t("The list of departments could not be read, so nothing can be saved.","La liste des services n’a pas pu être lue ; rien ne peut être enregistré."):missing??choiceProblem(choice,{holder,positionNeeded,starting},t);
 /** A new person can start only when somebody else in Human Resources has approved it. The request goes out by itself with the record:
  *  otherwise the person stayed in "Onboarding" and nobody was told. A failure is said; the staff file offers the same request again. */
 const askStart=async(file:Saved|Existing):Promise<OutcomeLine[]>=>{
  if(person)return [];
  const head=await call<{version:number}>("GET",`staff/${file.id}`);
  const body={expectedVersion:head.ok?head.data.version:file.version,kind:"ACTIVATE",effectiveDate:who.hire,reason:t("Start of work","Prise de service"),toDepartmentId:null,toPositionId:null};
  const r=await call("POST",`staff/${file.id}/changes`,{key:startKey(body),body});
  return r.ok||r.code==="duplicate_record"?[]:[{tone:"warn",text:LOST_CODE.test(r.code)?t("We do not know yet whether the start of work was sent for approval. Open the staff file: it shows the request, or press Start work.","Nous ne savons pas encore si la prise de service a été envoyée pour approbation. Ouvrez le dossier : il montre la demande, sinon appuyez sur Prise de service."):t("The start of work was not sent for approval. Open the staff file and press Start work.","La prise de service n’a pas été envoyée pour approbation. Ouvrez le dossier et appuyez sur Prise de service.")}];
 };
 /** A new person with every part saved: the form closes and the page says so, like every other form. A part that waits for somebody stays on screen. */
 const finish=(file:Saved|Existing,lines:OutcomeLine[])=>{
  if(!person&&lines.every(l=>l.tone==="ok")){say(t("Staff record saved: ","Fiche enregistrée : ")+file.name+" · "+file.number+". "+t("The person starts as Onboarding; the start of work waits for approval by Human Resources or the director.","La personne commence en intégration ; la prise de service attend l’approbation des Ressources humaines ou de la direction."));onClose();return;}
  setDone(lines);
 };
 async function submit(e:React.FormEvent){
  e.preventDefault();if(problem||busy)return;
  setBusy(true);setFailure(null);
  let target:Saved|Existing|null=person??saved;
  if(!target){
   const body={staffNumber:who.number.trim()||null,givenName:who.given.trim(),familyName:who.family.trim(),departmentId:choice.departmentId,positionId:choice.positionId,hireDate:who.hire,classification:who.cls,userRef:null};
   const r=await call<{id:string;version:number;staffNumber:string}>("POST","staff",{key:personKey(body),body});
   if(!r.ok){setBusy(false);setFailure(r);return;}
   target={id:r.data.id,version:r.data.version,number:r.data.staffNumber,name:`${who.given.trim()} ${who.family.trim()}`};
   setSaved(target);onSaved();
   if(choice.role==="MEMBER"){const start=await askStart(target);setBusy(false);onSaved();finish(target,[{tone:"ok",text:t("The department is saved.","Le service est enregistré.")},...start]);return;}
  }
  // The version guards a record somebody has open; after this dialog has just made the record there is nobody else to guard against.
  const version=person?.version??null;
  const r=await sendDepartmentRole(target.id,choice,roleKey(departmentRoleBody(choice,version)),version);
  if(!r.ok){setBusy(false);setFailure(r);if(r.kind==="conflict")lists.reload();return;}
  const start=await askStart(target);setBusy(false);
  onSaved();finish(target,[...outcomeLines(r.data,t),...start]);
 }
 const title=person?t("Department and role","Service et rôle"):t("Add staff member","Ajouter un employé");
 const known=person??saved;
 return <dialog ref={ref} className={styles.dialog} aria-labelledby="hrp-dept-title" onKeyDown={containDialogFocus} onClose={onClose} onCancel={e=>{e.preventDefault();onClose();}}>
  <form className="cx-form" onSubmit={e=>void submit(e)} noValidate>
   <div className="ch"><h2 id="hrp-dept-title">{title}</h2><Btn label={t("Close","Fermer")} icon={X} onClick={onClose}/></div>
   {person&&<p className="fnote">{person.name} · {person.number}</p>}
   {saved&&<DwNote tone="ok">{t("The staff record is saved: ","La fiche de l’employé est enregistrée : ")}<b>{saved.name}</b> · {saved.number}. {t("The person starts as Onboarding; the start of work waits for approval by Human Resources or the director.","La personne commence en intégration ; la prise de service attend l’approbation des Ressources humaines ou de la direction.")}</DwNote>}
   {!known&&<>
    <label><span>{t("Given name","Prénom")} *</span><input value={who.given} maxLength={200} required onChange={e=>setWho({...who,given:e.target.value})}/></label>
    <label><span>{t("Family name","Nom")} *</span><input value={who.family} maxLength={200} required onChange={e=>setWho({...who,family:e.target.value})}/></label></>}
   {!done&&<DepartmentRoleFields lists={lists} value={choice} onChange={v=>{setChoice(v);setFailure(null);}} t={t} staffId={known?.id} positionNeeded={positionNeeded} starting={starting} disabled={busy}/>}
   {!known&&<>
    <label><span>{t("Hired on","Embauché le")} *</span><DateInput type="date" value={who.hire} required onChange={e=>setWho({...who,hire:e.target.value})}/></label>
    <p className="fnote">{t("The staff ID is given when you save","Le matricule est donné à l’enregistrement")}{letters?t(`; it starts with ${letters}.`,` ; il commence par ${letters}.`):"."}</p>
    {/* Rarely changed: the usual answers are already in. */}
    <details><summary>{t("More details","Plus de détails")}</summary>
    <label><span>{t("Classification","Classification")} *</span><select value={who.cls} onChange={e=>setWho({...who,cls:e.target.value})}><option value="STANDARD">{t("Standard","Standard")}</option><option value="CONFIDENTIAL">{t("Confidential","Confidentiel")}</option></select></label>
    <label><span>{t("Staff ID (empty: generated)","Matricule (vide : généré)")}</span><input value={who.number} maxLength={40} onChange={e=>setWho({...who,number:e.target.value})}/></label></details></>}
   {lists.phase==="failed"&&<p className={styles.err} role="alert">{lists.failure?refusalWords(lang,lists.failure):""} <button type="button" className="lnk" onClick={lists.reload}>{t("Try again","Réessayer")}</button></p>}
   {failure&&<p className={styles.err} role="alert">{refusedWith(saved?t("The role in the department is not saved. ","Le rôle dans le service n’est pas enregistré. "):"",failure.code,refusalWords(lang,failure))}</p>}
   {done?<><OutcomeNotes lines={done}/><Btn kind="p" label={t("Done","Terminé")} icon={Check} onClick={onClose}/></>
    :<><button type="submit" className="button-primary b wide" disabled={!!problem||busy} aria-describedby={problem?"hrp-dept-reason":undefined}>{saved?<RefreshCw aria-hidden="true"/>:<Check aria-hidden="true"/>}<span>{saved?t("Save the role in the department again","Enregistrer à nouveau le rôle dans le service"):t("Save","Enregistrer")}</span></button>
     {problem&&<p id="hrp-dept-reason" className={styles.reason}>{problem}</p>}
     {saved&&<p className="fnote">{t("Only this part is sent again; no second staff record is made. You can also close and do it later from the staff file, under Work and career.","Seule cette partie est renvoyée ; aucune seconde fiche n’est créée. Vous pouvez aussi fermer et le faire plus tard depuis le dossier, sous Poste et carrière.")}</p>}</>}
  </form>
 </dialog>;
}
