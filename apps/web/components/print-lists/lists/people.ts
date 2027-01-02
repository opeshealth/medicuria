/** Printed lists of human resources. Every page of a list is read; a list that failed or changed while it was read is not printed as complete. */
import {Briefcase,Building2,CalendarDays,CalendarOff,Clock,Fingerprint,GraduationCap,IdCard,Phone,ShieldCheck,UserCheck,Users} from "lucide-react";
import {readFacilityProfile,valueAt} from "../../../lib/facility-configuration/facility-settings";
import {facilityToday,facilityZone,showTime} from "../../../lib/facility-profile";
import {departmentName,learnFrenchNames} from "../../../lib/service-names";
import {departmentSlugs} from "../../../lib/hr/people/department-slug";
import {attendanceSheet,departmentSheet,employeeRecordSheet,employeeSheet,jobsSheet,leaveSheet,licenceSheet,monthDays,noEmployeeSheet,onDutySheet,phoneSheet,rosterSheet,rostersFor,shiftTimesSheet,trainingSheet,weekOf} from "../../../lib/print-lists/people";
import type {Clock as ClockRecord,Contract,Credential,Department,Directory,EmployeeRecord,Env,Establishment,Head,Leave,Roster,Shift,Staff,Template,Training,UnitDay} from "../../../lib/print-lists/people";
import {ListReadError,readExtra,readJson} from "../read";
import type {Lang,Option,Param,PrintGroup} from "../types";

const HR="/api/hr/proxy/";
/** The largest page the HR service gives, and how many reads run side by side. */
const PAGE=100,TOGETHER=6;
type Page<T>={items:T[];total:number};
async function each<A,B>(items:readonly A[],run:(x:A)=>Promise<B>):Promise<B[]>{
 const out:B[]=[];
 for(let i=0;i<items.length;i+=TOGETHER)out.push(...await Promise.all(items.slice(i,i+TOGETHER).map(run)));
 return out;
}
/** Every page of a list. A list that moved while it was read, so that lines are missing, is refused rather than printed short. */
async function every<T extends {id:string}>(path:string,query:Record<string,string|undefined>,signal?:AbortSignal,seen?:(p:Page<T>)=>void):Promise<T[]>{
 const url=(page:number)=>HR+path+"?"+new URLSearchParams({...Object.fromEntries(Object.entries(query).filter((x):x is [string,string]=>!!x[1])),page:String(page),size:String(PAGE)});
 const first=await readJson<Page<T>>(url(0),signal);
 const rest=await each(Array.from({length:Math.max(0,Math.ceil(first.total/PAGE)-1)},(_,i)=>i+1),n=>readJson<Page<T>>(url(n),signal));
 [first,...rest].forEach(p=>seen?.(p));
 const all=new Map([first,...rest].flatMap(p=>p.items).map(x=>[x.id,x]));
 if(all.size<first.total)throw new ListReadError("unavailable");
 return [...all.values()];
}
/** A part another right opens: null when the service refuses it to this job. Any other failure stops the list. */
async function ifAllowed<T>(read:Promise<T>):Promise<T|null>{try{return await read;}catch(e){if(e instanceof ListReadError&&e.kind==="forbidden")return null;throw e;}}

const staffOf=(signal?:AbortSignal)=>every<Staff>("staff",{},signal);
/** The staff with the sex of each person, which the service gives only to a job that may read the private part of a file (`sexShown`). */
async function staffWithSex(signal?:AbortSignal):Promise<{staff:Staff[];sexShown:boolean}>{let sexShown=true;
 const staff=await every<Staff>("staff",{includeSex:"true"},signal,p=>{if((p as {sexShown?:boolean}).sexShown!==true)sexShown=false;});return {staff,sexShown};}
