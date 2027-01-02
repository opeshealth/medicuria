/**
 * One page of the director's workspace (drawing 12). Staff: the numbers from HR; the workers of each department are drawn by DepartmentStaff.tsx.
 */
import {DepartmentStaff} from "./DepartmentStaff";
import {Clock,Printer,TreePalm,UserPlus,Users,type LucideIcon} from "lucide-react";
import {Bars,Btn,Card,Grid,Head,Kpis,Kv,NotConnected,Row,Table,type Kpi} from "../../dashboards/dw/dw";
import {whatOf} from "../../../lib/audit/activity";
import {departmentName} from "../../../lib/service-names";
import {Busy} from "../../statistics/ui";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {PAGE,type DRow,expiringTitle,nOf} from "./shared";
import type {Director} from "./context";

export function staffPage(w:Director){
 const {staffFig,staffCount,tr,noFigure,L,staffReady,staffSummary,more,onDuty,onLeave,vacant,establishment,dialog,printList,att,attRows,params,chooseDept,allowedModule,openPage}=w;
 /** A tile opens the list behind its number, on the HR page that keeps it (the staff directory, the clock records, the leave), for a job that may open HR. */
 const list=(href:string)=>allowedModule("M24")?{go:()=>openPage(href)}:{};
 const byDepartment=staffFig&&typeof staffFig==="object"?staffFig.byDepartment as DRow[]:[];
 /** A job without the staff files still sees the number employed: the HR figures count the active people of each department. */
 const employed=typeof staffCount==="number"?staffCount:staffCount!==null&&byDepartment.length?byDepartment.reduce((n,x)=>n+nOf(x.active),0):staffCount;
 const staffTile=(label:string,icon:LucideIcon,read:unknown,tone?:Kpi["tone"]):Kpi=>typeof read==="number"?{label,value:String(read),icon,tone}
  :read==="unplanned"?{label,value:"—",icon,tone:"off",hint:tr("No posts planned yet","Aucun poste planifié pour l’instant")}:{label,icon,...noFigure(read)};
 const staffCard=(items:[string,number][],empty:string,note?:string)=>staffFig===null?<Busy/>
  :typeof staffFig!=="object"?<NotConnected title={tr("Not read","Non lu")} why={tr("HR staff figures could not be read.","Les chiffres du personnel n’ont pas pu être lus.")}/>
  :<><Bars items={items} empty={empty}/>{note&&<p className="fnote">{note}</p>}</>;
 /** The jobs behind the number of vacant posts. Posts are planned by Human Resources, so the panel says where. */
 const openPosts=()=>dialog(tr("Posts vacant","Postes vacants"),<>
  <Row>{printList(tr("Posts vacant","Postes vacants"),[tr("Job","Emploi"),tr("Department","Service"),tr("Planned","Prévus"),tr("Working","En poste"),tr("Vacant","Vacants")],
   (establishment&&typeof establishment==="object"?establishment.jobs:[]).filter(x=>x.planned!=null).map(x=>[String(x.title??""),departmentName(String(x.department??""),L)??"",...[x.planned,x.active,x.vacant].map(v=>String(v??"—"))]))}</Row>
  <Table cols={[tr("Job","Emploi"),tr("Planned","Prévus"),tr("Working","En poste"),tr("Vacant","Vacants")]}
   rows={(establishment&&typeof establishment==="object"?establishment.jobs:[]).filter(x=>x.planned!=null).map((x,i)=>({key:String(x.positionId??i),
    cells:[<><b>{String(x.title??"")}</b><small>{departmentName(String(x.department??""),L)}</small></>,...[x.planned,x.active,x.vacant].map((v,j)=>
     <span key={j} className="tnum">{String(v??"—")}</span>)]}))}/>
  <p className="fnote">{tr("Human Resources proposes the number of posts for each job.","Les Ressources humaines proposent le nombre de postes de chaque emploi.")}</p></>);
 const absence=(staffFig&&typeof staffFig==="object"?staffFig.absenceThisMonth??{}:{}) as DRow;
 return <>
  <Head icon={Users} title={PAGE.staff[L]}
   sub={tr("The numbers, and the workers of each department. HR keeps the files.","Les effectifs, et le personnel de chaque service. Les RH tiennent les dossiers.")}>
   <Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} disabled={!staffReady} onClick={staffSummary}/>{more("staff")}</Head>
  <Kpis items={[{...staffTile(tr("Employed","Employés"),Users,employed),...list("/workforce/hr/directory")},// This counts who clocked in; the pages of the doctors, nurses and areas list who is on the roster now.
   {...(tile=>typeof onDuty==="number"?{...tile,hint:tr("Clocked in now","Pointés présents")}:tile)(staffTile(tr("On duty now","En service"),Clock,onDuty,"ok")),...list("/workforce/hr/attendance")},
   {...staffTile(tr("On leave today","En congé"),TreePalm,onLeave),...list(HR_PATH.list("leave"))},
   {...staffTile(tr("Posts vacant","Postes vacants"),UserPlus,vacant,typeof vacant==="number"&&vacant>0?"warn":undefined),
    ...(typeof vacant==="number"?{go:openPosts}:{})}]}/>
  <Grid n={3}>
   <Card title={tr("By department","Par service")} id="st-dep">
    {staffCard(byDepartment.map(x=>[departmentName(String(x.name??x.code),L)??"",nOf(x.active)] as [string,number]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8),
     tr("Nobody is placed in a department yet.","Personne n’est encore placé dans un service."),
     byDepartment.filter(x=>nOf(x.active)>0).length>8?tr("The eight largest; all are in the tabs below.","Les huit plus grands ; tous sont dans les onglets ci-dessous.")
      :undefined)}
   </Card>
   <Card title={expiringTitle(staffFig,tr)} id="st-exp">
    {staffCard((staffFig&&typeof staffFig==="object"?staffFig.expiring as DRow[]??[]:[]).map(x=>[whatOf(String(x.kind),L),nOf(x.count)] as [string,number]),
     tr("Nothing expires.","Rien n’expire."))}
   </Card>
   <Card title={tr("Absence this month","Absences")} id="st-abs">
    {staffCard([[tr("Staff on leave","Personnes en congé"),nOf(absence.staff)],[tr("Days of leave","Jours de congé"),nOf(absence.days)]],"",
     tr("Approved leave.","Congés approuvés."))}
    {att&&<><Kv rows={attRows(att)}/>
     <p className="fnote">
      {att.recorded===true
       ?tr("Arrivals are compared with the published roster. A shift without a clock record is not an absence until Human Resources decides so.",
        "Les arrivées sont comparées au planning publié. Un poste sans pointage n’est une absence que si les Ressources humaines le décident.")
       :tr("Nobody clocked in this month, so lateness cannot be counted.","Personne n’a pointé ce mois-ci : les retards ne peuvent pas être comptés.")}
    </p></>}
   </Card>
  </Grid>
  <DepartmentStaff lang={L} chosen={params.get("department")} onChoose={chooseDept}/></>;
}
