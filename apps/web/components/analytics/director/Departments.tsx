/**
 * One page of the director's workspace (drawing 12). Departments: the list, one department opened, the heads and assistants, and the wards and clinics.
 */
import {PeopleFrame} from "../../hr/people/Frame";
import {departmentIcon} from "./DepartmentStaff";
import {DepartmentPostsCard} from "../../hr/people/DepartmentDesk";
import {ChartColumn,TriangleAlert,Eye,Plus,Printer,User,UserCog,UserPlus} from "lucide-react";
import {Banner,Btn,Card,Crumb,Empty,Head,Kv,ListTools,NcTable,NotConnected,Table,Timeline} from "../../dashboards/dw/dw";
import {departmentName,serviceKey} from "../../../lib/service-names";
import {incidentNo} from "../../../lib/nursing/incidents";
import {showTime} from "../../../lib/facility-profile";
import {DepartmentActivity} from "../../statistics/DepartmentTable";
import {displayValue} from "../../../lib/statistics/table.mjs";
import {FigureTable} from "../../statistics/FigureTable";
import {Busy} from "../../statistics/ui";
import dirCss from "./director.module.css";
import {PAGE,num,bucketsOf,type DRow,either,nOf} from "./shared";
import type {ReactNode} from "react";
import type {Director} from "./context";