/** How many days before its end a contract or a licence is called "soon": the hospital's own setting, null when it cannot be read. */
async function warnDaysOf(signal?:AbortSignal):Promise<number|null>{const days=valueAt(await readExtra<unknown>(HR+"facility-settings",signal),"settings.key=hr_expiry_warning_days.value");return typeof days==="number"?days:null;}
/** Learns the hospital's own French department names before a list that only carries the English ones. */
const frenchNames=(signal?:AbortSignal)=>ifAllowed(organisation(signal));
const directoryOf=(signal?:AbortSignal)=>readJson<Directory>(HR+"staff-directory",signal);
const organisation=async(signal?:AbortSignal)=>{const all=await readJson<{departments:Department[]}>(HR+"organisation",signal);learnFrenchNames(all);return all.departments;};
/** All departments, or for a head without the hospital-wide right the departments that person belongs to. */
async function departmentsOf(signal?:AbortSignal):Promise<{all:boolean;items:Department[]}>{
 const all=await ifAllowed(organisation(signal));
 return all?{all:true,items:all}:{all:false,items:(await ifAllowed(readJson<{items:Department[]}>(HR+"me/departments",signal)))?.items??[]};
}
/** The hospital's clock decides which day a shift belongs to. Without it nothing is printed: a wrong hour on a roster is worse than none. */
async function envOf(lang:Lang,signal?:AbortSignal,clock=false):Promise<Env>{
 let zone=facilityZone();
 if(clock&&!zone)zone=(await readFacilityProfile()).timeZone??(await readExtra<{timeZone?:string}>(HR+"rosters/shifts",signal))?.timeZone??null;
 if(clock&&!zone)throw new ListReadError("unavailable");
 return {lang,zone:zone??"UTC",today:facilityToday(),day:d=>showTime(d+"T00:00:00Z",{utc:true,part:"date"}).replace(/ UTC$/,"")};
}
const words=(lang:Lang,en:string,fr:string)=>lang==="fr"?fr:en;
const ALL="*";
const options=(lang:Lang,items:Department[],key:"id"|"code"):Option[]=>items.map(d=>({value:d[key],label:departmentName(d.name,lang)??d.name})).sort((a,b)=>a.label.localeCompare(b.label,lang));
const everyDepartment=(lang:Lang):Option=>({value:ALL,label:words(lang,"All departments","Tous les services")});
const DEPARTMENT:[string,string]=["Department","Service"];
/** The staff list: alphabetical, or one group per department. Pay, identity card, bank and health data are never read for it. */
async function staffSheet(lang:Lang,param:Record<string,string>,alphabetical:boolean,signal?:AbortSignal){
 const [env,people,departments,contracts,directory,warnDays]=await Promise.all([envOf(lang,signal),staffWithSex(signal),organisation(signal),every<Contract>("contracts",{status:"ACTIVE"},signal),ifAllowed(directoryOf(signal)),warnDaysOf(signal)]);
 // The department chosen here or on the page that opened the list; a word no department has gives an empty list, never everybody.
 const slugs=departmentSlugs(departments),wanted=param.department;
 const staff=!wanted||wanted===ALL?people.staff:people.staff.filter(x=>slugs.get(x.departmentCode)===wanted);
 return employeeSheet(env,{staff,departments,contracts,directory,activeOnly:param.who!=="all",alphabetical,sexShown:people.sexShown,warnDays});
}
const WHO:Param={key:"who",label:["Employees","Employés"],kind:"choice",options:({lang})=>[{value:"active",label:words(lang,"All who have not left","Tous ceux qui ne sont pas partis")},{value:"all",label:words(lang,"All, those who have left included","Tous, y compris les départs")}]};

