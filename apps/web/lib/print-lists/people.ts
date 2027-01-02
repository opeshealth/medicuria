/**
 * The printable lists of Human Resources: what the HR service answers (contract medicuria-m24-hr-v1) turned into rows for paper.
 * Pure: no read, no clock, no browser. Pay, bank, identity-card and health data are never taken from an answer, even when it carries them.
 */
import type {Bi,Cell,Col,Lang,Section,Sheet,Tone} from "../../components/print-lists/types";
import {facilityClockIn,facilityDay} from "../facility-format.ts";
import {departmentName,jobTitle} from "../service-names.ts";
import {leaveWords} from "../hr/leave-words.ts";

/** What every list needs to know: language, hospital time zone and day, and how the hospital writes a date. */
export type Env={lang:Lang;zone:string;today:string;day?:(isoDay:string)=>string};
export type Staff={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;departmentCode:string;positionTitle:string;hireDate:string;hireDateKnown?:boolean;/** Sent only to a job that may read the private part of a staff file. */sex?:string|null};
export type Department={id:string;code:string;name:string};
export type Contract={id:string;staffId:string;effectiveFrom:string;effectiveTo:string|null;status:string};
export type DirectoryEntry={id:string;displayName:string;role:string;department:string;workPhone:string|null};
export type Directory={items:DirectoryEntry[];workPhoneShown:boolean};
export type Shift={id:string;templateId:string;templateCode:string;staffId:string|null;staffNumber:string|null;familyName:string|null;startsAt:string;endsAt:string;overtime:boolean};
export type Roster={id:string;departmentId:string;departmentCode:string;departmentName:string;periodStart:string;periodEnd:string;revision:number;status:string};
export type Template={id:string;code:string;startTime:string;durationMinutes:number;retired?:boolean};
export type Leave={id:string;staffId:string;staffNumber:string;givenName:string;familyName:string;departmentId:string;leaveType:string;fromDate:string;toDate:string;days:number|string;status:string};
export type Clock={id:string;staffId:string;staffNumber:string;familyName:string;workDate:string;clockIn:string;clockOut:string|null;source:string;status:string;correctsId:string|null};
export type UnitDay={date:string;timeZone:string;unit:{code:string;name:string};items:{staffId:string;staffNumber:string;displayName:string;role:string;shiftId:string;shiftCode:string;startsAt:string;endsAt:string;state:string}[]};
export type Credential={id:string;staffId:string;staffNumber:string;givenName:string;familyName:string;kind:string;title:string;number:string|null;issuer:string|null;issuedOn:string|null;expiresOn:string|null;status:string};
export type Head={id:string;code:string;name:string;headStaffId:string|null;headName:string|null;headCurrent:boolean;assistantStaffId:string|null;assistantName:string|null;assistantCurrent:boolean};
export type Establishment={positions:{positionId:string;title:string;department:string;planned:number|null;active:number;vacant:number|null}[];vacantTotal:number|null};
export type Training={id:string;kind:string;staffId:string|null;status:string;fields:Record<string,string>;staffNumber:string|null;givenName:string|null;familyName:string|null;departmentCode:string|null};

