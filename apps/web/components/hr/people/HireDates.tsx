"use client";
/**
 * "Hire dates to confirm" (staff register, for whoever may edit staff files). Files loaded together carry the loading day, not the true hire date.
 * Each date goes on its own through POST staff/{id}/hire-date, with its version check, history and audit; a refusal never stops the others.
 */
import {facilityToday} from "../../../lib/facility-profile";
import {Check,HelpCircle,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {call,newKey} from "../../../lib/hr/client";
import {datesToSend,hireDateKnown} from "../../../lib/hr/hire-date";
import {idOf,loadAllStaff,type StaffRow} from "../../../lib/hr/people/source";
import {containDialogFocus} from "../../../lib/ui/dialog";
import {DateInput} from "../../ui/DateInput";
import {DwBar,DwNote,DwPages,DwTable} from "../dw/Dw";
import {Btn} from "./blocks";
import {usePeople} from "./Frame";
import {useOrg} from "./lists";
import styles from "./people.module.css";
import {departmentName,jobTitle} from "../../../lib/service-names";

const SIZE=25;
type Told={saved:number;refused:{name:string;why:string}[];stopped:boolean};
export function HireDates({onClose}:{onClose:()=>void}){
 const {t,lang}=usePeople(),org=useOrg();
 const ref=useRef<HTMLDialogElement>(null),alive=useRef(true),keys=useRef(new Map<string,string>());
 const [staff,setStaff]=useState<StaffRow[]|null>(null),[failed,setFailed]=useState(false),[dates,setDates]=useState<ReadonlyMap<string,string>>(new Map());
 const [q,setQ]=useState(""),[page,setPage]=useState(0),[who,setWho]=useState(""),[busy,setBusy]=useState(""),[told,setTold]=useState<Told|null>(null);
 const load=useCallback(async()=>{const r=await loadAllStaff();if(!alive.current)return;setFailed(!r.ok);if(r.ok)setStaff(r.data);},[]);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();alive.current=true;void load();return()=>{alive.current=false;};},[load]);
 const nameOf=(x:StaffRow)=>`${x.givenName} ${x.familyName}`;
 const deptOf=(x:StaffRow)=>org?.departments.find(d=>d.code===x.departmentCode)?.name??x.departmentCode;
 const today=facilityToday();
 const open=(staff??[]).filter(x=>!hireDateKnown(x)),lc=q.trim().toLowerCase();
 const found=open.filter(x=>!lc||[nameOf(x),idOf(x),x.positionTitle,deptOf(x),jobTitle(x.positionTitle,lang),departmentName(deptOf(x),lang)].join(" ").toLowerCase().includes(lc));
 const at=Math.min(page,Math.max(0,Math.ceil(found.length/SIZE)-1)),shown=found.slice(at*SIZE,at*SIZE+SIZE),ready=datesToSend(open,dates,today);
 /** The people one after the other; the same key is kept until an answer, so sending again after a lost answer saves nothing twice. */
 const send=async(list:readonly StaffRow[],body:(x:StaffRow)=>{hireDate?:string;known:boolean})=>{
  const refused:Told["refused"]=[],saved=new Set<string>();let stopped=false;setTold(null);
  for(const [i,x] of list.entries()){
   if(!alive.current)return;
   setBusy(t(`Saving ${i+1} of ${list.length}…`,`Enregistrement ${i+1} sur ${list.length}…`));
   const b={expectedVersion:x.version,...body(x)},intent=x.id+JSON.stringify(b),key=keys.current.get(intent)??newKey();keys.current.set(intent,key);
   const a=await call("POST",`staff/${x.id}/hire-date`,{key,body:b});
   if(a.ok){saved.add(x.id);continue;}
   if(a.status<400||a.status>=500||a.status===401||a.status===408||a.status===429){stopped=true;break;}
   keys.current.delete(intent);
   refused.push({name:nameOf(x),why:a.code==="editor_must_be_independent"?t("this is your own file: another person of HR enters it","c’est votre propre dossier : une autre personne des RH le remplit")
    :a.code==="stale_version"?t("the file changed meanwhile: check the date and save again","le dossier a changé entre-temps : vérifiez la date et enregistrez de nouveau")
    :a.code==="effective_date_conflict"?t("the date is later than a change already recorded on this file","la date est postérieure à un changement déjà enregistré dans ce dossier")
    :a.status===403?t("your job may not edit this file","votre poste ne permet pas de modifier ce dossier"):t("the HR service refused it","le service RH l’a refusé")});
  }
  if(!alive.current)return;
  setDates(old=>new Map([...old].filter(([id])=>!saved.has(id))));setTold({saved:saved.size,refused,stopped});
  await load();if(alive.current)setBusy("");
 };
 const chosen=staff?.find(x=>x.id===who);
 return <dialog ref={ref} className={`${styles.dialog} ${styles.wide}`} aria-labelledby="hr-hiredates" onKeyDown={containDialogFocus} onClose={onClose} onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="cx-form">
   <div className="ch"><h2 id="hr-hiredates">{t("Hire dates to confirm","Dates d’embauche à confirmer")}{staff?` (${open.length})`:""}</h2><Btn label={t("Close","Fermer")} icon={X} onClick={onClose}/></div>
   <p className="fnote">{t("The true hire date of these people is not known yet. Until it is entered, years of service and earned leave are not counted and no certificate is printed.","La vraie date d’embauche de ces personnes n’est pas encore connue. Tant qu’elle n’est pas saisie, l’ancienneté et les congés acquis ne sont pas calculés et aucun certificat n’est imprimé.")}</p>
   <p className="fnote" role="status">{busy||(!staff&&!failed?t("Loading…","Chargement…"):"")}</p>
   {failed&&<p className={styles.err} role="alert">{t("The HR service did not answer.","Le service RH n’a pas répondu.")} <button type="button" className="lnk" onClick={()=>void load()}>{t("Try again","Réessayer")}</button></p>}
   {told&&<DwNote tone={told.refused.length||told.stopped?"warn":"ok"}>{t(`Saved: ${told.saved}.`,`Enregistrées : ${told.saved}.`)} {told.stopped&&t("Stopped before the end. Press Save again to continue: nothing is saved twice.","Arrêté avant la fin. Appuyez de nouveau sur Enregistrer pour continuer : rien n’est enregistré deux fois.")}
    {told.refused.length>0&&<ul>{told.refused.map((x,i)=><li key={i}><b>{x.name}</b>: {x.why}</li>)}</ul>}</DwNote>}
   {staff&&<>
    <DwBar search={q} onSearch={v=>{setQ(v);setPage(0);}} searchLabel={t("Search this list","Chercher dans la liste")} count={`${found.length} / ${open.length}`}/>
    {shown.length?<DwTable label={t("Hire dates to confirm","Dates d’embauche à confirmer")} cols={[t("Employee","Employé"),t("Job","Poste"),t("Department","Service"),t("Hire date","Date d’embauche")]} keys={shown.map(x=>x.id)}
     rows={shown.map(x=>[<span key="n"><b>{nameOf(x)}</b><small>{idOf(x)}</small></span>,jobTitle(x.positionTitle,lang),departmentName(deptOf(x),lang),
      <DateInput key="d" type="date" max={today} disabled={!!busy} value={dates.get(x.id)??""} aria-label={t("Hire date of ","Date d’embauche de ")+nameOf(x)} onChange={e=>{const v=e.target.value;setDates(old=>new Map(old).set(x.id,v));}}/>])}/>
     :<p className="fnote">{t("Nothing here.","Rien ici.")}</p>}
    <DwPages page={at} size={SIZE} total={found.length} onPage={setPage} previous={t("Previous","Précédent")} next={t("Next","Suivant")}/>
    <div className="cx-row"><Btn kind="p" label={t(`Save ${ready.length} dates`,`Enregistrer ${ready.length} dates`)} icon={Check} disabled={!!busy||!ready.length} title={t("Enter a date first","Saisissez d’abord une date")} onClick={()=>void send(ready,x=>({hireDate:dates.get(x.id)!,known:true}))}/></div>
    <label><span>{t("Another person whose hire date is not known yet","Une autre personne dont la date d’embauche n’est pas encore connue")}</span><select value={who} disabled={!!busy} onChange={e=>setWho(e.target.value)}><option value="">—</option>
     {staff.filter(hireDateKnown).map(x=><option key={x.id} value={x.id}>{nameOf(x)} · {idOf(x)}</option>)}</select></label>
    <div className="cx-row"><Btn label={t("Mark as not known yet","Marquer comme pas encore connue")} icon={HelpCircle} disabled={!!busy||!chosen} title={t("Choose a person first","Choisissez d’abord une personne")} onClick={()=>{if(chosen)void send([chosen],()=>({known:false})).then(()=>setWho(""));}}/></div></>}
  </div></dialog>;
}
