"use client";
/** Reports (9-hr.html, reports()): documents first, then charts. Every figure is counted from what the HR service returns; a list that could not be read says so. */
import {Download,Printer} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {hireDateKnown,hireDateText} from "../../../lib/hr/hire-date";
import {col,pick,statusOf} from "../../../lib/hr/people/model";
import {idOf,loadStaffWithSex,type StaffRow} from "../../../lib/hr/people/source";
import {call} from "../../../lib/hr/client";
import {bySex,hourTotals,movedThisYear,staffCost,type PaySummary} from "../../../lib/hr/people/report-figures";
import {facilityToday} from "../../../lib/facility-profile";
import {DwCard,DwEmpty,DwHead} from "../dw/Dw";
import {Bars,Btn,Row} from "./blocks";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {cellValue,exportCsv,fmtDate,useOrg,useRows,type RowsState} from "./lists";
import {HrPeriod,type ListState} from "../../office-reports/HrPeriod";
import type {HrLists} from "../../../lib/office-reports/hr";
import {departmentName,jobTitle} from "../../../lib/service-names";

export function Reports(){
 const p=usePeople();const {t,lang}=p;
 const org=useOrg();
 const leave=useRows("leave");
 const [staff,setStaff]=useState<{rows:StaffRow[];total:number;sexShown:boolean}|null>(null),[staffFailed,setStaffFailed]=useState(false);
 useEffect(()=>{const c=new AbortController();void loadStaffWithSex(c.signal).then(r=>{if(c.signal.aborted)return;if(r.ok)setStaff({rows:r.data.rows,total:r.data.rows.length,sexShown:r.data.shown});else setStaffFailed(true);});return()=>c.abort();},[]);
 const absences=useRows("absences"),overtime=useRows("overtime"),training=useRows("training"),licences=useRows("licences"),exits=useRows("exits"),posts=useRows("establishment");
 // The cost is what the latest approved pay run says (GET payroll-reports/summary); a job that may not read pay is told so.
 const [pay,setPay]=useState<PaySummary|"denied"|"failed"|null>(null);
 useEffect(()=>{const c=new AbortController();void call<PaySummary>("GET","payroll-reports/summary",{signal:c.signal,query:{months:6}}).then(r=>{if(!c.signal.aborted)setPay(r.ok?r.data:r.kind==="forbidden"?"denied":"failed");});return()=>c.abort();},[]);
 const dept=(code:string)=>departmentName(org?.departments.find(d=>d.code===code)?.name??code,lang);
 const count=(a:string[]):[string,number][]=>[...new Set(a)].map(k=>[k,a.filter(x=>x===k).length] as [string,number]).sort((x,y)=>y[1]-x[1]);
 const active=useMemo(()=>(staff?.rows??[]).filter(s=>s.status!=="TERMINATED"),[staff]);
 const byDept=count(active.map(s=>dept(s.departmentCode))),byJob=count(active.map(s=>jobTitle(s.positionTitle,lang))).slice(0,10);
 const lc=col("leave")!;
 const byLeave=count(leave.rows.map(r=>statusOf(lc,r.status).l[lang==="fr"?1:0]));
 /** Under every register: how many lines it has, and that it is not the whole list when the service gave only a part. */
 const foot=(n:number,total=n)=><p>{n<total?t(`This register is not complete: the first ${n} of ${total} are printed.`,`Ce registre n’est pas complet : les ${n} premiers sur ${total} sont imprimés.`):t(`Total: ${n}`,`Total : ${n}`)}</p>;
 const staffDoc=()=>p.openPreview({name:t("Staff register","Registre du personnel"),no:"REG-"+facilityToday().slice(0,4),title:t("STAFF REGISTER","REGISTRE DU PERSONNEL"),body:
  <><table><thead><tr><th>{t("Staff ID","Matricule")}</th><th>{t("Name","Nom")}</th><th>{t("Job","Poste")}</th><th>{t("Department","Service")}</th><th>{t("Hired","Embauché le")}</th><th>{t("State","État")}</th></tr></thead>
   <tbody>{(staff?.rows??[]).map(s=><tr key={s.id}><td>{idOf(s)}</td><td>{s.familyName} {s.givenName}</td><td>{jobTitle(s.positionTitle,lang)}</td><td>{dept(s.departmentCode)}</td><td>{hireDateText(s,lang==="fr",d=>fmtDate(d,lang))}</td><td>{s.status==="TERMINATED"?t("Left","Parti"):s.status==="SUSPENDED"?t("Suspended","Suspendu"):s.status==="ONBOARDING"?t("Joining","En cours d’arrivée"):t("In post","En poste")}</td></tr>)}</tbody></table>{foot(staff?.rows.length??0)}</>});
 const leaveDoc=()=>p.openPreview({name:t("Leave register","Registre des congés"),no:"LV-"+facilityToday().slice(0,4),title:t("LEAVE REGISTER","REGISTRE DES CONGÉS"),body:
  <><table><thead><tr><th>{t("Employee","Employé")}</th><th>{t("First day","Premier jour")}</th><th>{t("Last day","Dernier jour")}</th><th>{t("Status","Statut")}</th></tr></thead>
   <tbody>{leave.rows.map(r=><tr key={r.id}><td>{r.staffName??"—"}</td><td>{cellValue(lc.fields.find(f=>f.k==="from")!,r.f.from,lang,org)}</td><td>{cellValue(lc.fields.find(f=>f.k==="to")!,r.f.to,lang,org)}</td><td>{statusOf(lc,r.status).l[lang==="fr"?1:0]}</td></tr>)}</tbody></table>{foot(leave.rows.length,leave.total)}</>});
 const deptOf=useMemo(()=>new Map((staff?.rows??[]).map(s=>[s.id,s.departmentCode])),[staff]);
 const inDept=(x:{staffId?:string;f:Record<string,string>})=>{const code=(x.staffId&&deptOf.get(x.staffId))||x.f.dept;return code?dept(code):t("Department not given","Service non indiqué");};
 const year=facilityToday().slice(0,4),moved=movedThisYear((staff?.rows??[]).filter(hireDateKnown).map(s=>s.hireDate),exits.rows.filter(x=>x.status==="CLOSED").map(x=>x.f.last),year);
 /* The same lists, by day, for the figures of a chosen period. */
 const lists:HrLists=useMemo(()=>({people:(staff?.rows??[]).map(s=>({dept:dept(s.departmentCode),left:s.status==="TERMINATED",hired:hireDateKnown(s)?s.hireDate:null})),
  exits:exits.rows.filter(x=>x.status==="CLOSED").map(x=>({dept:inDept(x),day:x.f.last||null,n:1})),
  leave:leave.rows.filter(x=>["APPROVED","RECALLED","RETURNED"].includes(x.status)).map(x=>({dept:inDept(x),from:x.f.from,to:x.f.to})),
  absences:absences.rows.map(x=>({dept:inDept(x),day:x.f.date||null,n:1})),
  overtime:overtime.rows.filter(x=>!["REJECTED","CANCELLED"].includes(x.status)).map(x=>({dept:inDept(x),day:x.f.date||null,n:Number(x.f.hours)||0}))}),[staff,exits.rows,leave.rows,absences.rows,overtime.rows,org,lang]); // eslint-disable-line react-hooks/exhaustive-deps
 const read=(st:RowsState):ListState=>st.phase==="loading"?"loading":st.phase!=="ready"?"none":st.capped?"cut":"ready";
 const cost=pay&&typeof pay==="object"?staffCost(pay):null;
 const money=(n:number)=>new Intl.NumberFormat("fr-FR").format(n);// thousands by a narrow space in both languages, as on every bill
 /** A chart of one list, or why it cannot be drawn. */
 const chart=(st:RowsState,rows:[string,number][])=>st.phase==="loading"?<DwEmpty>{t("Loading…","Chargement…")}</DwEmpty>
  :st.phase!=="ready"?<DwEmpty>{st.failure?.kind==="forbidden"?t("Your job does not include this list.","Votre poste ne donne pas accès à cette liste."):t("This list could not be read. This does not mean it is empty.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.")}</DwEmpty>
  :<>{rows.length?<Bars rows={rows}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}{st.capped&&<p className="fnote">{t(`The first ${st.rows.length} of ${st.total} are counted.`,`Les ${st.rows.length} premiers sur ${st.total} sont comptés.`)}</p>}</>;
 /** The staff list while it is read, or that it could not be read: never "nothing to count". */
 const missing=(failed:boolean)=><DwEmpty>{failed?t("This list could not be read. This does not mean it is empty.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide."):t("Loading…","Chargement…")}</DwEmpty>;
 const states=(key:string,st:RowsState)=>count(st.rows.map(r=>statusOf(col(key)!,r.status).l[lang==="fr"?1:0]));
 /** The printable register of one list: its drawn columns and its status. */
 const register=(key:string,st:RowsState,no:string,name:[string,string])=>()=>{const c=col(key)!,cols=c.fields.filter(f=>f.col&&f.k!=="staff"),named=c.fields.some(f=>f.k==="staff");
  p.openPreview({name:t(name[0],name[1]),no:no+"-"+year,title:t(name[0],name[1]).toUpperCase(),body:<><table><thead><tr>{named&&<th>{t("Employee","Employé")}</th>}{cols.map(f=><th key={f.k}>{pick(f.l,lang)}</th>)}<th>{t("Status","Statut")}</th></tr></thead>
   <tbody>{st.rows.map(r=><tr key={r.id}>{named&&<td>{r.staffName??"—"}</td>}{cols.map(f=><td key={f.k}>{cellValue(f,r.f[f.k],lang,org)}</td>)}<td>{statusOf(c,r.status).l[lang==="fr"?1:0]}</td></tr>)}</tbody></table>{foot(st.rows.length,st.total)}</>});};
 const exportStaff=()=>exportCsv("staff-figures",[[t("Department","Service"),t("Staff","Personnel")],...byDept.map(x=>[x[0],String(x[1])])]);
 return <>
  <DwHead title={t("Reports","Rapports")} sub={t("Documents first, then charts.","Les documents d’abord, puis les graphiques.")} icon={icon("ChartColumn")}/>
  <DwCard title={t("Documents to preview and print","Documents à prévisualiser et imprimer")}>
   <Row>
    <Btn label={t("Staff register","Registre du personnel")} icon={Printer} onClick={staffDoc} disabled={!staff?.rows.length} title={t("No staff to print","Aucun employé à imprimer")}/>
    <Btn label={t("Establishment table","Tableau des emplois")} icon={Printer} onClick={register("establishment",posts,"EST",["Establishment table","Tableau des emplois"])} disabled={!posts.rows.length} title={t("No post to print","Aucun poste à imprimer")}/>
    <Btn label={t("Leave register","Registre des congés")} icon={Printer} onClick={leaveDoc} disabled={!leave.rows.length} title={t("No leave request to print","Aucune demande de congé à imprimer")}/>
    <Btn label={t("Licence register","Registre des autorisations")} icon={Printer} onClick={register("licences",licences,"LIC",["Licence register","Registre des autorisations"])} disabled={!licences.rows.length} title={t("No licence to print","Aucune autorisation à imprimer")}/>
    <Btn label={t("Export staff figures","Exporter les effectifs")} icon={Download} onClick={exportStaff} disabled={!byDept.length} title={t("No figures yet","Pas encore de chiffres")}/>
   </Row>
  </DwCard>
  <HrPeriod lists={lists} lang={lang==="fr"?"fr":"en"} states={{people:staff?"ready":staffFailed?"none":"loading",exits:read(exits),leave:read(leave),absences:read(absences),overtime:read(overtime)}}/>
  <div className="grid3">
   <DwCard title={t("Staff by department","Par service")}>{!staff?missing(staffFailed):byDept.length?<Bars rows={byDept}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Staff by job","Par poste")}>{!staff?missing(staffFailed):byJob.length?<Bars rows={byJob}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Staff by sex","Par sexe")}>{staff&&!staff.sexShown?<p className="fnote">{t("Kept by Human Resources: your job does not show it.","Gardé par les ressources humaines : votre poste ne l’affiche pas.")}</p>:!staff?missing(staffFailed):active.length?<Bars rows={bySex(active,lang==="fr")}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Leave by status","Congés par statut")}>{chart(leave,byLeave)}</DwCard>
   <DwCard title={t(`Turnover: joined and left in ${year}`,`Mouvements ${year}`)}>{!staff?missing(staffFailed):chart(exits,[[t("Joined","Arrivées"),moved.joined],[t("Left","Départs"),moved.left]])}</DwCard>
   <DwCard title={t("Absences recorded","Absences")}>{chart(absences,count(absences.rows.map(inDept)))}</DwCard>
   <DwCard title={t("Overtime hours","Heures supplémentaires")}>{chart(overtime,hourTotals(overtime.rows.map(r=>[inDept(r),r.f.hours])))}</DwCard>
   <DwCard title={t("Monthly staff cost","Coût mensuel du personnel")}>{pay===null?<DwEmpty>{t("Loading…","Chargement…")}</DwEmpty>
    :pay==="denied"?<DwEmpty>{t("Your job does not include pay figures.","Votre poste ne donne pas accès aux chiffres de la paie.")}</DwEmpty>
    :pay==="failed"?<DwEmpty>{t("The pay figures could not be read.","Les chiffres de la paie n’ont pas pu être lus.")}</DwEmpty>
    :cost?<><Bars rows={cost.rows} show={money}/><p className="fnote">{t("Gross pay, latest approved pay run: ","Salaire brut, dernière paie approuvée : ")}{cost.month} · {cost.currency}</p></>:<DwEmpty>{t("No pay run is approved yet.","Aucune paie n’est encore approuvée.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Training by status","Formations")}>{chart(training,states("training",training))}</DwCard>
   <DwCard title={t("Licences by status","Autorisations")}>{chart(licences,states("licences",licences))}</DwCard>
  </div>
 </>;
}
