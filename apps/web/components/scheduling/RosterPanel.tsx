"use client";
/**
 * PA-08 Roster and shifts, on the Resource availability screen. Built only on the scheduling routes that exist:
 *  - GET  roster/shifts?resourceId&from&to&limit  (m02:read) the shifts the published HR roster put on one resource, at most 31 days;
 *  - GET  staff-resources                          (m02:read) which staff member's shifts reach which resource;
 *  - POST staff-resources                          (m02:facility_settings) link, move or switch off one staff member, optimistic version.
 * Shifts themselves are written only by the HR roster feed (machine to machine, m02:roster_ingest); this screen never creates or revokes one.
 * One idempotency key per user intent; a stale version reloads the list and shows the shared EN/FR banner. No clinical values.
 */
import {DateInput} from "../ui/DateInput";
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,Link2,RefreshCw,UserRoundCheck,UserRoundX} from "lucide-react";
import {uuidV4} from "../../lib/uuid";
import {serverMessage} from "../../lib/clinical/server-message";
import {api,uuid} from "../../lib/scheduling/client";
import type {StaffDirectory} from "../../lib/hr/staff-directory";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {Field,FormActions,FormSection,InFrontDialog} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {ResourceSelect,resourceName,type ResourceList} from "./pickers";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import styles from "../../app/workforce/scheduling/scheduling.module.css";
import act from "../shared-pickers/actions.module.css";

type Lang="en"|"fr";
export type Shift={id:string;staffRef:string;startsAt:string;endsAt:string;qualifications:string[];source:string};
export type Mapping={staffRef:string;resourceId:string;active:boolean;version:number;updatedBy:string;updatedAt:string};

const TEXT={
 en:{title:"Roster and shifts",intro:"Shifts come from the published staff roster. Change a shift in the staff roster; here you choose which staff member's shifts reach which resource.",
  shifts:"Shifts on this resource",resource:"Resource",week:"Week starting",prev:"Previous week",next:"Next week",reload:"Reload",
  chooseResource:"Choose a resource to see its shifts.",noShifts:"No shifts on the roster for this resource in this week.",
  staff:"Staff member",starts:"Starts",ends:"Ends",skills:"Qualifications",source:"Source",published:"Published staff roster",feed:"Roster feed",none:"None",
  more:"Only the first 100 shifts are shown. Choose a shorter period to see the rest.",
  links:"Staff linked to resources",noLinks:"No staff member is linked to a resource yet.",status:"Status",active:"Linked",inactive:"Switched off",
  changed:"Last changed",by:"by",unknownStaff:"Staff member not in the directory",directoryFailed:"Staff names could not be loaded.",
  link:"Link a staff member",linkNote:"Only staff members with a sign-in account can be linked: the roster names shifts by account.",
  choose:"Choose…",save:"Save link",saving:"Saving…",switchOff:"Switch off",switchOn:"Switch on",done:"Saved.",
  offline:"You are offline. Nothing was sent.",required:"Choose a staff member and a resource."},
 fr:{title:"Planning et postes",intro:"Les postes viennent du planning du personnel publié. Modifiez un poste dans le planning du personnel ; ici, vous choisissez vers quelle ressource vont les postes de chaque membre du personnel.",
  shifts:"Postes sur cette ressource",resource:"Ressource",week:"Semaine du",prev:"Semaine précédente",next:"Semaine suivante",reload:"Actualiser",
  chooseResource:"Choisissez une ressource pour voir ses postes.",noShifts:"Aucun poste au planning pour cette ressource cette semaine.",
  staff:"Membre du personnel",starts:"Début",ends:"Fin",skills:"Qualifications",source:"Source",published:"Planning du personnel publié",feed:"Flux de planning",none:"Aucune",
  more:"Seuls les 100 premiers postes sont affichés. Choisissez une période plus courte pour voir les autres.",
  links:"Personnel lié aux ressources",noLinks:"Aucun membre du personnel n’est encore lié à une ressource.",status:"État",active:"Lié",inactive:"Désactivé",
  changed:"Dernière modification",by:"par",unknownStaff:"Membre du personnel absent de l’annuaire",directoryFailed:"Les noms du personnel n’ont pas pu être chargés.",
  link:"Lier un membre du personnel",linkNote:"Seuls les membres du personnel ayant un compte de connexion peuvent être liés : le planning désigne les postes par compte.",
  choose:"Choisir…",save:"Enregistrer le lien",saving:"Enregistrement…",switchOff:"Désactiver",switchOn:"Réactiver",done:"Enregistré.",
  offline:"Vous êtes hors ligne. Rien n’a été envoyé.",required:"Choisissez un membre du personnel et une ressource."},
} as const;

