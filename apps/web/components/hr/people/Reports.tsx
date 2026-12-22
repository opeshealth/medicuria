"use client";
/** Reports (9-hr.html, reports()): documents first, then charts. Only figures the HR service returns are drawn; the rest says "Not connected". */
import {Download,Printer} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {hireDateText} from "../../../lib/hr/hire-date";
import {col,pick,statusOf} from "../../../lib/hr/people/model";
import {loadStaffPage,type StaffRow} from "../../../lib/hr/people/source";
import {DwCard,DwEmpty,DwHead} from "../dw/Dw";
import {Bars,Btn,NotConnected,Row} from "./blocks";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {cellValue,exportCsv,fmtDate,useOrg,useRows} from "./lists";

export function Reports(){
 const p=usePeople();const {t,lang}=p;
 const org=useOrg();
 const leave=useRows("leave");
 const [staff,setStaff]=useState<{rows:StaffRow[];total:number}|null>(null);
 useEffect(()=>{const c=new AbortController();void loadStaffPage({page:0,size:100},c.signal).then(r=>{if(r.ok&&!c.signal.aborted)setStaff({rows:r.data.items,total:r.data.total});});return()=>c.abort();},[]);
 const dept=(code:string)=>org?.departments.find(d=>d.code===code)?.name??code;
 const count=(a:string[]):[string,number][]=>[...new Set(a)].map(k=>[k,a.filter(x=>x===k).length] as [string,number]).sort((x,y)=>y[1]-x[1]);
 const active=useMemo(()=>(staff?.rows??[]).filter(s=>s.status!=="TERMINATED"),[staff]);
 const byDept=count(active.map(s=>dept(s.departmentCode))),byJob=count(active.map(s=>s.positionTitle)).slice(0,10);
 const lc=col("leave")!;
 const byLeave=count(leave.rows.map(r=>statusOf(lc,r.status).l[lang==="fr"?1:0]));
 const staffDoc=()=>p.openPreview({name:t("Staff register","Registre du personnel"),no:"REG-"+new Date().getFullYear(),title:t("STAFF REGISTER","REGISTRE DU PERSONNEL"),body:
  <table><thead><tr><th>{t("Staff ID","Matricule")}</th><th>{t("Name","Nom")}</th><th>{t("Job","Poste")}</th><th>{t("Department","Service")}</th><th>{t("Hired","Embauché le")}</th></tr></thead>
   <tbody>{(staff?.rows??[]).map(s=><tr key={s.id}><td>{s.staffNumber}</td><td>{s.familyName} {s.givenName}</td><td>{s.positionTitle}</td><td>{dept(s.departmentCode)}</td><td>{hireDateText(s,lang==="fr",d=>fmtDate(d,lang))}</td></tr>)}</tbody></table>});
 const leaveDoc=()=>p.openPreview({name:t("Leave register","Registre des congés"),no:"LV-"+new Date().getFullYear(),title:t("LEAVE REGISTER","REGISTRE DES CONGÉS"),body:
  <table><thead><tr><th>{t("Employee","Employé")}</th><th>{t("First day","Premier jour")}</th><th>{t("Last day","Dernier jour")}</th><th>{t("Status","Statut")}</th></tr></thead>
   <tbody>{leave.rows.map(r=><tr key={r.id}><td>{r.staffName??"—"}</td><td>{cellValue(lc.fields.find(f=>f.k==="from")!,r.f.from,lang,org)}</td><td>{cellValue(lc.fields.find(f=>f.k==="to")!,r.f.to,lang,org)}</td><td>{statusOf(lc,r.status).l[lang==="fr"?1:0]}</td></tr>)}</tbody></table>});
 const off=(c:string)=>t("Not connected: "+pick(col(c)!.title,"en")+" is not served yet.","Non connecté : "+pick(col(c)!.title,"fr")+" n’est pas encore servi.");
 const exportStaff=()=>exportCsv("staff-figures",[[t("Department","Service"),t("Staff","Personnel")],...byDept.map(x=>[x[0],String(x[1])])]);
 return <>
  <DwHead title={t("Reports","Rapports")} sub={t("Documents first, then charts.","Les documents d’abord, puis les graphiques.")} icon={icon("ChartColumn")}/>
  <DwCard title={t("Documents to preview and print","Documents à prévisualiser et imprimer")}>
   <Row>
    <Btn label={t("Staff register","Registre du personnel")} icon={Printer} onClick={staffDoc} disabled={!staff?.rows.length} title={t("No staff to print","Aucun employé à imprimer")}/>
    <Btn label={t("Establishment table","Tableau des emplois")} icon={Printer} disabled title={off("establishment")}/>
    <Btn label={t("Leave register","Registre des congés")} icon={Printer} onClick={leaveDoc} disabled={!leave.rows.length} title={t("No leave request to print","Aucune demande de congé à imprimer")}/>
    <Btn label={t("Licence register","Registre des autorisations")} icon={Printer} disabled title={off("licences")}/>
    <Btn label={t("Export staff figures","Exporter les effectifs")} icon={Download} onClick={exportStaff} disabled={!byDept.length} title={t("No figures yet","Pas encore de chiffres")}/>
   </Row>
   <NotConnected reason={t("Establishment and licence registers need lists the HR service does not serve yet; their buttons stay off.","Les registres des emplois et des autorisations exigent des listes que le service RH ne sert pas encore ; leurs boutons restent éteints.")}/>
  </DwCard>
  <div className="grid3">
   <DwCard title={t("Staff by department","Par service")}>{byDept.length?<Bars rows={byDept}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}{staff&&staff.total>staff.rows.length&&<p className="fnote">{t(`The first ${staff.rows.length} of ${staff.total} are counted.`,`Les ${staff.rows.length} premiers sur ${staff.total} sont comptés.`)}</p>}</DwCard>
   <DwCard title={t("Staff by job","Par poste")}>{byJob.length?<Bars rows={byJob}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Staff by sex","Par sexe")}><NotConnected reason={t("Sex is not served by the HR service yet.","Le sexe n’est pas encore servi par le service RH.")}/></DwCard>
   <DwCard title={t("Leave by status","Congés par statut")}>{byLeave.length?<Bars rows={byLeave}/>:<DwEmpty>{t("Nothing to count.","Rien à compter.")}</DwEmpty>}</DwCard>
   <DwCard title={t("Turnover: joined and left this year","Mouvements de l’année")}><NotConnected reason={t("Joiners and leavers by year are not served yet.","Les arrivées et départs par année ne sont pas encore servis.")}/></DwCard>
   <DwCard title={t("Absences recorded","Absences enregistrées")}><NotConnected reason={t("Absence records are not served yet.","Les absences ne sont pas encore servies.")}/></DwCard>
   <DwCard title={t("Overtime hours","Heures supplémentaires")}><NotConnected reason={t("Overtime requests are not served yet.","Les demandes d’heures supplémentaires ne sont pas encore servies.")}/></DwCard>
   <DwCard title={t("Monthly staff cost","Coût mensuel du personnel")}><NotConnected reason={t("Staff cost comes from payroll runs, read in Payroll, not here.","Le coût du personnel vient des paies, lu dans Paie, pas ici.")}/></DwCard>
   <DwCard title={t("Training by status","Formation par statut")}><NotConnected reason={t("Training records are not served yet.","Les formations ne sont pas encore servies.")}/></DwCard>
   <DwCard title={t("Licences by status","Autorisations par statut")}><NotConnected reason={t("Licences are not served as a list yet.","Les autorisations ne sont pas encore servies en liste.")}/></DwCard>
  </div>
 </>;
}