const ix=(l:Lang)=>l==="fr"?1:0;
const say=(e:Env,en:string,fr:string)=>e.lang==="fr"?fr:en;
const c=(en:string,fr:string,width?:string,more:Partial<Col>={}):Col=>({label:[en,fr],width,...more});
const numberOf=(v:number)=>String(v);
export const dayText=(e:Env,d:string|null|undefined):string|null=>!d?null:e.day?e.day(d.slice(0,10)):d.slice(0,10).split("-").reverse().join("/");
const utc=(d:string)=>new Date(d+"T00:00:00Z");
export const addDays=(d:string,n:number)=>new Date(utc(d).getTime()+n*86_400_000).toISOString().slice(0,10);
export function monthDays(month:string):string[]{
 const first=month.slice(0,7)+"-01",out:string[]=[];
 for(let d=first;d.slice(0,7)===first.slice(0,7);d=addDays(d,1))out.push(d);
 return out;
}
/** Monday to Sunday of the week that holds a day. */
export const weekOf=(day:string)=>{const monday=addDays(day,-((utc(day).getUTCDay()+6)%7));return Array.from({length:7},(_,i)=>addDays(monday,i));};
export const monthText=(e:Env,month:string)=>new Intl.DateTimeFormat(e.lang==="fr"?"fr":"en-GB",{timeZone:"UTC",month:"long",year:"numeric"}).format(utc(month.slice(0,7)+"-01"));
const longDay=(e:Env,d:string)=>new Intl.DateTimeFormat(e.lang==="fr"?"fr":"en-GB",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(utc(d));
const clock=(e:Env,at:string)=>facilityClockIn(at,e.zone);
const dayOf=(e:Env,at:string)=>facilityDay(at,e.zone);
const order=(e:Env)=>new Intl.Collator(e.lang,{sensitivity:"base",numeric:true}).compare;
const name=(p:{familyName?:string|null;givenName?:string|null})=>[p.familyName,p.givenName].map(x=>x?.trim()).filter(Boolean).join(" ")||null;
/** The staff ID people sign in with; the older staff number only when a file has none. */
const idOf=(p:{staffId?:string|null;staffNumber:string})=>p.staffId??p.staffNumber;
const word=(e:Env,all:Record<string,Bi>,key:string|null|undefined)=>!key?null:Object.hasOwn(all,key)?all[key][ix(e.lang)]:say(e,"Other","Autre");
const marked=(text:string|null,tone:Tone|undefined):Cell=>text&&tone?{text,tone}:text;
const hours=(minutes:number)=>Math.floor(minutes/60)+" h "+String(Math.round(minutes)%60).padStart(2,"0");
const place=(e:Env,n:string)=>departmentName(n,e.lang)??n;
const noDepartment=(e:Env)=>say(e,"Department not known","Service non connu");
/** One section per department, in alphabetical order; lines without a known department come last. */
function byDepartment<T>(e:Env,items:T[],of:(x:T)=>string|null,row:(x:T)=>Cell[]):Section[]{
 const groups=new Map<string,T[]>();
 for(const x of items){const k=of(x)??"";const g=groups.get(k);if(g)g.push(x);else groups.set(k,[x]);}
 return [...groups].sort(([a],[b])=>a===""?1:b===""?-1:order(e)(a,b)).map(([k,g])=>({title:k||noDepartment(e),rows:g.map(row)}));
}
const namer=(e:Env,departments:readonly Department[],key:"id"|"code")=>{const m=new Map(departments.map(d=>[d[key],place(e,d.name)]));return (v:string|null)=>v?m.get(v)??null:null;};

const STATE:Record<string,Bi>={ONBOARDING:["Joining","En intégration"],ACTIVE:["Active","Actif"],SUSPENDED:["Suspended","Suspendu"],TERMINATED:["Left","Parti"]};
const STATE_TONE:Record<string,Tone>={ONBOARDING:"low",SUSPENDED:"high",TERMINATED:"muted"};
const stateCell=(e:Env,s:string)=>marked(word(e,STATE,s),STATE_TONE[s]);
/** A loading day is never printed as a hire date: hireDateKnown false means Human Resources has not confirmed it. */
export const hired=(e:Env,x:{hireDate:string;hireDateKnown?:boolean})=>x.hireDateKnown===false?say(e,"To be confirmed","À confirmer"):dayText(e,x.hireDate);
/** A contract that has ended is red and one that ends within the hospital's own warning period is amber, both in words too. */
const contractCell=(e:Env,x:Contract|undefined,warnDays:number|null):Cell=>{
 if(!x)return null;if(!x.effectiveTo)return say(e,"No end date","Sans date de fin");
 const day=dayText(e,x.effectiveTo);
 if(x.effectiveTo<e.today)return {text:say(e,"Ended ","Terminé le ")+day,tone:"danger"};
 return warnDays!==null&&x.effectiveTo<=addDays(e.today,warnDays)?{text:say(e,"Ends soon: ","Finit bientôt : ")+day,tone:"high"}:say(e,"Until ","Jusqu’au ")+day;
};

// ---- employees
export function employeeSheet(e:Env,d:{staff:Staff[];departments:Department[];contracts:Contract[];directory:Directory|null;activeOnly:boolean;/** One list in alphabetical order with the department in a column, instead of one group per department. */alphabetical?:boolean;
 /** The service gave the sex of each person to this job. */sexShown?:boolean;/** The hospital's warning period before a contract ends; null when it could not be read. */warnDays?:number|null}):Sheet{
 const dept=namer(e,d.departments,"code"),contract=new Map(d.contracts.filter(x=>x.status==="ACTIVE").map(x=>[x.staffId,x])),phone=new Map((d.directory?.items??[]).map(x=>[x.id,x.workPhone]));
 const staff=d.staff.filter(x=>!d.activeOnly||x.status!=="TERMINATED").sort((a,b)=>order(e)(name(a)??"",name(b)??""));
 const sections=byDepartment(e,staff,x=>d.alphabetical?"":dept(x.departmentCode),x=>[idOf(x),name(x),...(d.sexShown?[word(e,SEX,x.sex)??{text:say(e,"Not recorded","Non renseigné"),tone:"high" as Tone}]:[]),jobTitle(x.positionTitle,e.lang),
  ...(d.alphabetical?[dept(x.departmentCode)??{text:noDepartment(e),tone:"danger" as Tone}]:[]),phone.get(x.id)??null,x.status==="TERMINATED"?null:contractCell(e,contract.get(x.id),d.warnDays??null),x.hireDateKnown===false?{text:hired(e,x)!,tone:"high"}:hired(e,x),stateCell(e,x.status)]);
 if(d.alphabetical)for(const s of sections)delete s.title;
 const shown=d.alphabetical?new Set(staff.map(x=>x.departmentCode)).size:sections.length,working=staff.filter(x=>x.status!=="TERMINATED"),none=working.filter(x=>!contract.has(x.id)).length,lost=staff.filter(x=>!dept(x.departmentCode)).length;
 const ended=working.filter(x=>{const to=contract.get(x.id)?.effectiveTo;return !!to&&to<e.today;}).length;
 const unsure=staff.filter(x=>x.hireDateKnown===false).length,count=(s:string)=>staff.filter(x=>x.status===s).length;
 const facts:[string,string][]=[[say(e,"Covers","Contenu"),d.activeOnly?say(e,"Employees who have not left, suspended and joining ones included","Employés en poste, suspendus et en intégration compris"):say(e,"All employees, those who have left included","Tous les employés, y compris ceux qui sont partis")],
  [say(e,"On","À la date du"),dayText(e,e.today)!],[say(e,"Employees","Employés"),numberOf(staff.length)],[say(e,"Departments","Services"),numberOf(shown)]];
 facts.push([say(e,"By state","Par état"),Object.keys(STATE).filter(count).map(s=>STATE[s][ix(e.lang)]+say(e,": "," : ")+count(s)).join(" · ")]);
 if(unsure)facts.push([say(e,"Hire dates to be confirmed","Dates d’embauche à confirmer"),numberOf(unsure)]);
 if(none)facts.push([say(e,"Without a contract in force","Sans contrat en vigueur"),numberOf(none)]);
 if(ended)facts.push([say(e,"With a contract past its end","Avec un contrat échu"),numberOf(ended)]);
 const alerts:string[]=lost?[say(e,"People without a known department: ","Personnes sans service connu : ")+lost+"."]:[];
 const notes=[say(e,"A confidential staff file is on this list only when the person who prints may read it.","Un dossier confidentiel ne figure sur cette liste que si la personne qui imprime peut le lire.")];
 if(!d.directory)alerts.push(say(e,"The work telephones could not be read.","Les téléphones professionnels n’ont pas pu être lus."));
 else if(!d.directory.workPhoneShown)notes.push(say(e,"The hospital’s settings hide work telephones in the directory.","Les réglages de l’hôpital masquent les téléphones professionnels dans l’annuaire."));
 if(!d.sexShown)notes.push(say(e,"The sex is left out: only a job that may read the private part of a staff file sees it.","Le sexe ne figure pas : seul un poste qui peut lire la partie privée du dossier le voit."));
 const a=d.alphabetical;
 return {cols:[c("Staff ID","Matricule",a?"9%":"10%",{nowrap:true}),c("Name","Nom",a?"18%":"22%"),...(d.sexShown?[c("Sex","Sexe","7%")]:[]),c("Job","Poste",a?"15%":"19%"),...(a?[c("Department","Service","14%")]:[]),c("Work telephone","Téléphone professionnel","10%",{nowrap:true}),c("Contract","Contrat","12%"),c("Hired","Embauché le","9%",{nowrap:true}),c("State","État","7%",{nowrap:true})],sections,facts,notes,...(alerts.length?{alerts}:{})};
}

// ---- one employee
export type EmployeeRecord={staff:Staff&{terminationDate?:string|null;privateShown?:boolean;identity?:{sex?:string|null;birthDate?:string|null;nationality?:string|null}|null;
  changes?:{kind:string;effectiveDate:string;status:string}[]};
 departments:Department[];heads:Head[]|null;contracts:Contract[];credentials:Credential[];profile:{profile?:{workPhone?:string|null;workEmail?:string|null}|null}|null;
 balances:{leaveType:string;balance:string|null;takenOrApproved:string}[]|null;leave:Leave[]|null;training:Training[]};
const SEX:Record<string,Bi>={MALE:["Male","Masculin"],FEMALE:["Female","Féminin"]};
const CHANGE:Record<string,Bi>={ACTIVATE:["Started work","Prise de service"],SUSPEND:["Suspended","Suspension"],REINSTATE:["Returned to work","Réintégration"],TRANSFER:["Transferred","Mutation"],TERMINATE:["Left the hospital","Départ de l’hôpital"],REHIRE:["Hired again","Réembauche"]};
const CONTRACT:Record<string,Bi>={DRAFT:["Draft","Brouillon"],ACTIVE:["In force","En vigueur"],SUPERSEDED:["Replaced","Remplacé"],ENDED:["Ended","Terminé"],REJECTED:["Refused","Refusé"]};
/** Leave that tells something about a person's health: on an employee record it is only called leave. */
const HEALTH=/SICK|MALAD|MAT(?:$|_|ERN)|ACC|MEDIC|HOSP/i;
const pickCols:Col[]=[c("Item","Rubrique","36%"),c("Recorded","Renseignement","60%")];
export function noEmployeeSheet(e:Env):Sheet{return {cols:pickCols,sections:[],facts:[[say(e,"Employee","Employé"),say(e,"Choose a person above","Choisissez une personne ci-dessus")]]};}
/** The printed record of one employee. Pay, bank details, identity number and health information are never on it; unread parts are named. */
export function employeeRecordSheet(e:Env,d:EmployeeRecord):Sheet{
 const s=d.staff,dept=d.departments.find(x=>x.code===s.departmentCode),head=d.heads?.find(x=>x.code===s.departmentCode),idn=s.privateShown===false?null:s.identity,work=d.profile?.profile;
 const span=(from:string,to:string|null)=>to?dayText(e,from)+" – "+dayText(e,to):say(e,"From ","Depuis le ")+dayText(e,from);
 const sections:Section[]=[
  {title:say(e,"Identity","Identité"),rows:[[say(e,"Family name","Nom"),s.familyName],[say(e,"Given name","Prénom"),s.givenName],[say(e,"Staff ID","Matricule"),idOf(s)],
   ...(s.privateShown===false?[]:[[say(e,"Sex","Sexe"),word(e,SEX,idn?.sex)],[say(e,"Date of birth","Date de naissance"),dayText(e,idn?.birthDate)],[say(e,"Nationality","Nationalité"),idn?.nationality]] as Cell[][])]},
  {title:say(e,"Job and department","Poste et service"),rows:[[say(e,"Job","Poste"),jobTitle(s.positionTitle,e.lang)],[say(e,"Department","Service"),dept?place(e,dept.name):null],
   ...(d.heads?[[say(e,"Head of department","Chef de service"),head?.headCurrent?head.headName:null]] as Cell[][]:[]),
   [say(e,"State","État"),stateCell(e,s.status)],[say(e,"Hired","Date d’embauche"),hired(e,s)],...(s.terminationDate?[[say(e,"Left on","Parti le"),dayText(e,s.terminationDate)]]:[]),
   ...(d.profile?[[say(e,"Work telephone","Téléphone professionnel"),work?.workPhone],[say(e,"Work e-mail","Adresse électronique professionnelle"),work?.workEmail]] as Cell[][]:[])]},
  {title:say(e,"Contracts","Contrats"),rows:[...d.contracts].filter(x=>x.status!=="REJECTED").sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom)).map(x=>[word(e,CONTRACT,x.status),span(x.effectiveFrom,x.effectiveTo)+(x.effectiveTo?"":say(e,", no end date",", sans date de fin"))])},
  {title:say(e,"Licences and qualifications","Autorisations et diplômes"),rows:d.credentials.filter(x=>x.status==="VERIFIED"||x.status==="PENDING").map(x=>[word(e,KIND,x.kind)+" – "+x.title,
   {text:[x.number&&say(e,"No. ","N° ")+x.number,x.issuer,x.expiresOn&&(x.expiresOn<e.today?say(e,"ended ","expiré le "):say(e,"ends ","expire le "))+dayText(e,x.expiresOn),x.status==="PENDING"&&say(e,"to be verified","à vérifier")].filter(Boolean).join(" · "),
    ...(x.expiresOn&&x.expiresOn<e.today?{tone:"danger" as Tone}:{})}])},
  {title:say(e,"Training","Formations"),rows:d.training.map(x=>[course(e,x),[word(e,TRAINING,x.status),dayText(e,x.fields.date??x.fields.due),x.fields.valid&&say(e,"valid until ","valable jusqu’au ")+dayText(e,x.fields.valid)].filter(Boolean).join(" · ")])},
  {title:say(e,"Leave","Congés"),rows:[...(d.balances??[]).filter(x=>!HEALTH.test(x.leaveType)&&x.balance!==null).map(x=>[leaveWord(e,x.leaveType),say(e,"Days left: ","Jours restants : ")+plain(x.balance!)]),
   ...(d.leave??[]).filter(x=>x.status==="APPROVED").map(x=>[HEALTH.test(x.leaveType)?say(e,"Leave","Congé"):leaveWord(e,x.leaveType),dayText(e,x.fromDate)+" – "+dayText(e,x.toDate)+" · "+plain(x.days)+" "+(Number(x.days)>1?say(e,"days","jours"):say(e,"day","jour"))])]},
  {title:say(e,"Career at the hospital","Parcours à l’hôpital"),rows:(s.changes??[]).filter(x=>x.status==="APPLIED").sort((a,b)=>b.effectiveDate.localeCompare(a.effectiveDate)).map(x=>[word(e,CHANGE,x.kind),dayText(e,x.effectiveDate)])},
 ];
 const notes=[say(e,"Pay, bank details, the identity card number and health information are never on this record.","Le salaire, les coordonnées bancaires, le numéro de pièce d’identité et les informations de santé ne figurent jamais sur cette fiche.")];
 const empty=sections.filter(x=>!x.rows.length).map(x=>x.title!);
 const unread=[d.balances?null:say(e,"leave balance","solde de congés"),d.leave?null:say(e,"leave taken","congés pris"),d.profile?null:say(e,"work contacts","contacts professionnels"),s.privateShown===false?say(e,"sex, date of birth and nationality","sexe, date de naissance et nationalité"):null].filter(Boolean);
 const nothing=empty.filter(x=>x!==say(e,"Leave","Congés")||(d.balances!==null&&d.leave!==null));
 if(nothing.length)notes.push(say(e,"Nothing is recorded for: ","Rien n’est enregistré pour : ")+nothing.join(", ")+".");
 if(unread.length)notes.push(say(e,"Not readable for the person who prints: ","Non lisible pour la personne qui imprime : ")+unread.join(", ")+".");
 if((s.changes?.length??0)>=50)notes.push(say(e,"Career: the 50 latest changes are read.","Parcours : les 50 derniers changements sont lus."));
 return {cols:pickCols,sections,facts:[[say(e,"Employee","Employé"),name(s)!],[say(e,"Staff ID","Matricule"),idOf(s)],[say(e,"Job","Poste"),jobTitle(s.positionTitle,e.lang)],[say(e,"On","À la date du"),dayText(e,e.today)!]],notes};
}

