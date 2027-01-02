"use client";
/** The staff register (9-hr.html, staffList()): one file per person, from the HR service's own staff list. */
import {facilityToday} from "../../../lib/facility-profile";
import {CalendarCheck,FileUp,Plus,Printer,UserPlus} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import type {Failure,Page} from "../../../lib/hr/client";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {idOf,loadAllStaff,loadStaffPage,type StaffRow} from "../../../lib/hr/people/source";
import {pick} from "../../../lib/hr/people/model";
import {DwBar,DwChips,DwEmpty,DwHead,DwPages,DwSelect,DwTable,DwWho} from "../dw/Dw";
import {Btn,Crumb,Pill} from "./blocks";
import {createSpec} from "./forms";
import {DepartmentRoleDialog} from "./DepartmentRole";
import {usePeople} from "./Frame";
import {HireDates} from "./HireDates";
import {IdentityImport} from "./IdentityImport";
import {hireDateText} from "../../../lib/hr/hire-date";
import {M24} from "../ui";
import {col} from "../../../lib/hr/people/model";
import {icon} from "./icons";
import {exportCsv,fmtDate,useOrg} from "./lists";
import styles from "./people.module.css";
import {StaffPhotosWaiting} from "../../profile/StaffPhoto";
import {smallPhotos} from "../../../lib/hr/staff-photo";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {departmentName,jobTitle} from "../../../lib/service-names";

export const STAFF_STATUS:Record<string,{l:[string,string];tone:"w"|"i"|"g"|"r"|"n"}>={
 ONBOARDING:{l:["Onboarding","En intégration"],tone:"i"},ACTIVE:{l:["Active","Actif"],tone:"g"},SUSPENDED:{l:["Suspended","Suspendu"],tone:"w"},TERMINATED:{l:["Left","Parti"],tone:"r"}};