const DAY=86400000;
/** Local midnight of a yyyy-mm-dd date; null when the value is not a real date. */
export function weekWindow(start:string):{from:string;to:string}|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start))return null;
 const [y,m,d]=start.split("-").map(Number);
 const from=new Date(y,m-1,d);
 if(Number.isNaN(from.getTime())||from.getMonth()!==m-1)return null;
 return {from:from.toISOString(),to:new Date(from.getTime()+7*DAY).toISOString()};
}
export function shiftDate(start:string,days:number):string{
 const w=weekWindow(start);const base=w?new Date(w.from):new Date();
 const next=new Date(base.getFullYear(),base.getMonth(),base.getDate()+days);
 return next.getFullYear()+"-"+String(next.getMonth()+1).padStart(2,"0")+"-"+String(next.getDate()).padStart(2,"0");
}
export const sourceLabel=(source:string,lang:Lang)=>source==="m24-roster"?TEXT[lang].published:TEXT[lang].feed;

/** Shifts of a doctor or room for one week, and which member of staff belongs to which resource. */
export function RosterPanel({lang,resources,staff,online,when}:{lang:Lang;resources:ResourceList;staff:StaffDirectory;online:boolean;when:(iso:string)=>string}){
 const t=TEXT[lang];
 const [resourceId,setResourceId]=useState("");
 const [week,setWeek]=useState(()=>shiftDate("",0));
 const [shifts,setShifts]=useState<Shift[]|null>(null);
 const [shiftFailure,setShiftFailure]=useState<ReadFailure|null>(null);
 const [maps,setMaps]=useState<Mapping[]|null>(null);
 const [mapFailure,setMapFailure]=useState<ReadFailure|null>(null);
 const [pick,setPick]=useState({staffRef:"",resourceId:""});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [stale,setStale]=useState(false);
 const [tick,setTick]=useState(0);
 /** The form that links a staff member: open in front of the lists, from the button of the panel head. */
 const [linking,setLinking]=useState(false);
 const intents=useRef<Record<string,string>>({});

 useEffect(()=>{
  setShifts(null);setShiftFailure(null);
  const w=weekWindow(week);
  if(!uuid.test(resourceId)||!w)return;
  const c=new AbortController();
  void api<{shifts:Shift[]}>("GET","roster/shifts",{query:{resourceId,from:w.from,to:w.to,limit:100},signal:c.signal}).then(r=>{
   if(c.signal.aborted)return;
   if(r.ok)setShifts(Array.isArray(r.data.shifts)?r.data.shifts:[]);else setShiftFailure({status:r.status,code:r.error});
  });
  return()=>c.abort();
 },[resourceId,week,tick]);

 const loadMaps=useCallback((signal?:AbortSignal)=>{
  setMapFailure(null);
  return api<{items:Mapping[]}>("GET","staff-resources",{signal}).then(r=>{
   if(signal?.aborted)return;
   if(r.ok){setMaps(Array.isArray(r.data.items)?r.data.items:[]);}else{setMaps(null);setMapFailure({status:r.status,code:r.error});}
  });
 },[]);
 useEffect(()=>{const c=new AbortController();void loadMaps(c.signal);return()=>c.abort();},[loadMaps,tick]);

 const nameOf=(ref:string)=>staff.find(ref)?.displayName??(staff.phase==="loading"?"…":t.unknownStaff);
 const resourceOf=(id:string)=>resourceName(resources.rows.find(r=>r.id===id),lang);
 const linkable=staff.entries.filter(e=>e.userRef&&uuid.test(e.userRef));

 /** One command per intent: the same staff member, resource, state and version keep one key until the service answers. */
 const save=async(staffRef:string,target:string,active:boolean,expectedVersion:number)=>{
  if(busy)return;
  if(!online){setMessage(t.offline);return;}
  if(!uuid.test(staffRef)||!uuid.test(target)){setMessage(t.required);return;}
  setBusy(true);setMessage("");setStale(false);
  try{
   const body={staffRef,resourceId:target,active,expectedVersion};
   const intent=JSON.stringify(body);
   const idempotencyKey=(intents.current[intent]??=uuidV4());
   const r=await api<{status?:string}>("POST","staff-resources",{body,idempotencyKey});
   if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))delete intents.current[intent];
   if(r.ok){setMessage(t.done);setPick({staffRef:"",resourceId:""});setLinking(false);setTick(n=>n+1);return;}
   if(r.error==="offline"){setMessage(t.offline);return;}
   // Someone else changed this link after it was read: show the latest version, never a generic refusal.
   if(isStale(r.status,r.error)){setStale(true);setTick(n=>n+1);return;}
   setMessage(serverMessage(r.error,lang));
  }finally{setBusy(false);}
 };
 const existing=maps?.find(m=>m.staffRef===pick.staffRef);

 return <section className="form-stack" aria-labelledby="m02-roster-title" data-roster-panel>
  <PanelHead actions={<HeadAction primary hook="m02-link-staff" label={t.link} icon={Link2} onClick={()=>{setMessage("");setStale(false);setLinking(true);}}/>}>
   <h2 id="m02-roster-title">{t.title}</h2>
   <p className={styles.muted}>{t.intro}</p>
  </PanelHead>
  <StaleBanner lang={lang} show={stale&&!linking}/>

  <FormSection legend={t.shifts} columns={2}>
   <ResourceSelect label={t.resource} lang={lang} list={resources} value={resourceId} onChange={setResourceId}/>
   <Field label={t.week} lang={lang}><DateInput type="date" value={week} onChange={e=>setWeek(e.target.value)}/></Field>
  </FormSection>
  <div className={styles.actions}>
   <button type="button" className={act.secondary} onClick={()=>setWeek(w=>shiftDate(w,-7))}><ArrowLeft aria-hidden="true"/>{t.prev}</button>
   <button type="button" className={act.secondary} onClick={()=>setWeek(w=>shiftDate(w,7))}>{t.next}<ArrowRight aria-hidden="true"/></button>
   <button type="button" className={act.secondary} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.reload}</button>
   <PrintRowsButton lang={lang} className={act.secondary} disabled={!uuid.test(resourceId)||!shifts?.length} make={()=>({title:t.shifts,filters:[t.resource+": "+resourceOf(resourceId),t.week+": "+week],warnings:[(shifts??[]).length>=100&&t.more],
    cols:[t.staff,t.starts,t.ends,t.skills,t.source],rows:(shifts??[]).map(s=>[{text:nameOf(s.staffRef),strong:true},when(s.startsAt),when(s.endsAt),s.qualifications.length?s.qualifications.join(", "):t.none,sourceLabel(s.source,lang)])})}/>
  </div>
  {!uuid.test(resourceId)?<p role="status" className={styles.muted}>{t.chooseResource}</p>
  :!shifts?<UnreadList failure={shiftFailure} reading={!shiftFailure}/>
  :!shifts.length?<p role="status">{t.noShifts}</p>
  :<>
   <div className={styles.tableWrap}><table className={styles.table} data-roster-shifts>
    <caption className="visually-hidden">{t.shifts}: {resourceOf(resourceId)}</caption>
    <thead><tr><th scope="col">{t.staff}</th><th scope="col">{t.starts}</th><th scope="col">{t.ends}</th><th scope="col">{t.skills}</th><th scope="col">{t.source}</th></tr></thead>
    <tbody>{shifts.map(s=><tr key={s.id}><td>{nameOf(s.staffRef)}</td><td>{when(s.startsAt)}</td><td>{when(s.endsAt)}</td>
     <td>{s.qualifications.length?s.qualifications.join(", "):t.none}</td><td>{sourceLabel(s.source,lang)}</td></tr>)}</tbody>
   </table></div>
   {shifts.length>=100&&<p className={styles.muted}>{t.more}</p>}
  </>}

  <h3>{t.links}</h3>
  {!!maps?.length&&<div className={styles.actions}><PrintRowsButton lang={lang} className={act.secondary} make={()=>({title:t.links,cols:[t.staff,t.resource,t.status,t.changed],
   rows:maps.map(m=>[{text:nameOf(m.staffRef),strong:true},resourceOf(m.resourceId),m.active?t.active:t.inactive,when(m.updatedAt)+" "+t.by+" "+nameOf(m.updatedBy)])})}/></div>}
  {staff.phase==="failed"&&<p role="status" className={styles.muted}>{t.directoryFailed}</p>}
  {!maps?<UnreadList failure={mapFailure} reading={!mapFailure}/>
  :!maps.length?<p role="status">{t.noLinks}</p>
  :<div className={styles.tableWrap}><table className={styles.table} data-staff-resources>
   <thead><tr><th scope="col">{t.staff}</th><th scope="col">{t.resource}</th><th scope="col">{t.status}</th><th scope="col">{t.changed}</th><th scope="col"><span className="visually-hidden">{t.switchOff}</span></th></tr></thead>
   <tbody>{maps.map(m=><tr key={m.staffRef}><td>{nameOf(m.staffRef)}</td><td>{resourceOf(m.resourceId)}</td><td>{m.active?t.active:t.inactive}</td>
    <td>{when(m.updatedAt)} {t.by} {nameOf(m.updatedBy)}</td>
    <td><button type="button" className={act.secondary} disabled={busy||!online} onClick={()=>void save(m.staffRef,m.resourceId,!m.active,m.version)}>
     {m.active?<UserRoundX aria-hidden="true"/>:<UserRoundCheck aria-hidden="true"/>}{m.active?t.switchOff:t.switchOn}<span className="visually-hidden">: {nameOf(m.staffRef)}</span></button></td></tr>)}</tbody>
  </table></div>}

  <InFrontDialog open={linking} onClose={()=>setLinking(false)} title={t.link} icon={Link2} lang={lang} busy={busy}>
  {linking&&<><StaleBanner lang={lang} show={stale}/>{message&&<p className={styles.notice} role="alert">{message}</p>}</>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save(pick.staffRef,pick.resourceId,true,existing?.version??0);}}>
   <FormSection legend={t.link} columns={2} note={t.linkNote}>
    <Field label={t.staff} lang={lang} required><select value={pick.staffRef} onChange={e=>setPick(p=>({...p,staffRef:e.target.value}))}>
     <option value="">{t.choose}</option>
     {linkable.map(e=><option key={e.id} value={e.userRef!}>{e.displayName}{e.department?" — "+e.department:""}</option>)}</select></Field>
    <ResourceSelect label={t.resource} lang={lang} list={resources} required value={pick.resourceId} onChange={v=>setPick(p=>({...p,resourceId:v}))}/>
   </FormSection>
   <FormActions primary={t.save} icon={<Link2 aria-hidden="true"/>} busy={busy} busyLabel={t.saving} disabled={!online||!maps}/>
  </form>
  </InFrontDialog>
  {message&&!linking&&<p className={styles.notice} role="status" aria-live="polite">{message}</p>}
 </section>;
}
export default RosterPanel;
