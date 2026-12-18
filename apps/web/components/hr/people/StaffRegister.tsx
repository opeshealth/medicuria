"use client";
/** The staff register (9-hr.html, staffList()): one file per person, from the HR service's own staff list. */
import {Plus,Printer,UserPlus} from "lucide-react";
import {useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useState} from "react";
import {call,type Failure,type Page} from "../../../lib/hr/client";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {loadStaffPage,type StaffRow} from "../../../lib/hr/people/source";
import {pick} from "../../../lib/hr/people/model";
import {DwBar,DwChips,DwEmpty,DwHead,DwPages,DwSelect,DwTable,DwWho} from "../dw/Dw";
import {Btn,Crumb,Pill} from "./blocks";
import {createSpec} from "./forms";
import type {FormSpec} from "./Frame";
import {usePeople} from "./Frame";
import {col} from "../../../lib/hr/people/model";
import {icon} from "./icons";
import {exportCsv,fmtDate,useOrg} from "./lists";
import styles from "./people.module.css";

export const STAFF_STATUS:Record<string,{l:[string,string];tone:"w"|"i"|"g"|"r"|"n"}>={
 ONBOARDING:{l:["Onboarding","Intégration"],tone:"i"},ACTIVE:{l:["Active","Actif"],tone:"g"},SUSPENDED:{l:["Suspended","Suspendu"],tone:"w"},TERMINATED:{l:["Left","Parti"],tone:"r"}};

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
 const rows=(state.data?.items??[]).filter(r=>!job||r.positionTitle===job);
 const jobs=useMemo(()=>[...new Set((state.data?.items??[]).map(r=>r.positionTitle).filter(Boolean))],[state.data]);
 const canAdd=role==="officer"||role==="manager";
 const addStaff=useCallback(()=>{
  const f=(k:string,label:string,type:"text"|"date"|"select"|"dept",req=false,opts?:[string,string][])=>({k,label,type,req,opts});
  const spec:FormSpec={title:t("Add staff member","Ajouter un employé"),ok:t("Save","Enregistrer"),
   fields:[f("given",t("Given name","Prénom"),"text",true),f("family",t("Family name","Nom"),"text",true),f("dept",t("Department","Service"),"dept",true),
    f("pos",t("Position","Poste"),"select",true,(org?.positions??[]).map(x=>[x.id,`${x.title} · ${org?.departments.find(d=>d.id===x.departmentId)?.name??""}`] as [string,string])),
    f("hire",t("Hired on","Embauché le"),"date",true),f("cls",t("Classification","Classification"),"select",true,[["STANDARD",t("Standard","Standard")],["CONFIDENTIAL",t("Confidential","Confidentiel")]]),
    f("number",t("Staff ID (empty: generated)","Matricule (vide : généré)"),"text")],
   initial:{cls:"STANDARD",hire:new Date().toISOString().slice(0,10)},
   run:(v,key)=>call("POST","staff",{key,body:{staffNumber:v.number||null,givenName:v.given.trim(),familyName:v.family.trim(),departmentId:v.dept,positionId:v.pos,hireDate:v.hire,classification:v.cls,userRef:null}}),
   onDone:()=>setTick(x=>x+1)};
  p.openForm(spec);
 },[org,p,t]);
 const statusLabel=(s:string)=>pick((STAFF_STATUS[s]?.l??[s,s]) as [string,string],lang);
 const header=[t("Employee","Employé"),t("Department","Service"),t("Hired","Embauché le"),t("Status","Statut"),""];
 const deptName=(code:string)=>org?.departments.find(d=>d.code===code)?.name??code;
 const printAll=async()=>{
  const r=await loadStaffPage({q,departmentId:dept,status,page:0,size:100});
  if(!r.ok){p.say(t("The HR service did not answer.","Le service RH n’a pas répondu."));return;}
  p.openPreview({name:t("Staff register","Registre du personnel"),no:"REG-"+new Date().getFullYear(),title:t("STAFF REGISTER","REGISTRE DU PERSONNEL"),body:
   <table><thead><tr><th>{t("Staff ID","Matricule")}</th><th>{t("Name","Nom")}</th><th>{t("Job","Poste")}</th><th>{t("Department","Service")}</th><th>{t("Hired","Embauché le")}</th><th>{t("Status","Statut")}</th></tr></thead>
    <tbody>{r.data.items.map(x=><tr key={x.id}><td>{x.staffNumber}</td><td>{x.familyName} {x.givenName}</td><td>{x.positionTitle}</td><td>{deptName(x.departmentCode)}</td><td>{fmtDate(x.hireDate,lang)}</td><td>{statusLabel(x.status)}</td></tr>)}</tbody></table>});
 };
 const exportAll=async()=>{
  const r=await loadStaffPage({q,departmentId:dept,status,page:0,size:100});
  if(!r.ok)return;
  exportCsv("staff",[[t("Staff ID","Matricule"),t("Name","Nom"),t("Job","Poste"),t("Department","Service"),t("Hired","Embauché le"),t("Status","Statut")],...r.data.items.map(x=>[x.staffNumber,`${x.givenName} ${x.familyName}`,x.positionTitle,deptName(x.departmentCode),x.hireDate,statusLabel(x.status)])]);
 };
 const hire=col("applications")!;
 return <>
  <Crumb>{pick(["Staff","Personnel"],lang)}</Crumb>
  <DwHead title={t("Staff register","Registre du personnel")} sub={t("One file per person.","Un dossier par personne.")} icon={icon("Users")}
   acts={canAdd?<><Btn kind="p" label={t("Record a hire","Enregistrer une embauche")} icon={UserPlus} onClick={()=>p.openForm(createSpec(hire,{lang,t,role,openForm:p.openForm,say:p.say}))}/>
    <Btn label={t("Add staff member","Ajouter un employé")} icon={Plus} onClick={addStaff}/></>:undefined}/>
  {state.phase==="failed"&&<div className={`${styles.banner} ${styles.warn}`} role="alert"><b>{state.failure?.kind==="forbidden"?t("Your job cannot read the staff register.","Votre poste ne peut pas lire le registre du personnel."):state.failure?.kind==="unauthorized"?t("Sign in again to read the register.","Reconnectez-vous pour lire le registre."):t("The HR service did not answer.","Le service RH n’a pas répondu.")}</b> <button type="button" className="lnk" onClick={()=>setTick(x=>x+1)}>{t("Try again","Réessayer")}</button></div>}
  <div className="listtools">
   <Btn label={t("Export","Exporter")} icon={icon("Download")} onClick={()=>void exportAll()} disabled={!state.data?.items.length} title={t("Nothing to export","Rien à exporter")}/>
   <Btn label={t("Print register","Imprimer le registre")} icon={Printer} onClick={()=>void printAll()} disabled={!state.data?.items.length} title={t("Nothing to print","Rien à imprimer")}/>
  </div>
  <div className="cx-card cx-list">
   <DwChips label={t("Status","Statut")} value={status} onChange={s=>{setStatus(s);setPage(0);}} chips={[{key:"",label:t("All","Tous")},...Object.keys(STAFF_STATUS).map(k=>({key:k,label:statusLabel(k)}))]}/>
   <DwBar search={q} onSearch={v=>{setQ(v);setPage(0);}} searchLabel={t("Search this list","Chercher dans la liste")} count={state.data?`${rows.length} / ${state.data.total}`:undefined}
    filters={<><DwSelect label={t("Department","Service")} value={dept} onChange={v=>{setDept(v);setPage(0);}}><option value="">{t("All","Tous")}</option>{org?.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</DwSelect>
     <DwSelect label={t("Job","Poste")} value={job} onChange={setJob}><option value="">{t("All","Tous")}</option>{jobs.map(j=><option key={j} value={j}>{j}</option>)}</DwSelect></>}/>
   {state.phase==="loading"&&!state.data?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:rows.length?
    <DwTable cols={header} keys={rows.map(r=>r.id)} label={t("Staff register","Registre du personnel")}
     rows={rows.map(r=>[<DwWho key="w" name={`${r.givenName} ${r.familyName}`} sub={r.staffNumber} onOpen={()=>router.push(HR_PATH.file(r.staffId??r.id))}/>,deptName(r.departmentCode),fmtDate(r.hireDate,lang),
      <Pill key="s" tone={STAFF_STATUS[r.status]?.tone??"n"}>{statusLabel(r.status)}</Pill>,<Btn key="o" label={t("Open file","Ouvrir le dossier")} icon={icon("Eye")} href={HR_PATH.file(r.staffId??r.id)}/>])}/>:
    <DwEmpty>{t("Nothing here.","Rien ici.")}</DwEmpty>}
   <DwPages page={page} size={10} total={state.data?.total??0} onPage={setPage} previous={t("Previous","Précédent")} next={t("Next","Suivant")}/>
  </div>
  {!canAdd&&<p className="fnote">{t("Only HR can add a staff member.","Seules les RH peuvent ajouter un employé.")}</p>}
 </>;
}