// ---- shifts and duty roster
type Kind={test:RegExp;word:Bi;mark:Bi};
const SHIFTS:Kind[]=[
 {test:/NIGHT|NUIT/,word:["Night","Nuit"],mark:["N","N"]},{test:/MORN|MATIN|EARLY/,word:["Morning","Matin"],mark:["M","M"]},
 {test:/AFTERNOON|APRES|MIDI/,word:["Afternoon","Après-midi"],mark:["A","A"]},{test:/EVENING|SOIR|LATE/,word:["Evening","Soir"],mark:["E","S"]},
 {test:/ON_?-?CALL|ASTREINTE/,word:["On call","Astreinte"],mark:["C","R"]},{test:/GARDE/,word:["Duty","Garde"],mark:["G","G"]},{test:/DAY|JOUR/,word:["Day","Jour"],mark:["D","J"]},
];
export type ShiftWord={word:string;mark:string};
/** The word and the one letter of every shift code. Two codes that mean the same keep the hospital's own code beside the word; no letter is used twice. */
export function shiftWords(e:Env,codes:readonly string[]):Map<string,ShiftWord>{
 const i=ix(e.lang),all=[...new Set(codes)].sort(),kind=new Map(all.map(x=>[x,SHIFTS.find(k=>k.test.test(x.toUpperCase()))]));
 const used=new Set([leaveMark(e)]),out=new Map<string,ShiftWord>();
 for(const code of all){
  const k=kind.get(code),twin=k&&all.filter(x=>kind.get(x)===k).length>1,own=code.toUpperCase().replace(/[^A-Z0-9]/g,"");
  const mark=[...(k?[k.mark[i]]:[]),...own,..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].find(x=>!used.has(x))??own;
  used.add(mark);out.set(code,{word:k?k.word[i]+(twin?" ("+code+")":""):code,mark});
 }
 return out;
}
const leaveMark=(e:Env)=>say(e,"L","C");
/** "19:00–07:00" of a shift template; its times are the hospital's own clock already. */
export function templateHours(t:Template):{start:string;end:string}{
 const [h,m]=t.startTime.split(":").map(Number),end=(h*60+m+t.durationMinutes)%1440;
 return {start:t.startTime.slice(0,5),end:String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0")};
}
/** The rosters that count for these days: published ones, and for the days without any, the newest one still being prepared. */
export function rostersFor(rosters:readonly Roster[],days:readonly string[]):Roster[]{
 const first=days[0],last=days[days.length-1],rank=["PUBLISHED","SUBMITTED","DRAFT"];
 return rosters.filter(r=>rank.includes(r.status)&&r.periodStart<=last&&r.periodEnd>=first).sort((a,b)=>rank.indexOf(a.status)-rank.indexOf(b.status)||b.revision-a.revision||a.periodStart.localeCompare(b.periodStart));
}
/** The printed duty roster by department for a week or month. A published day wins over a draft, and open shifts are shown as such. */
export function rosterSheet(e:Env,d:{days:string[];view:"month"|"week";rosters:(Roster&{shifts:Shift[]})[];templates:Template[];staff:Staff[]|null;leave:Leave[]|null;departmentChosen:string}):Sheet{
 const month=d.view==="month",used=new Map<string,(Roster&{shifts:Shift[]})[]>(),wanted=new Set(d.days);
 for(const r of rostersFor(d.rosters,d.days) as (Roster&{shifts:Shift[]})[])used.set(r.departmentCode,[...(used.get(r.departmentCode)??[]),r]);
 const person=new Map((d.staff??[]).map(x=>[x.id,x])),onLeave=(id:string,day:string)=>(d.leave??[]).some(l=>l.staffId===id&&l.status==="APPROVED"&&l.fromDate<=day&&l.toDate>=day);
 let planned=0,vacant=0,draft=false;const met=new Map<string,Shift>(),revisions=new Set<string>();let leaveSeen=false,offSeen=false;
 // Somebody who works that day in another department is not off.
 const elsewhere=new Set([...used.values()].flat().flatMap(r=>r.shifts).filter(s=>s.staffId).map(s=>s.staffId+dayOf(e,s.startsAt)));
 const build:{title:string;lines:{name:Cell;id:Cell;cells:(Shift[]|"leave"|"off")[]}[]}[]=[];
 for(const rosters of used.values()){
  // Each day belongs to one state: a draft never adds shifts to a day that a published roster covers.
  const cover=new Map<string,string>(),shifts=new Map<string,Shift>();
  for(const r of rosters){
   const own=d.days.filter(x=>x>=r.periodStart&&x<=r.periodEnd&&(!cover.has(x)||(r.status==="PUBLISHED"&&cover.get(x)==="PUBLISHED")));
   if(!own.length)continue;
   own.forEach(x=>cover.set(x,r.status));revisions.add(r.status);if(r.status!=="PUBLISHED")draft=true;
   for(const s of r.shifts)if(wanted.has(dayOf(e,s.startsAt))&&own.includes(dayOf(e,s.startsAt)))shifts.set(s.staffId?s.staffId+s.startsAt+s.templateCode:s.id,s);
  }
  if(!cover.size)continue;
  const all=[...shifts.values()].sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
  planned+=all.filter(s=>s.staffId).length;vacant+=all.filter(s=>!s.staffId).length;all.forEach(s=>met.set(s.templateCode,s));
  const ids=new Map<string,{name:string;id:string|null}>();
  for(const s of all)if(s.staffId&&!ids.has(s.staffId)){const p=person.get(s.staffId);ids.set(s.staffId,p?{name:name(p)!,id:idOf(p)}:{name:s.familyName??say(e,"Name not readable","Nom non lisible"),id:s.staffNumber});}
  // Colleagues of the department without any shift are shown too: an empty line is what the reader looks for.
  for(const p of d.staff??[])if(p.status==="ACTIVE"&&p.departmentCode===rosters[0].departmentCode&&!ids.has(p.id))ids.set(p.id,{name:name(p)!,id:idOf(p)});
  const lines:(typeof build)[number]["lines"]=[...ids].sort((a,b)=>order(e)(a[1].name,b[1].name)).map(([id,p])=>({name:p.name,id:p.id,cells:d.days.map(day=>{
   const own=all.filter(s=>s.staffId===id&&dayOf(e,s.startsAt)===day);
   if(!own.length&&onLeave(id,day)){leaveSeen=true;return "leave" as const;}
   // A free day is only said when leave could be read, of somebody who is on this roster, on a day it covers.
   if(!month&&d.leave&&!own.length&&cover.has(day)&&!elsewhere.has(id+day)&&all.some(s=>s.staffId===id)){offSeen=true;return "off" as const;}
   return own;})}));
  if(all.some(s=>!s.staffId))lines.push({name:{text:say(e,"Nobody yet","À pourvoir"),tone:"high"},id:null,cells:d.days.map(day=>all.filter(s=>!s.staffId&&dayOf(e,s.startsAt)===day))});
  build.push({title:place(e,rosters[0].departmentName),lines});
 }
 const words=shiftWords(e,[...met.keys()]),template=new Map(d.templates.map(t=>[t.code,t]));
 const span=(s:Shift)=>clock(e,s.startsAt)+"–"+clock(e,s.endsAt);
 const usual=(s:Shift)=>{const t=template.get(s.templateCode),h=t?templateHours(t):null;return !!h&&span(s)===h.start+"–"+h.end;},isNight=(k:string)=>/NIGHT|NUIT/i.test(k);
 const cell=(x:Shift[]|"leave"|"off"):Cell=>{
  if(x==="off")return {text:say(e,"Off","Repos"),tone:"muted"};
  if(x==="leave")return month?leaveMark(e):{text:say(e,"Leave","Congé"),tone:"muted"};
  if(!x.length)return null;
  // The same shift open for two people is written 2N.
  const count=new Map<string,Shift[]>();for(const s of x)count.set(s.templateCode,[...(count.get(s.templateCode)??[]),s]);
  return month?{text:[...count].map(([k,g])=>(g.length>1?g.length:"")+words.get(k)!.mark).join(" "),bold:true}
   // The short name of the shift; its usual times are in the legend, and only other times stand in the box. A night is in capitals, so it is seen without colour.
   :{text:[...count].map(([k,g])=>{const w=words.get(k)!.word;return (g.length>1?g.length+" × ":"")+(isNight(k)?w.toLocaleUpperCase(e.lang):w)+(usual(g[0])?"":" "+span(g[0]))+(g.some(s=>s.overtime)?say(e," (overtime)"," (heures sup.)"):"");}).join(" + "),bold:true};
 };
 const letters=e.lang==="fr"?["D","L","M","M","J","V","S"]:["S","M","T","W","T","F","S"];
 const head=(day:string):Col=>{const w=utc(day),n=String(w.getUTCDate());
  if(month)return c(n+" "+letters[w.getUTCDay()],n+" "+letters[w.getUTCDay()],"2.4%",{align:"center"});
  const f=(l:string)=>new Intl.DateTimeFormat(l,{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(w);return c(f("en-GB"),f("fr"),"10.5%");};
 const cols=[c("Name","Nom",month?"17%":"15%"),...(month?[]:[c("Staff ID","Matricule","9%",{nowrap:true})]),...d.days.map(head),...(month?[c("Total","Total","4%",{align:"right"})]:[])];
 const sections=build.sort((a,b)=>order(e)(a.title,b.title)).map(s=>({title:s.title,rows:s.lines.map(l=>[l.name,...(month?[]:[l.id]),...l.cells.map(cell),...(month?[l.cells.reduce((n,x)=>n+(typeof x==="string"?0:x.length),0)]:[])])}));
 const states=[...(revisions.has("PUBLISHED")?[say(e,"Published","Publié")]:[]),...(revisions.has("SUBMITTED")?[say(e,"Waiting for approval","En attente d’approbation")]:[]),...(revisions.has("DRAFT")?[say(e,"Draft","Brouillon")]:[])];
 const legend:Sheet["legend"]=[...met].sort((a,b)=>clock(e,a[1].startsAt).localeCompare(clock(e,b[1].startsAt))).map(([code,s])=>{
  const t=template.get(code),h=t?templateHours(t):null,w=words.get(code)!;
  return {tone:"low" as Tone,text:(month?w.mark+" = ":"")+(!month&&isNight(code)?w.word.toLocaleUpperCase(e.lang):w.word)+" "+(h?h.start+"–"+h.end:span(s))};});
 if(month&&leaveSeen)legend.push({tone:"muted",text:leaveMark(e)+" = "+say(e,"Approved leave","Congé approuvé")});
 if(offSeen)legend.push({tone:"muted",text:say(e,"Off = no shift planned that day","Repos = aucun service prévu ce jour")});
 if(sections.length)legend.push({tone:"muted",text:"– = "+(month?say(e,"No shift planned","Aucun service prévu"):say(e,"Not on the roster","Pas au planning"))});
 const notes:string[]=[],alerts:string[]=[];
 if(draft)alerts.push(say(e,"This roster is not published for every day: the days without a published roster show the one still being prepared.","Ce planning n’est pas publié pour tous les jours : les jours sans planning publié montrent celui en préparation."));
 if(!d.staff)alerts.push(say(e,"The staff list could not be read: only people with a shift are shown, by family name.","La liste du personnel n’a pas pu être lue : seules les personnes ayant un service figurent ici, par nom de famille."));
 if(!d.leave)alerts.push(say(e,"Leave could not be read and is not marked.","Les congés n’ont pas pu être lus et ne sont pas indiqués."));
 return {cols,sections,legend,notes,...(alerts.length?{alerts}:{}),facts:[[say(e,"Department","Service"),d.departmentChosen],[say(e,"Period","Période"),month?monthText(e,d.days[0]):dayText(e,d.days[0])+" – "+dayText(e,d.days[d.days.length-1])],
  [say(e,"State of the roster","État du planning"),states.join(", ")||say(e,"No roster for this period","Aucun planning pour cette période")],[say(e,"Shifts planned","Services prévus"),numberOf(planned)],
  ...(vacant?[[say(e,"Shifts nobody has yet","Services à pourvoir"),numberOf(vacant)] as [string,string]]:[])]};
}

export function shiftTimesSheet(e:Env,templates:Template[]):Sheet{
 const words=shiftWords(e,templates.map(t=>t.code));
 return {cols:[c("Shift","Service","28%"),c("Letter on the month roster","Lettre au planning du mois","14%",{align:"center"}),c("Starts","Début","12%",{nowrap:true}),c("Ends","Fin","18%",{nowrap:true}),c("Length","Durée","10%",{align:"right",nowrap:true}),c("State","État","14%")],
  sections:[{rows:[...templates].sort((a,b)=>Number(!!a.retired)-Number(!!b.retired)||a.startTime.localeCompare(b.startTime)||a.code.localeCompare(b.code)).map(t=>{const h=templateHours(t);
   return [{text:words.get(t.code)!.word,bold:true},words.get(t.code)!.mark,h.start,h.end+(h.end<=h.start?say(e," the next day"," le lendemain"):""),hours(t.durationMinutes),t.retired?{text:say(e,"No longer used","Plus utilisé"),tone:"muted"}:say(e,"In use","Utilisé")];})}],
  facts:[[say(e,"Shifts in use","Services utilisés"),numberOf(templates.filter(t=>!t.retired).length)],[say(e,"On","À la date du"),dayText(e,e.today)!]]};
}

// ---- who is on duty
const DUTY:Record<string,Bi>={ON_LEAVE:["On leave","En congé"],CLOCKED_IN:["Present","Présent"],FINISHED:["Finished","Terminé"],UPCOMING:["To come","À venir"],DUE:["Not clocked in","Pas encore pointé"]};
const DUTY_TONE:Record<string,Tone>={ON_LEAVE:"muted",CLOCKED_IN:"normal",FINISHED:"muted",UPCOMING:"low",DUE:"high"};
export function onDutySheet(e:Env,d:{day:string;units:UnitDay[];directory:Directory|null;staff:Staff[]|null;chosen:string}):Sheet{
 const phone=new Map((d.directory?.items??[]).map(x=>[x.id,x.workPhone])),ids=new Map((d.staff??[]).map(x=>[x.id,idOf(x)])),words=shiftWords(e,d.units.flatMap(u=>u.items.map(x=>x.shiftCode))),people=new Set<string>();
 const at=(iso:string,zone:string)=>{const z={...e,zone};return clock(z,iso)+(dayOf(z,iso)===d.day?"":" ("+dayText(e,dayOf(z,iso))+")");};
 const sections=d.units.filter(u=>u.items.length).map(u=>({title:place(e,u.unit.name),rows:u.items.map((x):Cell[]=>{people.add(x.staffId);
  return [x.displayName,ids.get(x.staffId)??x.staffNumber,jobTitle(x.role,e.lang),words.get(x.shiftCode)!.word,at(x.startsAt,u.timeZone)+" – "+at(x.endsAt,u.timeZone),phone.get(x.staffId)??null,marked(word(e,DUTY,x.state),DUTY_TONE[x.state])];})})).sort((a,b)=>order(e)(a.title,b.title));
 const without=d.units.filter(u=>!u.items.length).map(u=>place(e,u.unit.name)).sort(order(e));
 return {cols:[c("Name","Nom","20%"),c("Staff ID","Matricule","10%",{nowrap:true}),c("Job","Poste","19%"),c("Shift","Service","12%"),c("Hours","Horaires","16%"),c("Work telephone","Téléphone professionnel","12%",{nowrap:true}),c("State","État","9%",{nowrap:true})],sections,
  facts:[[say(e,"Day","Jour"),longDay(e,d.day)],[say(e,"Department","Service"),d.chosen],[say(e,"People on duty","Personnes de service"),numberOf(people.size)],[say(e,"Departments with staff on duty","Services avec du personnel de service"),numberOf(sections.length)]],
  notes:[say(e,"From the published rosters. The state is the one at the time of printing.","D’après les plannings publiés. L’état est celui au moment de l’impression."),...(without.length?[say(e,"Nobody on a published roster this day: ","Personne sur un planning publié ce jour : ")+without.join(", ")+"."]:[])]};
}

// ---- leave
const leaveWord=(e:Env,code:string)=>leaveWords(code,e.lang);
const LEAVE_STATE:Record<string,Bi>={SUBMITTED:["Waiting","En attente"],APPROVED:["Approved","Approuvé"]};
/** 5.00 is 5, 2.50 is 2.5: the service's figure, not rounded. */
const plain=(v:number|string)=>String(v).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
export function leaveSheet(e:Env,d:{month:string;leave:Leave[];departments:Department[];staff:Staff[]|null;withWaiting:boolean}):Sheet{
 const days=monthDays(d.month),dept=namer(e,d.departments,"id"),ids=new Map((d.staff??[]).map(x=>[x.id,idOf(x)]));
 const rows=d.leave.filter(x=>(x.status==="APPROVED"||(d.withWaiting&&x.status==="SUBMITTED"))&&x.fromDate<=days[days.length-1]&&x.toDate>=days[0]).sort((a,b)=>order(e)(name(a)??"",name(b)??"")||a.fromDate.localeCompare(b.fromDate));
 return {cols:[c("Name","Nom","24%"),c("Staff ID","Matricule","13%",{nowrap:true}),c("Leave","Congé","21%"),c("First day","Premier jour","12%",{nowrap:true}),c("Last day","Dernier jour","12%",{nowrap:true}),c("Days","Jours","6%",{align:"right"}),c("State","État","10%",{nowrap:true})],
  sections:byDepartment(e,rows,x=>dept(x.departmentId),x=>[name(x),ids.get(x.staffId)??x.staffNumber,leaveWord(e,x.leaveType),dayText(e,x.fromDate),dayText(e,x.toDate),plain(x.days),marked(word(e,LEAVE_STATE,x.status),x.status==="APPROVED"?"normal":"high")]),
  facts:[[say(e,"Month","Mois"),monthText(e,d.month)],[say(e,"Employees on leave","Employés en congé"),numberOf(new Set(rows.filter(x=>x.status==="APPROVED").map(x=>x.staffId)).size)],
   [say(e,"Approved leave","Congés approuvés"),numberOf(rows.filter(x=>x.status==="APPROVED").length)],...(d.withWaiting?[[say(e,"Waiting for a decision","En attente de décision"),numberOf(rows.filter(x=>x.status==="SUBMITTED").length)] as [string,string]]:[])],
  notes:[say(e,"“Days” is the length of the whole leave, also when it starts before or ends after this month. Refused and cancelled leave is left out.","« Jours » est la durée du congé entier, même s’il commence avant ou finit après ce mois. Les congés refusés ou annulés ne figurent pas.")]};
}

// ---- attendance
const SOURCE:Record<string,Bi>={DEVICE:["Gate or device","Entrée ou pointeuse"],IMPORT:["Import","Import"],MANUAL:["By hand","À la main"]};
const CLOCK_STATE:Record<string,Bi>={CAPTURED:["To approve","À approuver"],DISPUTED:["Disputed","Contesté"],APPROVED:["Approved","Approuvé"]};
/** Minutes present, time covered by two records counted once. */
export function presentMinutes(records:readonly Pick<Clock,"clockIn"|"clockOut">[]):number{
 let total=0,until=0;
 for(const [a,b] of records.filter(r=>r.clockOut).map(r=>[Date.parse(r.clockIn),Date.parse(r.clockOut!)]).sort((x,y)=>x[0]-y[0])){const from=Math.max(a,until);if(b>from){total+=b-from;until=b;}}
 return Math.floor(total/60_000);
}
export function attendanceSheet(e:Env,d:{month:string;records:Clock[];staff:Staff[]|null;departments:Department[];view:"summary"|"records";department:string;chosen:string}):Sheet{
 const dept=namer(e,d.departments,"code"),person=new Map((d.staff??[]).map(x=>[x.id,x])),replaced=new Set(d.records.map(r=>r.correctsId).filter(Boolean));
 const valid=d.records.filter(r=>r.status!=="CORRECTED"&&!replaced.has(r.id)&&(!d.department||person.get(r.staffId)?.departmentCode===d.department));
 const nameOf=(r:Clock)=>name(person.get(r.staffId)??r)??"",numOf=(r:Clock)=>{const p=person.get(r.staffId);return p?idOf(p):r.staffNumber;},deptOf=(r:Clock)=>dept(person.get(r.staffId)?.departmentCode??null);
 const by=new Map<string,Clock[]>();for(const r of valid)by.set(r.staffId,[...(by.get(r.staffId)??[]),r]);
 const open=valid.filter(r=>!r.clockOut).length;
 const facts:[string,string][]=[[say(e,"Month","Mois"),monthText(e,d.month)],[say(e,"Department","Service"),d.chosen],[say(e,"Employees with attendance","Employés pointés"),numberOf(by.size)],[say(e,"Attendance records","Pointages"),numberOf(valid.length)]];
 const notes=[say(e,"A record that was corrected is replaced by its correction.","Un pointage corrigé est remplacé par sa correction."),...(open?[say(e,"Records without a departure are not in the hours: ","Les pointages sans départ ne comptent pas dans les heures : ")+open+"."]:[]),
  ...(d.staff?[]:[say(e,"The staff list could not be read: names are family names only, without the department.","La liste du personnel n’a pas pu être lue : seuls les noms de famille figurent, sans le service.")])];
 if(d.view==="summary"){
  const people=[...by.values()].sort((a,b)=>order(e)(nameOf(a[0]),nameOf(b[0])));
  return {facts,notes,cols:[c("Name","Nom","30%"),c("Staff ID","Matricule","16%",{nowrap:true}),c("Days present","Jours de présence","13%",{align:"right"}),c("Hours","Heures","13%",{align:"right",nowrap:true}),c("Without departure","Sans départ","12%",{align:"right"}),c("Not yet approved","Pas encore approuvés","12%",{align:"right"})],
   sections:byDepartment(e,people,g=>deptOf(g[0]),g=>[nameOf(g[0]),numOf(g[0]),new Set(g.map(r=>r.workDate)).size,hours(presentMinutes(g)),g.filter(r=>!r.clockOut).length,g.filter(r=>r.status!=="APPROVED").length])};
 }
 const days=[...new Set(valid.map(r=>r.workDate))].sort(),out=(r:Clock)=>r.clockOut?clock(e,r.clockOut)+(dayOf(e,r.clockOut)===dayOf(e,r.clockIn)?"":" ("+dayText(e,dayOf(e,r.clockOut))+")"):null;
 return {facts,notes,cols:[c("Name","Nom","23%"),c("Staff ID","Matricule","12%",{nowrap:true}),c("Department","Service","18%"),c("Arrival","Arrivée","8%",{nowrap:true}),c("Departure","Départ","13%"),c("Hours","Heures","8%",{align:"right",nowrap:true}),c("Recorded","Saisie","10%"),c("State","État","8%",{nowrap:true})],
  sections:days.map(day=>({title:longDay(e,day),rows:valid.filter(r=>r.workDate===day).sort((a,b)=>order(e)(nameOf(a),nameOf(b))||a.clockIn.localeCompare(b.clockIn)).map(r=>[nameOf(r),numOf(r),deptOf(r),clock(e,r.clockIn),out(r),r.clockOut?hours(presentMinutes([r])):null,word(e,SOURCE,r.source),
   marked(word(e,CLOCK_STATE,r.status),r.status==="APPROVED"?"normal":r.status==="DISPUTED"?"danger":"high")])}))};
}

// ---- licences
const KIND:Record<string,Bi>={LICENCE:["Licence to practise","Autorisation d’exercer"],REGISTRATION:["Registration","Inscription à l’Ordre"],CERTIFICATE:["Certificate","Certificat"],QUALIFICATION:["Qualification","Diplôme"],SPECIALITY:["Speciality","Spécialité"]};
export function licenceSheet(e:Env,d:{credentials:Credential[];staff:Staff[]|null;departments:Department[];/** The hospital's own warning period; null when it could not be read, and nothing is then called "soon". */warnDays:number|null;chosen:string}):Sheet{
 const dept=namer(e,d.departments,"code"),person=new Map((d.staff??[]).map(x=>[x.id,x])),soon=d.warnDays===null?null:addDays(e.today,d.warnDays);
 const left=(x:Credential)=>person.get(x.staffId)?.status==="TERMINATED";
 const shown=d.credentials.filter(x=>(x.status==="VERIFIED"||x.status==="PENDING")&&!left(x));
 const groups:[string,(x:Credential)=>boolean,Tone|undefined,string][]=[
  [say(e,"Ended","Expirées"),x=>x.status==="VERIFIED"&&!!x.expiresOn&&x.expiresOn<e.today,"danger",say(e,"Ended","Expirée")],
  [soon===null?"":say(e,"Ending within "+d.warnDays+" days","Expirent sous "+d.warnDays+" jours"),x=>x.status==="VERIFIED"&&!!x.expiresOn&&x.expiresOn>=e.today&&soon!==null&&x.expiresOn<=soon,"high",say(e,"Ends soon","Expire bientôt")],
  [say(e,"Valid","Valables"),x=>x.status==="VERIFIED"&&!!x.expiresOn&&x.expiresOn>=e.today&&(soon===null||x.expiresOn>soon),"normal",say(e,"Valid","Valable")],
  [say(e,"Without an end date","Sans date de fin"),x=>x.status==="VERIFIED"&&!x.expiresOn,undefined,say(e,"Verified","Vérifiée")],
  [say(e,"To be verified by Human Resources","À vérifier par les Ressources humaines"),x=>x.status==="PENDING","low",say(e,"To verify","À vérifier")]];
 const sections=groups.map(([title,test,tone,state])=>({title,rows:shown.filter(test).sort((a,b)=>(a.expiresOn??"9999").localeCompare(b.expiresOn??"9999")||order(e)(name(a)??"",name(b)??"")).map((x):Cell[]=>{const p=person.get(x.staffId);
  return [name(x),p?idOf(p):x.staffNumber,dept(p?.departmentCode??null),word(e,KIND,x.kind)+" – "+x.title,x.number,x.issuer,dayText(e,x.issuedOn),dayText(e,x.expiresOn),marked(state,tone)];})})).filter(s=>s.rows.length);
 return {cols:[c("Name","Nom","16%"),c("Staff ID","Matricule","9%",{nowrap:true}),c("Department","Service","12%"),c("Document","Document","18%"),c("Number","Numéro","10%"),c("Issued by","Délivré par","11%"),c("Issued","Délivré le","8%",{nowrap:true}),c("Ends","Expire le","8%",{nowrap:true}),c("State","État","8%",{nowrap:true})],sections,
  facts:[[say(e,"Covers","Contenu"),d.chosen],[say(e,"On","À la date du"),dayText(e,e.today)!],[say(e,"Documents","Documents"),numberOf(shown.length)],...groups.slice(0,2).filter(g=>g[0]).map(([t,test])=>[t,numberOf(shown.filter(test).length)] as [string,string])],
  notes:[say(e,"Refused and withdrawn documents, and those of people who have left, are not on this list.","Les documents refusés ou retirés et ceux des personnes parties ne figurent pas sur cette liste.")]};
}

// ---- departments, jobs, telephones, training
export function departmentSheet(e:Env,d:{heads:Head[];staff:Staff[]|null;directory:Directory|null}):Sheet{
 const phone=new Map((d.directory?.items??[]).map(x=>[x.id,x.workPhone])),active=(code:string)=>d.staff?.filter(x=>x.departmentCode===code&&x.status==="ACTIVE").length??null;
 // The service keeps the name of a head who has moved or left; that person no longer holds the post.
 const post=(id:string|null,who:string|null,current:boolean,must:boolean):Cell=>id&&current?who:id?{text:say(e,"To be named again","À nommer de nouveau"),tone:must?"danger":"high"}:must?{text:say(e,"No head named","Aucun chef nommé"),tone:"danger"}:null;
 const rows=[...d.heads].sort((a,b)=>order(e)(place(e,a.name),place(e,b.name)));
 return {cols:[c("Department","Service","27%"),c("Head of department","Chef de service","24%"),c("Work telephone","Téléphone professionnel","15%",{nowrap:true}),c("Assistant","Adjoint","21%"),c("Active staff","Effectif actif","10%",{align:"right"})],
  sections:[{rows:rows.map(x=>[{text:place(e,x.name),bold:true},post(x.headStaffId,x.headName,x.headCurrent,true),x.headStaffId&&x.headCurrent?phone.get(x.headStaffId)??null:null,post(x.assistantStaffId,x.assistantName,x.assistantCurrent,false),active(x.code)])}],
  facts:[[say(e,"Departments","Services"),numberOf(rows.length)],[say(e,"On","À la date du"),dayText(e,e.today)!],[say(e,"With a head in post","Avec un chef en poste"),numberOf(rows.filter(x=>x.headStaffId&&x.headCurrent).length)],[say(e,"Without a head in post","Sans chef en poste"),numberOf(rows.filter(x=>!x.headStaffId||!x.headCurrent).length)]],
  notes:[say(e,"Closed departments are not on this list.","Les services fermés ne figurent pas sur cette liste.")],...(d.staff&&d.directory?{}:{alerts:[...(d.staff?[]:[say(e,"The number of staff could not be read.","L’effectif n’a pas pu être lu.")]),...(d.directory?[]:[say(e,"The work telephones could not be read.","Les téléphones professionnels n’ont pas pu être lus.")])]})};
}
export function jobsSheet(e:Env,d:Establishment):Sheet{
 const rows=[...d.positions].sort((a,b)=>order(e)(jobTitle(a.title,e.lang),jobTitle(b.title,e.lang))),unplanned=rows.filter(x=>x.planned===null).length;
 return {cols:[c("Job","Poste","49%"),c("Posts planned","Postes prévus","15%",{align:"right"}),c("Filled","Pourvus","15%",{align:"right"}),c("Vacant","Vacants","15%",{align:"right"})],
  sections:byDepartment(e,rows,x=>place(e,x.department),x=>[jobTitle(x.title,e.lang),x.planned,x.active,x.vacant?{text:String(x.vacant),tone:"high"}:x.vacant]),
  facts:[[say(e,"Jobs","Postes de travail"),numberOf(rows.length)],[say(e,"On","À la date du"),dayText(e,e.today)!],[say(e,"Posts filled","Postes pourvus"),numberOf(rows.reduce((n,x)=>n+Number(x.active),0))],[say(e,"Posts vacant","Postes vacants"),d.vacantTotal===null?say(e,"Not planned yet","Pas encore prévu"):numberOf(d.vacantTotal)]],
  notes:[say(e,"“Filled” counts active employees.","« Pourvus » compte les employés actifs."),...(unplanned?[say(e,"Jobs without an approved number of posts, so vacant posts cannot be counted: ","Postes de travail sans effectif prévu approuvé, dont les vacances ne peuvent pas être comptées : ")+unplanned+"."]:[])]};
}
/** The service gives at most this many people in the directory. */
const DIRECTORY_MOST=2000;
export function phoneSheet(e:Env,d:{directory:Directory;staff:Staff[]|null}):Sheet{
 // The directory answer does not say who has left; the staff list does.
 const gone=new Set((d.staff??[]).filter(x=>x.status==="TERMINATED").map(x=>x.id)),person=new Map((d.staff??[]).map(x=>[x.id,x]));
 const nameOf=(x:DirectoryEntry)=>{const p=person.get(x.id);return p?name(p)!:x.displayName;};
 const people=d.directory.items.filter(x=>!gone.has(x.id)).sort((a,b)=>order(e)(nameOf(a),nameOf(b)));
 return {cols:[c("Name","Nom","36%"),c("Job","Poste","36%"),c("Work telephone","Téléphone professionnel","24%",{nowrap:true})],
  sections:byDepartment(e,people,x=>place(e,x.department),x=>[nameOf(x),jobTitle(x.role,e.lang),x.workPhone]),
  facts:[[say(e,"People","Personnes"),numberOf(people.length)],[say(e,"With a work telephone","Avec un téléphone professionnel"),numberOf(people.filter(x=>x.workPhone?.trim()).length)],[say(e,"On","À la date du"),dayText(e,e.today)!]],
  notes:[say(e,"Work telephones only. Personal numbers are never on this list.","Téléphones professionnels uniquement. Les numéros personnels ne figurent jamais sur cette liste."),
   ...(d.directory.workPhoneShown?[]:[say(e,"The hospital’s settings hide work telephones in the directory.","Les réglages de l’hôpital masquent les téléphones professionnels dans l’annuaire.")]),
   ],alerts:[...(d.staff?[]:[say(e,"People who have left may still be on this list: the staff list could not be read.","Des personnes parties peuvent encore figurer ici : la liste du personnel n’a pas pu être lue.")]),
   ...(d.directory.items.length>=DIRECTORY_MOST?[say(e,"The directory gives at most ","L’annuaire donne au plus ")+DIRECTORY_MOST+say(e," people: some may be missing."," personnes : certaines peuvent manquer.")]:[])]};
}
const TRAINING:Record<string,Bi>={SUBMITTED:["Requested","Demandée"],PLANNED:["Planned","Planifiée"],DONE:["Done","Effectuée"],MISSED:["Not attended","Non suivie"],REJECTED:["Refused","Refusée"],DUE:["Due","À faire"],EXPIRED:["Expired","Expirée"]};
const TRAINING_TONE:Record<string,Tone>={SUBMITTED:"high",PLANNED:"low",DONE:"normal",MISSED:"high",REJECTED:"danger",DUE:"high",EXPIRED:"high"};
const COURSE:Record<string,Bi>={FIRE:["Fire safety","Sécurité incendie"],IPC:["Infection control","Prévention des infections"],CPR:["Resuscitation","Réanimation"]};
const course=(e:Env,x:Training)=>x.kind==="mandatory"?word(e,COURSE,x.fields.course):x.fields.course??null;
export function trainingSheet(e:Env,d:{training:Training[];staff:Staff[]|null;departments:Department[]}):Sheet{
 const dept=namer(e,d.departments,"code"),ids=new Map((d.staff??[]).map(x=>[x.id,idOf(x)])),when=(x:Training)=>x.fields.date??x.fields.due??"";
 const rows=(kind:string)=>d.training.filter(x=>x.kind===kind).sort((a,b)=>when(b).localeCompare(when(a))||order(e)(name(a)??"",name(b)??"")).map((x):Cell[]=>[name(x),(x.staffId&&ids.get(x.staffId))||x.staffNumber,dept(x.departmentCode),course(e,x),
  kind==="mandatory"||x.fields.kind==="MAND"?say(e,"Mandatory","Obligatoire"):x.fields.kind==="CPD"?say(e,"Continuing","Continue"):null,dayText(e,when(x)),x.fields.provider??null,dayText(e,x.fields.valid),marked(word(e,TRAINING,x.status),TRAINING_TONE[x.status])]);
 const count=(s:string[])=>numberOf(d.training.filter(x=>s.includes(x.status)).length);
 return {cols:[c("Name","Nom","17%"),c("Staff ID","Matricule","9%",{nowrap:true}),c("Department","Service","13%"),c("Course","Formation","18%"),c("Kind","Nature","9%"),c("Date or due date","Date ou échéance","9%",{nowrap:true}),c("Provider","Organisme","11%"),c("Valid until","Valable jusqu’au","8%",{nowrap:true}),c("State","État","8%",{nowrap:true})],
  sections:[{title:say(e,"Training sessions","Sessions de formation"),rows:rows("training")},{title:say(e,"Mandatory training to follow","Formations obligatoires à suivre"),rows:rows("mandatory")}].filter(s=>s.rows.length),
  facts:[[say(e,"On","À la date du"),dayText(e,e.today)!],[say(e,"Training records","Formations enregistrées"),numberOf(d.training.length)],[say(e,"Done","Effectuées"),count(["DONE"])],[say(e,"Planned, requested or due","Planifiées, demandées ou à faire"),count(["PLANNED","SUBMITTED","DUE"])],[say(e,"Not attended or expired","Non suivies ou expirées"),count(["MISSED","EXPIRED"])]]};
}