export function StaffRegister(){
 const p=usePeople();const {t,lang,role}=p;
 const router=useRouter();const org=useOrg();
 const [q,setQ]=useState("");const [dept,setDept]=useState("");const [job,setJob]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(0);const [tick,setTick]=useState(0);
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";data?:Page<StaffRow>;failure?:Failure}>({phase:"loading"});
 useEffect(()=>{
  const c=new AbortController();
  setState(s=>({...s,phase:"loading"}));
  const id=setTimeout(()=>void loadStaffPage({q,departmentId:dept,status,page,size:10},c.signal).then(r=>{if(c.signal.aborted)return;setState(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});}),q?250:0);
  return()=>{clearTimeout(id);c.abort();};
 },[q,dept,status,page,tick]);
 const [faces,setFaces]=useState<Record<string,string>>({});
 const shown=(state.data?.items??[]).map(r=>r.id).join(",");
 useEffect(()=>{const c=new AbortController();void smallPhotos(shown?shown.split(","):[],c.signal).then(r=>{if(!c.signal.aborted)setFaces(r);});return()=>c.abort();},[shown]);
 const rows=(state.data?.items??[]).filter(r=>!job||r.positionTitle===job);
 const jobs=useMemo(()=>[...new Set((state.data?.items??[]).map(r=>r.positionTitle).filter(Boolean))],[state.data]);
 const canAdd=role==="officer"||role==="manager";
 // The form asks for the department, the position and the role in the department (member, head, assistant).
 const [adding,setAdding]=useState(false),[numbers,setNumbers]=useState(false),[hires,setHires]=useState(false);
 const hired=(x:StaffRow)=>hireDateText(x,lang==="fr",d=>fmtDate(d,lang));
 const statusLabel=(s:string)=>pick((STAFF_STATUS[s]?.l??[s,s]) as [string,string],lang);
 const header=[t("Employee","Employé"),t("Department","Service"),t("Hired","Embauché le"),t("Status","Statut"),""];
 const deptName=(code:string)=>departmentName(org?.departments.find(d=>d.code===code)?.name??code,lang);
 const printAll=async()=>{
  const r=await loadAllStaff({q,departmentId:dept,status});
  if(!r.ok){p.fail(t("The HR service did not answer.","Le service RH n’a pas répondu."));return;}
  p.openPreview({name:t("Staff register","Registre du personnel"),no:"REG-"+facilityToday().slice(0,4),title:t("STAFF REGISTER","REGISTRE DU PERSONNEL"),body:
   <table><thead><tr><th>{t("Staff ID","Matricule")}</th><th>{t("Name","Nom")}</th><th>{t("Job","Poste")}</th><th>{t("Department","Service")}</th><th>{t("Hired","Embauché le")}</th><th>{t("Status","Statut")}</th></tr></thead>
    <tbody>{r.data.map(x=><tr key={x.id}><td>{idOf(x)}</td><td>{x.familyName} {x.givenName}</td><td>{jobTitle(x.positionTitle,lang)}</td><td>{deptName(x.departmentCode)}</td><td>{hired(x)}</td><td>{statusLabel(x.status)}</td></tr>)}</tbody></table>});
 };
 const exportAll=async()=>{
  const r=await loadAllStaff({q,departmentId:dept,status});
  if(!r.ok){p.fail(t("The HR service did not answer.","Le service RH n’a pas répondu."));return;}
  exportCsv("staff",[[t("Staff ID","Matricule"),t("Name","Nom"),t("Job","Poste"),t("Department","Service"),t("Hired","Embauché le"),t("Status","Statut")],...r.data.map(x=>[idOf(x),`${x.givenName} ${x.familyName}`,jobTitle(x.positionTitle,lang),deptName(x.departmentCode),hireDateText(x,lang==="fr",d=>d),statusLabel(x.status)])]);
 };
 const hire=col("applications")!;
 return <>
  <Crumb>{pick(["Staff","Personnel"],lang)}</Crumb>
  <DwHead title={t("Staff register","Registre du personnel")} sub={t("One file per person.","Un dossier par personne.")} icon={icon("Users")}
   acts={canAdd?<><Btn kind="p" label={t("Record a hire","Enregistrer une embauche")} icon={UserPlus} onClick={()=>p.openForm(createSpec(hire,{lang,t,role,openForm:p.openForm,say:p.say}))}/>
    <Btn label={t("Add staff member","Ajouter un employé")} icon={Plus} onClick={()=>setAdding(true)}/></>:undefined}/>
  {numbers&&<IdentityImport onClose={()=>setNumbers(false)}/>}
  {hires&&<HireDates onClose={()=>{setHires(false);setTick(x=>x+1);}}/>}
  {adding&&<DepartmentRoleDialog departmentId={dept} onClose={()=>setAdding(false)} onSaved={()=>setTick(x=>x+1)}/>}
  {(p.caps.can(M24.staffManage)===true||p.caps.can(M24.staffApprove)===true)&&<StaffPhotosWaiting lang={lang} hrefOf={HR_PATH.file}/>}
  {state.phase==="failed"&&<div className={`${styles.banner} ${styles.warn}`} role="alert"><b>{state.failure?.kind==="forbidden"?t("Your job cannot read the staff register.","Votre poste ne peut pas lire le registre du personnel."):state.failure?.kind==="unauthorized"?t("Sign in again to read the register.","Reconnectez-vous pour lire le registre."):t("The HR service did not answer.","Le service RH n’a pas répondu.")}</b> <button type="button" className="lnk" onClick={()=>setTick(x=>x+1)}>{t("Try again","Réessayer")}</button></div>}
  <div className="listtools">
   {canAdd&&p.caps.can(M24.staffManage)===true&&<Btn label={t("Import identity numbers","Importer les numéros d’identité")} icon={FileUp} onClick={()=>setNumbers(true)}/>}
   {canAdd&&p.caps.can(M24.staffManage)===true&&<Btn label={t("Hire dates to confirm","Dates d’embauche à confirmer")} icon={CalendarCheck} onClick={()=>setHires(true)}/>}
   <Btn label={t("Export","Exporter")} icon={icon("Download")} onClick={()=>void exportAll()} disabled={!state.data?.items.length} title={t("Nothing to export","Rien à exporter")}/>
   <PrintListLink list="employee-list" className="button-secondary b" label={["Print employee list","Imprimer la liste du personnel"]}/><Btn label={t("Print register","Imprimer le registre")} icon={Printer} onClick={()=>void printAll()} disabled={!state.data?.items.length} title={t("Nothing to print","Rien à imprimer")}/>
  </div>
  <div className="cx-card cx-list">
   <DwChips label={t("Status","Statut")} value={status} onChange={s=>{setStatus(s);setPage(0);}} chips={[{key:"",label:t("All","Tous")},...Object.keys(STAFF_STATUS).map(k=>({key:k,label:statusLabel(k)}))]}/>
   <DwBar search={q} onSearch={v=>{setQ(v);setPage(0);}} searchLabel={t("Search this list","Chercher dans la liste")} count={state.data?`${rows.length} / ${state.data.total}`:undefined}
    filters={<><DwSelect label={t("Department","Service")} value={dept} onChange={v=>{setDept(v);setPage(0);}}><option value="">{t("All","Tous")}</option>{org?.departments.map(d=><option key={d.id} value={d.id}>{departmentName(d.name,lang)}</option>)}</DwSelect>
     <DwSelect label={t("Job","Poste")} value={job} onChange={setJob}><option value="">{t("All","Tous")}</option>{jobs.map(j=><option key={j} value={j}>{jobTitle(j,lang)}</option>)}</DwSelect></>}/>
   {state.phase==="loading"&&!state.data?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:rows.length?
    <DwTable cols={header} keys={rows.map(r=>r.id)} label={t("Staff register","Registre du personnel")}
     rows={rows.map(r=>[<DwWho key="w" name={`${r.givenName} ${r.familyName}`} sub={idOf(r)} photo={faces[r.id]} onOpen={()=>router.push(HR_PATH.file(r.id))}/>,deptName(r.departmentCode),hired(r),
      <Pill key="s" tone={STAFF_STATUS[r.status]?.tone??"n"}>{statusLabel(r.status)}</Pill>,<Btn key="o" label={t("Open file","Ouvrir le dossier")} icon={icon("Eye")} href={HR_PATH.file(r.id)}/>])}/>:
    <DwEmpty>{t("Nothing here.","Rien ici.")}</DwEmpty>}
   <DwPages page={page} size={10} total={state.data?.total??0} onPage={setPage} previous={t("Previous","Précédent")} next={t("Next","Suivant")}/>
  </div>
  {!canAdd&&<p className="fnote">{t("Only HR can add a staff member.","Seules les RH peuvent ajouter un employé.")}</p>}
 </>;
}
