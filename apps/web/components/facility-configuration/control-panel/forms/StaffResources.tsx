"use client";
/** Whose shifts reach which clinic, room or person (m02.staffResourceMap): one link is added, moved or switched off at a time, with the version that was read. */
import {Link2,UserRoundCheck,UserRoundX} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {api,uuid,type Row} from "../../../../lib/scheduling/client";
import {Field,FormActions,FormError,FormSection,InFrontDialog,StateMessage} from "../../../dashboards/kit";
import {HeadAction,PanelHead} from "../../../ui/PanelHead";
import type {Mapping} from "../../../scheduling/RosterPanel";
import {ResourceSelect,resourceName,type ResourceList} from "../../../scheduling/pickers";
import {words} from "../parts";
import {Reading,formStyles as styles,refusedWords,savedWords,useSend,type FormProps} from "./patient-parts";

export function StaffResources({locale,onSaved}:FormProps){
 const tr=words(locale),staff=useStaffDirectory();
 const [resources,setResources]=useState<ResourceList>({rows:[],ready:false,failure:null});
 const [links,setLinks]=useState<Mapping[]|"loading"|"denied"|"failed">("loading");
 const [person,setPerson]=useState(""),[resource,setResource]=useState(""),[error,setError]=useState(""),[done,setDone]=useState("");
 const {busy,send}=useSend();
 /** The form that links a staff member: open in front of the list, from the button above it. */
 const [linking,setLinking]=useState(false);
 const load=useCallback(async()=>{
  setLinks("loading");
  const [r,l]=await Promise.all([api<Row[]>("GET","resources",{query:{limit:100}}),api<{items:Mapping[]}>("GET","staff-resources")]);
  setResources(r.ok&&Array.isArray(r.data)?{rows:r.data,ready:true,failure:null}:{rows:[],ready:false,failure:{status:r.status,code:r.ok?"invalid_response":r.error}});
  setLinks(l.ok&&Array.isArray(l.data.items)?l.data.items:!l.ok&&(l.status===401||l.status===403)?"denied":"failed");
 },[]);
 useEffect(()=>{void load();},[load]);
 if(typeof links==="string")return <Reading state={links} locale={locale} retry={()=>void load()}/>;
 const nameOf=(ref:string)=>staff.find(ref)?.displayName??(staff.phase==="loading"?"…":tr("Staff member not in the directory","Membre du personnel absent de l’annuaire"));
 const save=async(staffRef:string,resourceId:string,active:boolean)=>{
  setError("");setDone("");
  if(!uuid.test(staffRef)||!uuid.test(resourceId)){setError(tr("Choose a staff member and a clinic or person.","Choisissez un membre du personnel et une consultation ou une personne."));return;}
  const body={staffRef,resourceId,active,expectedVersion:links.find(l=>l.staffRef===staffRef)?.version??0};
  const r=await send(JSON.stringify(body),async key=>api("POST","staff-resources",{body,idempotencyKey:key}));
  if(r.ok||r.status===409)await load();
  if(r.ok){setPerson("");setResource("");setLinking(false);setDone(savedWords(locale));onSaved(false);return;}
  setError(refusedWords(r,locale));
 };
 return <div className="form-stack">
  <PanelHead actions={<HeadAction primary hook="staff-resource-link" label={tr("Link a staff member","Lier un membre du personnel")} icon={Link2} onClick={()=>{setError("");setLinking(true);}}/>}>{null}</PanelHead>
  {!linking&&<FormError message={error||null}/>}
  {links.length===0?<StateMessage kind="empty" lang={locale} message={tr("No staff member is linked yet.","Aucun membre du personnel n’est encore lié.")}/>:
   <div className={styles.scroll} role="region" tabIndex={0} aria-label={tr("Linked staff","Personnel lié")}><table className="list-rows">
    <thead><tr><th scope="col">{tr("Staff member","Membre du personnel")}</th><th scope="col">{tr("Clinic, room or person","Consultation, salle ou personne")}</th><th scope="col">{tr("State","État")}</th><th scope="col">{tr("Change","Changement")}</th></tr></thead>
    <tbody>{links.map(l=><tr key={l.staffRef}><td>{nameOf(l.staffRef)}</td><td>{resourceName(resources.rows.find(r=>r.id===l.resourceId),locale)}</td><td>{l.active?tr("Linked","Lié"):tr("Switched off","Désactivé")}</td>
     <td data-action=""><button type="button" className="button-secondary" disabled={busy} onClick={()=>void save(l.staffRef,l.resourceId,!l.active)}>{l.active?<UserRoundX aria-hidden="true"/>:<UserRoundCheck aria-hidden="true"/>}{l.active?tr("Switch off","Désactiver"):tr("Switch on","Réactiver")}<span className="visually-hidden">: {nameOf(l.staffRef)}</span></button></td></tr>)}</tbody></table></div>}
  <p role="status" aria-live="polite">{done}</p>
  <InFrontDialog open={linking} onClose={()=>setLinking(false)} title={tr("Link a staff member","Lier un membre du personnel")} icon={Link2} lang={locale} busy={busy}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save(person,resource,true);}}>
   <FormSection legend={tr("Link a staff member","Lier un membre du personnel")} columns={2} note={tr("Somebody already linked is moved to the new choice.","Une personne déjà liée passe au nouveau choix.")}>
    <Field lang={locale} label={tr("Staff member","Membre du personnel")} required hint={staff.phase==="failed"?tr("The staff list could not be read.","La liste du personnel n’a pas pu être lue."):undefined}><select value={person} onChange={e=>setPerson(e.target.value)}><option value="">{tr("Choose","Choisir")}</option>
     {staff.entries.filter(e=>e.userRef&&uuid.test(e.userRef)).map(e=><option key={e.id} value={e.userRef!}>{e.displayName}{e.role?" · "+e.role:""}</option>)}</select></Field>
    <ResourceSelect label={tr("Clinic, room or person","Consultation, salle ou personne")} lang={locale} list={resources} value={resource} onChange={setResource} required/>
   </FormSection>
   {linking&&<FormError message={error||null}/>}
   <FormActions primary={tr("Save the link","Enregistrer le lien")} icon={<Link2 aria-hidden="true"/>} busy={busy}/>
  </form>
  </InFrontDialog>
 </div>;
}