export function departmentsPage(w:Director){
 const {perRows,openDep,depStaff,depPeople,accountOf,staffFig,L,heads,tr,depList,ls,lq,incidents,key,go,giveAction,form_,more,periodItem,periodBar,retryBar,period,choice,incidentCols,incidentRow,
  leadHistory,part,reread,listBar,exportList,printList,figureDoc,covers,incidentWord,levelWord,staffLink}=w;
 /* A department's own figures: the statistics rows broken down by this one ward or clinic (the same rows as the Departments table). */
 const isDept=(value:string,d:{code?:unknown;name?:unknown})=>[d.code,d.name].some(x=>!!x&&serviceKey(String(x))===serviceKey(value));
 const deptRows=(name:string)=>perRows.filter(r=>r.status!=="NOT_CAPTURED"&&Object.keys(r.dims).length===1
  &&(Object.values(r.dims)[0]===name||!!openDep&&isDept(Object.values(r.dims)[0],openDep)));
 /** Patients of a department: consultations completed in its clinic and admissions to its ward. null when the statistics know neither. */
 const patientsOf=(d:DRow):number|null=>{
  const l=[...bucketsOf(perRows,"outpatient.consultations_completed","clinic"),
   ...bucketsOf(perRows,"inpatient.admissions","ward")].filter(r=>isDept(Object.values(r.dims)[0],d));
  return l.length?l.reduce((n,r)=>n+(num(r)??0),0):null;};
 const activeIn=(d:DRow):number|null=>{const x=staffFig&&typeof staffFig==="object"?(staffFig.byDepartment as DRow[]).find(y=>y.code===d.code):undefined;
  return x?nOf(x.active):null;};
 const depLabel=(d:DRow)=>departmentName(String(d.name??d.code??""),L)??"";
 /** HR keeps the last person named even after that person has left: such a head has no power there, so the page says it and counts nobody. */
 const leader=(d:DRow,post:"head"|"assistant")=>{const name=d[post+"Name"];
  return !name?"":String(name)+(d[post+"Current"]===false?tr(" (no longer in this department)"," (n’est plus dans ce service)"):"");};
 const hasHead=(d:DRow)=>!!d.headName&&d.headCurrent!==false;
 const depHead=(d:DRow)=>d.headName?leader(d,"head"):heads&&typeof heads==="object"?tr("No head named","Aucun responsable désigné"):"";
 /** The same words as a link to the person's staff file. */
 const leaderLink=(d:DRow,post:"head"|"assistant")=>d[post+"Name"]?staffLink(d[post+"StaffId"],leader(d,post)):tr("not named","non désigné");
 const depAll=Array.isArray(depList)?depList:[];
 const depRows=(rows=>ls.de==="name"?[...rows].sort((a,b)=>depLabel(a).localeCompare(depLabel(b)))
  :rows)(depAll.filter(d=>(depLabel(d)+" "+depHead(d)).toLowerCase().includes((lq.de??"").trim().toLowerCase())));
 const headsRead=!!heads&&typeof heads==="object";
 const headless=headsRead?depAll.filter(d=>!hasHead(d)).length:0;
 const asked=headsRead?depAll.filter(d=>d.pendingCanDecide===true||d.assistantPendingCanDecide===true).length:0;
 /** The buttons wait for the staff of the department: opened earlier, the form would say that they could not be read. */
 const reading=!!openDep&&depStaff===null;
 const depCols=[tr("Department","Service"),tr("Patients","Patients"),tr("Staff","Personnel"),tr("Revenue","Recettes"),""];
 const figure=(n:number|null)=>n===null?"—":String(n);
 const depPlain=depRows.map(d=>[depLabel(d),depHead(d),figure(patientsOf(d)),figure(activeIn(d))]);
 const depIncidents=openDep&&Array.isArray(incidents)
  ?incidents.filter(i=>{const p=(i.place??"").toLowerCase();return !!p&&[openDep.name,depLabel(openDep)].some(x=>!!x&&p.includes(String(x).toLowerCase()));}):[];
 const depTitle=openDep?depLabel(openDep):key??"";
 return key?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={depTitle}/>
  <Head icon={PAGE.departments.icon} title={depTitle}
   sub={openDep&&heads&&typeof heads==="object"
    ?tr("Head: ","Responsable : ")+(openDep.headName?leader(openDep,"head"):tr("not named","non désigné"))
     +(openDep.pendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):"")+" · "+tr("Assistant: ","Adjoint : ")
     +(openDep.assistantName?leader(openDep,"assistant"):tr("not named","non désigné"))
     +(openDep.assistantPendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):"")
    :""}>
   {/* A ward or a clinic that is no department of HR has figures only: nobody can be named there. */}
   {openDep&&<><Btn primary icon={Plus} label={tr("Give an action","Confier une action")} disabled={accountOf===null} onClick={()=>{
     const owner=accountOf instanceof Map&&hasHead(openDep)?accountOf.get(String(openDep.headStaffId)):undefined;
     giveAction("",owner,owner||!hasHead(openDep)?"":tr("The head has no sign-in: choose another person.","Le responsable n’a pas de compte : choisissez une autre personne."));}}/>
    <Btn icon={User} label={hasHead(openDep)?tr("Change head","Changer de responsable"):tr("Name a head","Nommer un responsable")} disabled={reading}
     onClick={form_("head")}/></>}
   {more("departments",
    [...(openDep&&!reading?[{key:"assistant",icon:UserPlus,label:openDep.assistantStaffId?tr("Change assistant","Changer l’adjoint")
      :tr("Name an assistant","Nommer un adjoint"),onClick:form_("assistant")}]:[]),periodItem])}
  </Head>
  {periodBar}{retryBar(period)}
  {(openDep||depList===null)&&<Card title={choice.preset==="thisMonth"?tr("This month","Ce mois"):tr("This period","Cette période")} id="de-m">
   {period.loading||depList===null?<Busy/>
    :<Kv rows={[...(openDep&&headsRead?[[tr("Head","Responsable"),leaderLink(openDep,"head")],[tr("Assistant","Adjoint"),leaderLink(openDep,"assistant")]] as [string,ReactNode][]:[]),
     [tr("Patients","Patients"),<span key="p" className="tnum">{openDep?figure(patientsOf(openDep)):"—"}</span>],
     [tr("Staff","Personnel"),<span key="s" className="tnum">{openDep?figure(activeIn(openDep)):"—"}</span>],
     [tr("Revenue","Recettes"),tr("Not split by department yet","Pas encore réparties par service")],
     [tr("Open matters","Dossiers ouverts"),<span key="o" className="tnum">{Array.isArray(incidents)?depIncidents.filter(i=>i.status!=="CLOSED").length:"—"}</span>]]}/>}
  </Card>}
  {depList==="unread"&&<NotConnected title={tr("Not read","Non lu")} why={tr("The departments could not be read.","Les services n’ont pas pu être lus.")}/>}
  {/* Who works here, the head and the assistant included, each with the way to the staff file. */}
  {openDep&&<Card title={tr("Staff of this department","Personnel de ce service")} id="de-s" extra={printList(tr("Staff of this department","Personnel de ce service")+" · "+depTitle,[tr("Person","Personne"),tr("Job","Poste"),tr("Role","Rôle")],
   (Array.isArray(depPeople)?depPeople:[]).map(p=>[[p.givenName,p.familyName].filter(Boolean).join(" "),p.jobTitle?String(p.jobTitle):"—",p.role==="HEAD"?tr("Head","Responsable"):p.role==="ASSISTANT"?tr("Assistant","Adjoint"):""]))}>
   {depPeople===null?<Busy/>:!Array.isArray(depPeople)?<NotConnected title={tr("Not read","Non lu")} why={tr("The staff of this department could not be read.","Le personnel de ce service n’a pas pu être lu.")}/>
    :depPeople.length?<Table cols={[tr("Person","Personne")]} rows={depPeople.map(p=>({key:String(p.id),cells:[<>{staffLink(p.id,[p.givenName,p.familyName].filter(Boolean).join(" ")
      +(p.jobTitle?" · "+String(p.jobTitle):""))}{p.role==="HEAD"?<small>{tr("Head","Responsable")}</small>:p.role==="ASSISTANT"?<small>{tr("Assistant","Adjoint")}</small>:null}</>]}))}/>
    :<Empty>{tr("Nobody is placed in this department.","Personne n’est placé dans ce service.")}</Empty>}
  </Card>}
  {(rows=>rows.length>0&&<Card title={tr("Figures","Chiffres")} id="de-f" extra={printList(tr("Figures","Chiffres")+" · "+depTitle,[tr("Item","Élément"),tr("Value","Valeur")],rows.map(r=>[r.indicator,displayValue(r,L)]),covers)}><FigureTable rows={rows} caption={depTitle} showArea/></Card>)(deptRows(key))}
  <Card title={tr("Incidents","Incidents")} id="de-i" extra={printList(tr("Incidents","Incidents")+" · "+depTitle,[tr("Incident","Incident"),tr("When","Quand"),tr("Level","Gravité"),tr("State","État")],
   depIncidents.map(i=>[(i.number?incidentNo({number:i.number})+" · ":"")+i.description.slice(0,160),showTime(i.occurredAt),levelWord(i.severity),incidentWord(i)]))}>
   {incidents===null?<Busy/>
    :!Array.isArray(incidents)?<NcTable cols={incidentCols} why={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")}/>
    :depIncidents.length?<Table cols={incidentCols} rows={depIncidents.map(incidentRow)}/>
    :<Empty>{tr("No incident names this department as its place.","Aucun incident ne cite ce service comme lieu.")}</Empty>}
  </Card>
  <Card title={tr("History","Historique")} id="de-h">
   {openDep?.id&&leadHistory===null?<Busy/>
    :openDep?.id&&!Array.isArray(leadHistory)?<NotConnected title={tr("Not read","Non lu")} why={tr("The history of heads could not be read.","L’historique des responsables n’a pas pu être lu.")}/>
    :<Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")}
     items={(Array.isArray(leadHistory)?leadHistory
      :[]).map((x,i,all)=>({x,newest:!all.slice(0,i).some(y=>y.post===x.post&&y.status===x.status)})).map(({x,newest})=>({key:String(x.id),
       what:(x.post==="HEAD"?tr("Head of department","Responsable"):tr("Assistant","Adjoint"))+": "+either(x,"staffName","staff_name"),
       meta:showTime(either(x,"decidedAt","decided_at")||either(x,"proposedAt","proposed_at"))+" · "
        +(x.status==="PENDING"||x.status==="PROPOSED"?tr("waiting for a second person","attend une seconde personne")
         :/REJECT|REFUS/.test(String(x.status))?tr("refused","refusé"):x.action==="END"?tr("ended","terminé"):newest?tr("in force","en vigueur"):tr("replaced","remplacé")),
       note:x.reason?String(x.reason):undefined}))}/>}
 </Card></>
  :part==="heads"?<>
   <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={tr("Heads and assistants","Responsables et adjoints")}/>
   <Head icon={UserCog} title={tr("Heads and assistants","Responsables et adjoints")} sub={tr("Who leads each department.","Qui dirige chaque service.")}/>
   <PeopleFrame profile="director"><DepartmentPostsCard onChanged={reread}/></PeopleFrame></>
  :part==="figures"?<>
   <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={tr("Wards and clinics","Unités et consultations")}/>
   <Head icon={ChartColumn} title={tr("Wards and clinics","Unités et consultations")}
    sub={tr("The activity of each ward and each clinic.","L’activité de chaque unité et de chaque consultation.")}>
    <Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={period.loading||!perRows.length} onClick={()=>figureDoc(tr("Wards and clinics","Unités et consultations"),perRows)}/>
    {more("departments",[periodItem])}</Head>
   {periodBar}
   <Card title={tr("Activity","Activité")} id="dr-deps">
    <DepartmentActivity rows={perRows} states={period.states} onRetry={period.retry} onOpen={n=>go("departments",n)}/></Card>
  </>
  :<>
   <Head icon={PAGE.departments.icon} title={PAGE.departments[L]} sub={tr("Head, activity and open matters.","Responsable, activité et dossiers ouverts.")}>
    {printList(PAGE.departments[L],[tr("Department","Service"),tr("Head","Responsable"),tr("Patients","Patients"),tr("Staff","Personnel")],depPlain,covers)}
    {more("departments",
     [{key:"heads",icon:UserCog,label:tr("Heads and assistants","Responsables et adjoints"),onClick:()=>go("departments",null,"heads")},
      {key:"figures",icon:ChartColumn,label:tr("Wards and clinics","Unités et consultations"),onClick:()=>go("departments",null,"figures")},periodItem])}
   </Head>
   {headless>0&&<Banner icon={TriangleAlert} title={headless===1?tr("1 department has no head","1 service n’a pas de responsable")
     :headless+tr(" departments have no head"," services n’ont pas de responsable")}
    action={<Btn primary icon={UserCog} label={tr("Name heads","Nommer les responsables")} onClick={()=>go("departments",null,"heads")}/>}/>}
   {asked>0&&<Banner icon={TriangleAlert} title={asked===1?tr("1 choice of a head or an assistant waits for you","1 choix de responsable ou d’adjoint vous attend")
     :asked+tr(" choices of heads or assistants wait for you"," choix de responsables ou d’adjoints vous attendent")}
    action={<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("departments",null,"heads")}/>}/>}
   {periodBar}{retryBar(period)}
   <div className="cx-card">{listBar("de",depRows.length,depAll.length)}
    {depList===null?<Busy/>
     :depList==="unread"?<NcTable cols={depCols} why={tr("The departments could not be read.","Les services n’ont pas pu être lus.")}/>
     :depAll.length===0?<Empty>{tr("No department recorded yet. Human Resources adds them.","Aucun service enregistré pour l’instant. Les Ressources humaines les ajoutent.")}</Empty>
     :depRows.length===0?<Empty>{tr("No department matches.","Aucun service ne correspond.")}</Empty>
     :<Table cols={depCols}
      rows={depRows.map(d=>{const I=departmentIcon({code:String(d.code??""),name:String(d.name??"")});
       return {key:String(d.id??d.code),
        cells:[<><b><I aria-hidden="true" className={dirCss.mark}/>{depLabel(d)}</b><small>{d.headName?leaderLink(d,"head"):depHead(d)}</small></>,
         <span key="p" className="tnum">{period.loading?"…":figure(patientsOf(d))}</span>,<span key="s" className="tnum">{staffFig===null?"…":figure(activeIn(d))}</span>,
         "—",<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("departments",String(d.name??d.code))}/>]};})}/>}
    <p className="fnote">
     {tr("Patients: consultations completed and admissions of the period; other departments show a dash. ",
      "Patients : consultations terminées et admissions de la période ; les autres services affichent un tiret. ")}
     {tr("Revenue is not split: a charge does not carry its department yet.","Recettes non réparties : un acte ne porte pas encore son service.")}</p></div>
   <ListTools>{exportList("departments",[tr("Department","Service"),tr("Head","Responsable"),tr("Patients","Patients"),tr("Staff","Personnel")],depPlain)}</ListTools></>;
}