export const PEOPLE:PrintGroup={id:"people",title:["Human resources","Ressources humaines"],icon:Users,lists:[
 {id:"staff-list",institutional:true,read:"hrStaff",title:["Staff list","Liste du personnel"],say:["Every employee from A to Z: staff ID, sex, job, department, work telephone, contract, hire date, state","Chaque employé de A à Z : matricule, sexe, poste, service, téléphone professionnel, contrat, date d’embauche, état"],icon:Users,ref:"STAFF",module:"M24",landscape:true,
  params:[WHO],load:({lang,param,signal})=>staffSheet(lang,param,true,signal)},
 {id:"employee-list",institutional:true,read:"hrStaff",title:["Staff by department","Personnel par service"],say:["Every employee by department: staff ID, sex, job, work telephone, contract, hire date, state","Chaque employé par service : matricule, sexe, poste, téléphone professionnel, contrat, date d’embauche, état"],icon:Users,ref:"EMP",module:"M24",landscape:true,carries:["department"],
  params:[{key:"department",label:DEPARTMENT,kind:"choice",options:async({lang,signal})=>{const all=await organisation(signal),slugs=departmentSlugs(all);
    return [everyDepartment(lang),...options(lang,all,"code").map(o=>({...o,value:slugs.get(o.value)??o.value}))];}},
   WHO],load:({lang,param,signal})=>staffSheet(lang,param,false,signal)},
 {id:"employee-record",read:"hrStaff",title:["Employee record","Fiche de l’employé"],say:["One employee: identity, job, contracts, licences, training and leave. Never pay or health","Un employé : identité, poste, contrats, autorisations, formations et congés. Jamais le salaire ni la santé"],icon:IdCard,ref:"EMPREC",module:"M24",signs:true,
  // Nobody is chosen at first: opening a file is written in the audit log, so it happens only for the person asked for.
  params:[{key:"person",label:["Employee","Employé"],kind:"choice",options:async({lang,signal})=>[{value:"",label:words(lang,"Choose a person","Choisir une personne")},
   ...(await staffOf(signal)).map(x=>({value:x.id,label:x.familyName+" "+x.givenName+" – "+(x.staffId??x.staffNumber)})).sort((a,b)=>a.label.localeCompare(b.label,lang))]}],
  load:async({lang,param,signal})=>{
   const env=await envOf(lang,signal),id=param.person;
   if(!id)return noEmployeeSheet(env);
   const [staff,departments,heads,contracts,credentials,profile,balances,leave,training]=await Promise.all([
    readJson<EmployeeRecord["staff"]>(HR+"staff/"+encodeURIComponent(id),signal),organisation(signal),ifAllowed(readJson<{items:Head[]}>(HR+"departments/heads",signal)),
    every<Contract>("contracts",{staffId:id},signal),every<Credential>("credentials",{staffId:id},signal),ifAllowed(readJson<NonNullable<EmployeeRecord["profile"]>>(HR+"staff/"+encodeURIComponent(id)+"/profile",signal)),
    ifAllowed(readJson<NonNullable<EmployeeRecord["balances"]>>(HR+"leave-balances/"+encodeURIComponent(id),signal)),ifAllowed(every<Leave>("leave-requests",{staffId:id},signal)),
    every<Training>("staff-records",{kind:"training,mandatory",staffId:id},signal)]);
   return employeeRecordSheet(env,{staff,departments,heads:heads?.items??null,contracts,credentials,profile,balances,leave,training});}},
 {id:"duty-roster",institutional:true,read:"hrStaff",title:["Duty roster","Planning de service"],say:["One line per person and the shifts of the month or the week, with the shift times","Une ligne par personne et les services du mois ou de la semaine, avec les horaires"],icon:CalendarDays,ref:"ROST",module:"M24",landscape:true,signs:true,
  params:[{key:"department",label:DEPARTMENT,kind:"choice",options:async({lang,signal})=>{const d=await departmentsOf(signal);return [...(d.items.length===1?[]:[everyDepartment(lang)]),...options(lang,d.items,"id")];}},
   {key:"view",label:["Period","Période"],kind:"choice",options:({lang})=>[{value:"week",label:words(lang,"One week, with the times","Une semaine, avec les horaires")},{value:"month",label:words(lang,"The whole month","Le mois entier")}]},
   {key:"date",label:["A day in that month or week","Un jour de ce mois ou de cette semaine"],kind:"date"}],
  load:async({lang,param,signal})=>{
   const env=await envOf(lang,signal,true),view=param.view==="week"?"week" as const:"month" as const,days=view==="week"?weekOf(param.date):monthDays(param.date),departmentId=param.department===ALL?undefined:param.department||undefined;
   const [lists,templates,staff,leave,departments]=await Promise.all([Promise.all(["PUBLISHED","SUBMITTED","DRAFT"].map(status=>every<Roster>("rosters",{departmentId,status},signal))),
    readJson<Template[]>(HR+"shift-templates",signal),ifAllowed(staffOf(signal)),ifAllowed(every<Leave>("leave-requests",{status:"APPROVED"},signal)),departmentsOf(signal)]);
   const rosters=await each(rostersFor(lists.flat(),days),async r=>({...r,shifts:(await readJson<{shifts:Shift[]}>(HR+"rosters/"+encodeURIComponent(r.id),signal)).shifts}));
   const chosen=departments.items.find(d=>d.id===departmentId);
   return rosterSheet(env,{days,view,rosters,templates,staff,leave,departmentChosen:chosen?departmentName(chosen.name,lang)??chosen.name:everyDepartment(lang).label});}},
 {id:"on-duty-list",institutional:true,title:["Who is on duty","Personnel de service"],say:["Everybody on a published roster on one day, by department, with hours and work telephone","Toutes les personnes sur un planning publié un jour donné, par service, avec horaires et téléphone professionnel"],icon:UserCheck,ref:"DUTY",module:"M24",landscape:true,
  params:[{key:"date",label:["Day","Jour"],kind:"date"},{key:"unit",label:DEPARTMENT,kind:"choice",options:async({lang,signal})=>{const d=await ifAllowed(organisation(signal));
   return d?[everyDepartment(lang),...options(lang,d,"code")]:[{value:"",label:words(lang,"My department","Mon service")}];}}],
  load:async({lang,param,signal})=>{
   const day=param.date,read=(unit:string)=>readJson<UnitDay>(HR+"rosters/shifts?"+new URLSearchParams({date:day,...(unit?{unit}:{})}),signal);
   const [env,directory,staff,units]=await Promise.all([envOf(lang,signal),ifAllowed(directoryOf(signal)),ifAllowed(staffOf(signal)),
    param.unit===ALL?organisation(signal).then(d=>each(d,x=>read(x.code))):read(param.unit).then(x=>[x])]);
   return onDutySheet(env,{day,units,directory,staff,chosen:param.unit===ALL?everyDepartment(lang).label:departmentName(units[0].unit.name,lang)??units[0].unit.name});}},
 {id:"leave-list",title:["Leave of the month","Congés du mois"],say:["Who is on leave in a month, by department, with the dates","Qui est en congé pendant un mois, par service, avec les dates"],icon:CalendarOff,ref:"LEAVE",module:"M24",read:"hrLeave",landscape:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"},{key:"state",label:["Leave","Congés"],kind:"choice",options:({lang})=>[{value:"both",label:words(lang,"Approved and waiting","Approuvés et en attente")},{value:"approved",label:words(lang,"Approved only","Approuvés seulement")}]}],
  load:async({lang,param,signal})=>{
   const withWaiting=param.state!=="approved";
   const [env,leave,staff,departments]=await Promise.all([envOf(lang,signal),Promise.all(["APPROVED",...(withWaiting?["SUBMITTED"]:[])].map(status=>every<Leave>("leave-requests",{status},signal))),ifAllowed(staffOf(signal)),departmentsOf(signal)]);
   return leaveSheet(env,{month:param.month,leave:leave.flat(),departments:departments.items,staff,withWaiting});}},
 {id:"attendance-list",read:"hrAttendance",title:["Attendance of the month","Présences du mois"],say:["Days and hours present for each employee, or every arrival and departure","Jours et heures de présence de chaque employé, ou chaque arrivée et départ"],icon:Fingerprint,ref:"ATT",module:"M24",landscape:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"},{key:"view",label:["Show","Afficher"],kind:"choice",options:({lang})=>[{value:"summary",label:words(lang,"One line per employee","Une ligne par employé")},{value:"records",label:words(lang,"Every arrival and departure","Chaque arrivée et départ")}]},
   {key:"department",label:DEPARTMENT,kind:"choice",options:async({lang,signal})=>[everyDepartment(lang),...options(lang,await ifAllowed(organisation(signal))??[],"code")]}],
  load:async({lang,param,signal})=>{
   const days=monthDays(param.month),department=param.department===ALL?"":param.department;
   const [env,records,staff,departments]=await Promise.all([envOf(lang,signal,true),every<ClockRecord>("attendance",{from:days[0],to:days[days.length-1]},signal),ifAllowed(staffOf(signal)),ifAllowed(organisation(signal))]);
   const chosen=departments?.find(d=>d.code===department);
   return attendanceSheet(env,{month:param.month,records,staff,departments:departments??[],view:param.view==="records"?"records":"summary",department,chosen:chosen?departmentName(chosen.name,lang)??chosen.name:everyDepartment(lang).label});}},
 {id:"licence-list",institutional:true,read:"hrStaff",title:["Professional licences and expiry","Autorisations d’exercer et échéances"],say:["Licences, registrations and certificates, those that have ended first","Autorisations, inscriptions et certificats, les expirés en premier"],icon:ShieldCheck,ref:"LIC",module:"M24",landscape:true,
  params:[{key:"kind",label:["Documents","Documents"],kind:"choice",options:({lang})=>[{value:"licences",label:words(lang,"Licences and registrations","Autorisations et inscriptions à l’Ordre")},{value:"all",label:words(lang,"All, with certificates and qualifications","Tous, avec certificats et diplômes")}]}],
  load:async({lang,param,signal})=>{
   const all=param.kind==="all";
   const [env,credentials,staff,departments,warnDays]=await Promise.all([envOf(lang,signal),every<Credential>("credentials",all?{}:{kind:"LICENCE,REGISTRATION"},signal),staffOf(signal),organisation(signal),warnDaysOf(signal)]);
   return licenceSheet(env,{credentials,staff,departments,warnDays,chosen:all?words(lang,"All professional documents","Tous les documents professionnels"):words(lang,"Licences and registrations","Autorisations et inscriptions à l’Ordre")});}},
 {id:"department-heads",institutional:true,read:"hrStaff",title:["Departments and their heads","Services et chefs de service"],say:["Every department with its head, assistant, telephone and number of staff","Chaque service avec son chef, son adjoint, le téléphone et l’effectif"],icon:Building2,ref:"DEPT",module:"M24",landscape:true,
  load:async({lang,signal})=>{
   const [env,heads,staff,directory]=await Promise.all([envOf(lang,signal),readJson<{items:Head[]}>(HR+"departments/heads",signal),ifAllowed(staffOf(signal)),ifAllowed(directoryOf(signal)),frenchNames(signal)]);
   return departmentSheet(env,{heads:heads.items,staff,directory});}},
 {id:"job-list",institutional:true,read:"hrStaff",title:["Jobs and posts","Postes de travail et effectifs"],say:["Every job by department: posts planned, filled and vacant","Chaque poste par service : effectif prévu, pourvu et vacant"],icon:Briefcase,ref:"JOBS",module:"M24",
  load:async({lang,signal})=>{const [env,posts]=await Promise.all([envOf(lang,signal),readJson<Establishment>(HR+"establishment",signal),frenchNames(signal)]);return jobsSheet(env,posts);}},
 {id:"shift-times",institutional:true,read:"hrStaff",title:["Shift times","Horaires des services"],say:["Every shift of the hospital with its start, end and length","Chaque service de l’hôpital avec son début, sa fin et sa durée"],icon:Clock,ref:"SHIFT",module:"M24",
  load:async({lang,signal})=>{const [env,templates]=await Promise.all([envOf(lang,signal),readJson<Template[]>(HR+"shift-templates",signal)]);return shiftTimesSheet(env,templates);}},
 {id:"staff-phones",institutional:true,title:["Staff telephone directory","Annuaire téléphonique du personnel"],say:["Work telephones by department. Never a personal number","Téléphones professionnels par service. Jamais un numéro personnel"],icon:Phone,ref:"TEL",module:"M24",
  load:async({lang,signal})=>{const [env,directory,staff]=await Promise.all([envOf(lang,signal),directoryOf(signal),ifAllowed(staffOf(signal)),frenchNames(signal)]);return phoneSheet(env,{directory,staff});}},
 {id:"training-list",read:"hrStaff",title:["Training","Formations"],say:["Training sessions and mandatory courses, with dates and validity","Sessions de formation et formations obligatoires, avec dates et validité"],icon:GraduationCap,ref:"TRAIN",module:"M24",landscape:true,
  load:async({lang,signal})=>{
   const [env,training,staff,departments]=await Promise.all([envOf(lang,signal),every<Training>("staff-records",{kind:"training,mandatory"},signal),staffOf(signal),organisation(signal)]);
   return trainingSheet(env,{training,staff,departments});}},
]};
