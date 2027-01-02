/**
 * Printable lists of the wards: the services' answers turned into sheets. No reads here, so every list is tested without a browser.
 * What a service does not hold is never invented: a bed has no room and no type in the bed board, so no column promises one.
 */
import {facilityClockIn,facilityDay} from "../facility-format.ts";
import {ageWords} from "../pharmacy/dose-line.mjs";
import {SEX_WORDS} from "../registry/sex-words.mjs";
import type {Bi,Cell,Lang,Sheet,Tone} from "../../components/print-lists/types.ts";

/** The hospital's date format and time zone, from its profile. */
export type Clock={zone:string|null;dateFormat:string;timeFormat:string;now:string};
export const say=(l:Lang,x:Bi)=>x[l==="fr"?1:0];
export const text=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim():null;
/** YYYY-MM-DD in the hospital's format. */
export function dayText(day:unknown,c:Clock):string|null{
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof day==="string"?day:"");if(!m)return null;
 return c.dateFormat==="MM/DD/YYYY"?m[2]+"/"+m[3]+"/"+m[1]:c.dateFormat==="YYYY-MM-DD"?m[0]:m[3]+"/"+m[2]+"/"+m[1];
}
export const dateOf=(at:unknown,c:Clock):string|null=>text(at)?dayText(facilityDay(String(at),c.zone),c):null;
export function timeOf(at:unknown,c:Clock):string|null{
 const t=text(at)?facilityClockIn(String(at),c.zone):"";if(!t)return null;
 if(c.timeFormat!=="12H")return t;
 const h=Number(t.slice(0,2));return (h%12||12)+t.slice(2)+(h<12?" AM":" PM");
}
export const momentOf=(at:unknown,c:Clock):string|null=>{const d=dateOf(at,c),t=timeOf(at,c);return d&&t?d+" "+t:null;};
export const byWords=(l:Lang)=>new Intl.Collator(l,{numeric:true,sensitivity:"base"}).compare;

export type Ward={wardId:string;ward:string;name?:string|null;bedsInService:number;bedsOutOfService:number;occupied:number;free:number;wardNumber?:string|null;floor?:string|null;wing?:string|null;roundingHours?:number|null};
export type Bed={bedId:string;bed:string;status:string;encounterId?:string|null;patientId?:string|null;assignedAt?:string|null;
 meta?:{evs?:string|null;iso?:string|null;cohort?:string|null;acuity?:string|null;expectedDischarge?:string|null}|null;reservation?:{patientId?:string|null}|null};
export type Board={ward:Ward;beds:Bed[]};
export type Person={patientId:string;legalName?:string|null;dateOfBirth?:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null};
export type People=ReadonlyMap<string,Person>;

export const wardName=(w:Pick<Ward,"ward"|"name">)=>text(w.name)??w.ward;
const inOrder=(wards:readonly Ward[],l:Lang)=>[...wards].sort((a,b)=>byWords(l)(wardName(a),wardName(b)));
const place=(w:Ward,l:Lang)=>[w.floor&&say(l,["Floor ","Étage "])+w.floor,w.wing&&say(l,["Wing ","Aile "])+w.wing].filter(Boolean).join(", ");
const heading=(w:Ward,l:Lang)=>[wardName(w),place(w,l)].filter(Boolean).join(" · ");
const taken=(b:Bed)=>!!(b.patientId||b.encounterId);
type State="occupied"|"free"|"clean"|"cleaning"|"held"|"out";
export function bedState(b:Bed):State{
 if(taken(b))return "occupied";
 if(b.status!=="IN_SERVICE")return "out";
 if(b.meta?.evs==="DIRTY")return "clean";
 if(b.meta?.evs==="IN_PROGRESS")return "cleaning";
 return b.reservation?"held":"free";
}
const STATES:Record<State,{word:Bi;tone?:Tone}>={occupied:{word:["Occupied","Occupé"],tone:"low"},free:{word:["Free","Libre"],tone:"normal"},clean:{word:["Free, to clean","Libre, à nettoyer"],tone:"high"},
 cleaning:{word:["Free, being cleaned","Libre, nettoyage en cours"],tone:"high"},held:{word:["Free, held for a patient","Libre, réservé à un patient"],tone:"high"},out:{word:["Out of use","Hors service"],tone:"danger"}};
const stateCell=(b:Bed,l:Lang):Cell=>{const s=STATES[bedState(b)];return {text:say(l,s.word),tone:s.tone};};
const ISOLATION:Record<string,Bi>={CONTACT:["Contact","Contact"],DROPLET:["Droplet","Gouttelettes"],AIRBORNE:["Airborne","Air"]};
const isolation=(b:Bed,l:Lang):Cell=>{const x=ISOLATION[b.meta?.iso??""];return x?{text:say(l,x),tone:"high"}:b.meta?say(l,["No","Non"]):null;};
const COHORT:Record<string,Bi>={F:["Women","Femmes"],M:["Men","Hommes"],ANY:["Women or men","Femmes ou hommes"]};
const count=(boards:readonly Board[],...s:State[])=>String(boards.reduce((n,b)=>n+b.beds.filter(x=>s.includes(bedState(x))).length,0));
const asked=(l:Lang,c:Clock):[string,string]=>[say(l,["Situation on","Situation au"]),momentOf(c.now,c)??""];

/** A ward without any bed is most often a mistake in the set-up: it is said in red. */
const noBeds=(wards:readonly Ward[],l:Lang):{alerts?:string[]}=>wards.length?{alerts:[say(l,["No bed is recorded in: ","Aucun lit enregistré dans : "])+inOrder(wards,l).map(wardName).join(", ")+"."]}:{};
export function wardsSheet(wards:readonly Ward[],l:Lang,c:Clock):Sheet{
 const sum=(k:"bedsInService"|"bedsOutOfService"|"occupied"|"free")=>wards.reduce((n,w)=>n+w[k],0);
 const all=sum("bedsInService")+sum("bedsOutOfService");
 return {cols:[{label:["Ward","Service"],width:"30%"},{label:["Number","Numéro"],nowrap:true},{label:["Floor and wing","Étage et aile"],width:"20%"},{label:["Beds","Lits"],align:"right"},{label:["Occupied","Occupés"],align:"right"},
   {label:["Free","Libres"],align:"right"},{label:["Out of use","Hors service"],align:"right"}],
  sections:[{rows:inOrder(wards,l).map((w):Cell[]=>[{text:wardName(w),bold:true},text(w.wardNumber),place(w,l)||null,w.bedsInService+w.bedsOutOfService,w.occupied,w.free>0?w.free:{text:"0",tone:"high"},w.bedsOutOfService>0?{text:String(w.bedsOutOfService),tone:"danger"}:0])}],
  facts:[asked(l,c),[say(l,["Wards","Services"]),String(wards.length)],[say(l,["Beds","Lits"]),String(all)],[say(l,["Occupied","Occupés"]),String(sum("occupied"))],[say(l,["Free","Libres"]),String(sum("free"))],[say(l,["Out of use","Hors service"]),String(sum("bedsOutOfService"))]],
  notes:[say(l,["Free counts every bed in use without a patient, also one that still has to be cleaned or is held for somebody.","« Libres » compte chaque lit en service sans patient, même à nettoyer ou réservé."])],...noBeds(wards.filter(w=>!(w.bedsInService+w.bedsOutOfService)),l)};
}
const legend=(l:Lang,...s:State[])=>s.map(x=>({tone:STATES[x].tone??"muted" as Tone,text:say(l,STATES[x].word)}));
export function bedsSheet(boards:readonly Board[],l:Lang,c:Clock):Sheet{
 const list=[...boards].sort((a,b)=>byWords(l)(wardName(a.ward),wardName(b.ward)));
 return {cols:[{label:["Bed","Lit"],width:"24%",nowrap:true},{label:["State","État"],width:"28%"},{label:["For","Pour"],width:"22%"},{label:["Isolation","Isolement"]}],
  sections:list.map(b=>({title:heading(b.ward,l),rows:[...b.beds].sort((x,y)=>byWords(l)(x.bed,y.bed)).map((x):Cell[]=>[{text:x.bed,bold:true},stateCell(x,l),COHORT[x.meta?.cohort??""]?say(l,COHORT[x.meta!.cohort!]):null,isolation(x,l)])})),
  facts:[asked(l,c),[say(l,["Beds","Lits"]),String(boards.reduce((n,b)=>n+b.beds.length,0))],[say(l,["Occupied","Occupés"]),count(boards,"occupied")],[say(l,["Free and ready","Libres et prêts"]),count(boards,"free")],
   [say(l,["Free, not ready","Libres, pas prêts"]),count(boards,"clean","cleaning","held")],[say(l,["Out of use","Hors service"]),count(boards,"out")]],
  legend:legend(l,"free","occupied","clean","out"),
  notes:[say(l,["“For” and “Isolation” are what the ward recorded for the bed. The room, the type and the price of a bed are not kept in the bed register: write them beside the bed when they matter.","« Pour » et « Isolement » sont ce que le service a noté pour le lit. La chambre, le type et le prix d’un lit ne sont pas tenus dans le registre des lits : notez-les à côté du lit si nécessaire."])],...noBeds(list.filter(b=>!b.beds.length).map(b=>b.ward),l)};
}
export function freeBedsSheet(boards:readonly Board[],l:Lang,c:Clock):Sheet{
 const open=boards.map(b=>({ward:b.ward,beds:b.beds.filter(x=>["free","clean","cleaning","held"].includes(bedState(x)))}));
 const s=bedsSheet(open,l,c);
 const none=boards.filter(b=>!open.find(o=>o.ward===b.ward)!.beds.length).map(b=>wardName(b.ward)).sort(byWords(l));
 return {...s,alerts:undefined,facts:[asked(l,c),[say(l,["Free and ready","Libres et prêts"]),count(open,"free")],[say(l,["To clean","À nettoyer"]),count(open,"clean","cleaning")],[say(l,["Held for a patient","Réservés à un patient"]),count(open,"held")]],
  legend:legend(l,"free","clean"),notes:none.length?[say(l,["No free bed in: ","Aucun lit libre dans : "])+none.join(", ")+"."]:undefined};
}

const SEX:Record<string,Bi>={FEMALE:SEX_WORDS.female as Bi,MALE:SEX_WORDS.male as Bi,F:SEX_WORDS.female as Bi,M:SEX_WORDS.male as Bi};
export const sexWord=(v:unknown,l:Lang):string|null=>{const x=SEX[String(v??"").toUpperCase()];return x?say(l,x):null;};
const find=(p:People,id:unknown)=>p.get(String(id??"").toLowerCase());
export const personName=(p:People,id:unknown)=>text(find(p,id)?.legalName);
const age=(p:Person|undefined,c:Clock,l:Lang)=>{
 // Months under two years, "about" for an estimate: the pharmacy's words.
 return ageWords(p?.dateOfBirth,facilityDay(c.now,c.zone),p?.estimatedAgeYears,l)||null;
};
const nameNote=(ids:readonly unknown[],p:People,l:Lang):string[]=>{
 const n=new Set(ids.filter(id=>id&&!personName(p,id)).map(String)).size;
 return n?[say(l,["Patients whose name your job may not see, or whose name is not recorded: ","Patients dont le nom n’est pas visible pour votre poste, ou n’est pas enregistré : "])+n+"."]:[];
};
const daysSince=(at:unknown,c:Clock)=>{const a=facilityDay(String(at??""),c.zone),b=facilityDay(c.now,c.zone);return a&&b?Math.max(0,Math.round((Date.parse(b)-Date.parse(a))/86400000)):null;};

export function censusSheet(board:Board|null,people:People,l:Lang,c:Clock):Sheet{
 const beds=(board?.beds??[]).filter(taken).sort((a,b)=>byWords(l)(a.bed,b.bed));
 return {cols:[{label:["Bed","Lit"],nowrap:true,width:"10%"},{label:["Patient","Patient"],width:"30%"},{label:["Sex","Sexe"]},{label:["Age","Âge"],nowrap:true},{label:["In this bed since","Dans ce lit depuis"],nowrap:true},{label:["Days","Jours"],align:"right"},{label:["Isolation","Isolement"]},{label:["Expected discharge","Sortie prévue"],nowrap:true}],
  sections:[{rows:beds.map((b):Cell[]=>{const p=find(people,b.patientId);return [{text:b.bed,bold:true},text(p?.legalName),sexWord(p?.administrativeSex,l),age(p,c,l),momentOf(b.assignedAt,c),daysSince(b.assignedAt,c),isolation(b,l),dayText(b.meta?.expectedDischarge,c)];})}],
  facts:[[say(l,["Ward","Service"]),board?heading(board.ward,l):""],asked(l,c),[say(l,["Patients","Patients"]),String(beds.length)],[say(l,["Beds in the ward","Lits du service"]),String(board?.beds.length??0)]],
  notes:nameNote(beds.map(b=>b.patientId),people,l)};
}

export type Outcome={patientId:string;outcome:string;confirmedAt:string};
const OUTCOMES:Record<string,{word:Bi;tone:Tone}>={DISCHARGED:{word:["Discharged","Sorti(e)"],tone:"normal"},LEFT_AGAINST_ADVICE:{word:["Left against advice","Sorti(e) contre avis médical"],tone:"high"},
 DECEASED:{word:["Died","Décédé(e)"],tone:"muted"},ADMISSION_CANCELLED:{word:["Admission cancelled","Admission annulée"],tone:"muted"}};
/** The days the service must look back so that `day` is covered; null when it is out of its 90 days. */
export function daysBack(day:string,c:Clock,start:Date):number|null{
 const n=Math.ceil((Date.parse(c.now)-start.getTime())/86400000);
 return n>90?null:Math.max(1,n);
}
/** `outcomes` null: the day is more than 90 days ago. */
export function movementsSheet(day:string,boards:readonly Board[],outcomes:{items:Outcome[];truncated:boolean}|null,people:People,l:Lang,c:Clock):Sheet{
 const on=(at:unknown)=>facilityDay(String(at??""),c.zone)===day;
 const placed=boards.flatMap(b=>b.beds.filter(x=>taken(x)&&on(x.assignedAt)).map(x=>({at:x.assignedAt!,id:x.patientId,where:wardName(b.ward)+", "+x.bed}))).sort((a,b)=>a.at.localeCompare(b.at));
 const left=(outcomes?.items??[]).filter(x=>on(x.confirmedAt)).sort((a,b)=>a.confirmedAt.localeCompare(b.confirmedAt));
 const oldest=outcomes?.items.reduce((m,x)=>x.confirmedAt<m?x.confirmedAt:m,"9999")??"9999";
 const who=(id:unknown):Cell[]=>{const p=find(people,id);return [text(p?.legalName),sexWord(p?.administrativeSex,l),age(p,c,l)];};
 const notes=[say(l,["“Placed in a bed” shows the patients who are still in that bed, also after a move from another ward. Somebody who came and left the same day is only under the discharges.",
  "« Installés dans un lit » montre les patients encore dans ce lit, même venus d’un autre service. Une personne arrivée et repartie le même jour figure seulement dans les sorties."])];
 const alerts:string[]=[];
 if(!outcomes)alerts.push(say(l,["Discharges can be read for the last 90 days only: none are shown for this day.","Les sorties ne peuvent être lues que sur les 90 derniers jours : aucune n’est montrée pour ce jour."]));
 // The service gives the 100 newest: when they do not reach back past this day, some of it may be missing.
 else if(outcomes.truncated&&facilityDay(oldest,c.zone)>=day)alerts.push(say(l,["This list is not complete: the service gives the 100 latest discharges only.","Cette liste n’est pas complète : le système ne donne que les 100 dernières sorties."]));
 notes.push(...nameNote([...placed.map(x=>x.id),...left.map(x=>x.patientId)],people,l));
 return {cols:[{label:["Time","Heure"],nowrap:true,width:"10%"},{label:["Patient","Patient"],width:"30%"},{label:["Sex","Sexe"]},{label:["Age","Âge"],nowrap:true},{label:["Ward and bed","Service et lit"],width:"24%"},{label:["What happened","Mouvement"]}],
  sections:[{title:say(l,["Placed in a bed","Installés dans un lit"]),rows:placed.map((x):Cell[]=>[timeOf(x.at,c),...who(x.id),x.where,{text:say(l,["In the bed","Dans le lit"]),tone:"low"}])},
   {title:say(l,["Discharges and ended stays","Sorties et fins de séjour"]),rows:left.map((x):Cell[]=>{const o=OUTCOMES[x.outcome];return [timeOf(x.confirmedAt,c),...who(x.patientId),null,o?{text:say(l,o.word),tone:o.tone}:say(l,["Stay ended","Séjour terminé"])];})}],
  facts:[[say(l,["Day","Jour"]),dayText(day,c)??""],[say(l,["Placed in a bed","Installés dans un lit"]),String(placed.length)],[say(l,["Discharges and ended stays","Sorties et fins de séjour"]),outcomes?String(left.length):""]],notes,...(alerts.length?{alerts}:{})};
}
export type Throughput={days:number;from:string;to:string;wards:{ward:string;admissions:number;discharged:number;deceased:number;transfersOut:number;releasedInError:number}[];facility:{admissions:number;discharged:number;deceased:number;transfersOut:number}};
export function activitySheet(t:Throughput,wards:readonly Ward[],l:Lang,c:Clock):Sheet{
 const name=(code:string)=>{const w=wards.find(x=>x.ward===code);return w?wardName(w):code;};
 return {cols:[{label:["Ward","Service"],width:"36%"},{label:["Admissions","Admissions"],align:"right"},{label:["Discharges","Sorties"],align:"right"},{label:["Moved to another bed or ward","Déplacés vers un autre lit ou service"],align:"right"},{label:["Deaths","Décès"],align:"right"}],
  sections:[{rows:t.wards.map((w):[string,Cell[]]=>[name(w.ward),[{text:name(w.ward),bold:true},w.admissions,w.discharged,w.transfersOut,w.deceased]]).sort((a,b)=>byWords(l)(a[0],b[0])).map(x=>x[1])}],
  facts:[[say(l,["From","Du"]),momentOf(t.from,c)??""],[say(l,["To","Au"]),momentOf(t.to,c)??""],[say(l,["Admissions","Admissions"]),String(t.facility.admissions)],[say(l,["Discharges","Sorties"]),String(t.facility.discharged)],[say(l,["Deaths","Décès"]),String(t.facility.deceased)]],
  notes:[say(l,["A ward without any movement in this period is not listed.","Un service sans mouvement sur cette période n’est pas listé."])]};
}

export type Point={pointId:string;nameEn?:string|null;nameFr?:string|null;department?:string|null;active:boolean;staff?:{role?:string;displayName?:string|null}[]};
export type Door={pointId:string;door?:string|null;block?:string|null;floor?:string|null};
const ROLES:Record<string,Bi>={DOCTOR:["doctor","médecin"],NURSE:["nurse","infirmier(ère)"],TRIAGE_OFFICER:["triage","triage"]};
/** `doors` null: only the person who manages the rooms may read them, so the columns are left out. */
export function pointsSheet(points:readonly Point[],doors:readonly Door[]|null,l:Lang,c:Clock):Sheet{
 const name=(p:Point)=>text(l==="fr"?p.nameFr:p.nameEn)??text(p.nameEn)??text(p.nameFr);
 const where=new Map((doors??[]).map(d=>[d.pointId.toLowerCase(),d]));
 const rows=[...points].sort((a,b)=>Number(b.active)-Number(a.active)||byWords(l)(name(a)??"",name(b)??"")).map((p):Cell[]=>{
  const d=where.get(p.pointId.toLowerCase());
  const staff=(p.staff??[]).filter(s=>text(s.displayName)).map(s=>s.displayName!.trim()+(ROLES[s.role??""]?" ("+say(l,ROLES[s.role!])+")":""));
  return [{text:name(p)??"",bold:true},text(p.department)??(p.active?{text:say(l,["No department","Sans département"]),tone:"danger"}:null),...(doors?[text(d?.door),[text(d?.block),text(d?.floor)].filter(Boolean).join(", ")||null]:[]),staff.join(", ")||(p.active?{text:say(l,["Nobody named","Personne désignée"]),tone:"high"}:null),p.active?say(l,["In use","En service"]):{text:say(l,["Closed","Fermé"]),tone:"muted"}];
 });
 return {cols:[{label:["Room or point","Salle ou poste"],width:"24%"},{label:["Department","Département"]},...(doors?[{label:["Door","Porte"] as Bi,nowrap:true},{label:["Block, floor","Bloc, étage"] as Bi}]:[]),{label:["Who works there","Qui y travaille"],width:"32%"},{label:["State","État"],nowrap:true}],
  sections:[{rows}],facts:[asked(l,c),[say(l,["Rooms and points","Salles et postes"]),String(points.length)],[say(l,["In use","En service"]),String(points.filter(p=>p.active).length)]],
  notes:doors?undefined:[say(l,["Doors and floors are left out: only the person who manages the rooms may read them.","Les portes et étages ne figurent pas : seule la personne qui gère les salles peut les lire."])]};
}

export type Appointment={appointmentId:string;status:string;patientRef?:string|null;startsAt:string;endsAt?:string|null;resourceNameEn?:string|null;resourceNameFr?:string|null;visitType?:string|null};
const VISITS:Record<string,Bi>={CONSULTATION:["Consultation","Consultation"],FOLLOW_UP:["Follow-up","Suivi"],RESULTS_REVIEW:["Review results","Examiner les résultats"],PROCEDURE:["Procedure","Acte"]};
const BOOKED:Record<string,{word:Bi;tone:Tone}>={REQUESTED:{word:["To confirm","À confirmer"],tone:"high"},CONFIRMED:{word:["Confirmed","Confirmé"],tone:"low"},ARRIVED:{word:["Arrived","Arrivé(e)"],tone:"normal"},
 FULFILLED:{word:["Seen","Vu(e)"],tone:"normal"},CANCELLED:{word:["Cancelled","Annulé"],tone:"muted"},NO_SHOW:{word:["Did not come","Absent(e)"],tone:"danger"}};
export function appointmentsSheet(day:string,items:readonly Appointment[],complete:boolean,people:People,l:Lang,c:Clock):Sheet{
 const seen=[...new Map(items.map(x=>[x.appointmentId,x])).values()].sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
 const other=say(l,["Clinic without a name","Consultation sans nom"]);
 const clinic=(x:Appointment)=>text(l==="fr"?x.resourceNameFr:x.resourceNameEn)??text(x.resourceNameEn)??text(x.resourceNameFr)??other;
 const groups=new Map<string,Appointment[]>();for(const x of seen)groups.set(clinic(x),[...groups.get(clinic(x))??[],x]);
 const named=seen.some(x=>x.patientRef);
 return {cols:[{label:["Time","Heure"],nowrap:true,width:"16%"},{label:["Patient","Patient"],width:"34%"},{label:["Sex","Sexe"]},{label:["Visit","Visite"]},{label:["State","État"]}],
  sections:[...groups].sort((a,b)=>byWords(l)(a[0],b[0])).map(([title,list])=>({title,rows:list.map((x):Cell[]=>{const s=BOOKED[x.status];
   return [[timeOf(x.startsAt,c),timeOf(x.endsAt,c)].filter(Boolean).join(" – "),personName(people,x.patientRef),sexWord(find(people,x.patientRef)?.administrativeSex,l),VISITS[x.visitType??""]?say(l,VISITS[x.visitType!]):null,s?{text:say(l,s.word),tone:s.tone}:null];})})),
  facts:[[say(l,["Day","Jour"]),dayText(day,c)??""],[say(l,["Appointments","Rendez-vous"]),String(seen.length)],[say(l,["Cancelled or did not come","Annulés ou absents"]),String(seen.filter(x=>["CANCELLED","NO_SHOW"].includes(x.status)).length)]],
  ...(complete?{}:{alerts:[say(l,["This list is not complete: more than 100 appointments start at the same moment.","Cette liste n’est pas complète : plus de 100 rendez-vous commencent au même moment."])]}),
  notes:[...(seen.length&&!named?[say(l,["Your job may not see who the patients are.","Votre poste ne peut pas voir l’identité des patients."])]:nameNote(seen.map(x=>x.patientRef),people,l))]};
}

export type Birth={birthId:string;motherPatientId:string;bornAt:string;mode?:string|null;outcome?:string|null;babySex?:string|null;weightGrams?:number|null;apgar1?:number|null;apgar5?:number|null;bloodLossMl?:number|null;babyRecordNo?:string|null;notified?:boolean|null};
const MODES:Record<string,Bi>={NORMAL:["Normal","Normal"],ASSISTED:["Assisted","Assisté"],CAESAREAN:["Caesarean","Césarienne"]};
/** The most births the service answers, newest first. */
export const BIRTHS_READ=200;
export function birthsSheet(month:string,births:readonly Birth[],people:People,l:Lang,c:Clock):Sheet{
 const inMonth=(b:Birth)=>facilityDay(b.bornAt,c.zone).slice(0,7)===month;
 const list=births.filter(inMonth).sort((a,b)=>a.bornAt.localeCompare(b.bornAt));
 const oldest=births.reduce((m,b)=>b.bornAt<m?b.bornAt:m,"9999");
 const cut=births.length>=BIRTHS_READ&&facilityDay(oldest,c.zone).slice(0,7)>=month;
 const live=(b:Birth)=>b.outcome==="LIVE_BIRTH";
 return {cols:[{label:["Born","Naissance"],nowrap:true},{label:["Mother","Mère"],width:"20%"},{label:["Delivery","Accouchement"]},{label:["Baby","Enfant"]},{label:["Sex","Sexe"]},{label:["Weight (g)","Poids (g)"],align:"right"},{label:["Apgar 1 / 5 min","Apgar 1 / 5 min"],align:"center",nowrap:true},
   {label:["Blood loss (mL)","Perte de sang (mL)"],align:"right"},{label:["Baby’s record number","N° de dossier de l’enfant"],nowrap:true},{label:["Birth notified","Naissance déclarée"]}],
  sections:[{rows:list.map((b):Cell[]=>[momentOf(b.bornAt,c),personName(people,b.motherPatientId),MODES[b.mode??""]?say(l,MODES[b.mode!]):null,
   b.outcome==="STILLBIRTH"?{text:say(l,["Stillborn","Mort-né"]),tone:"muted"}:live(b)?{text:say(l,["Live birth","Né vivant"]),tone:"normal"}:null,sexWord(b.babySex,l),b.weightGrams??null,
   b.apgar1==null&&b.apgar5==null?null:(b.apgar1??"–")+" / "+(b.apgar5??"–"),b.bloodLossMl??null,text(b.babyRecordNo),b.notified==null?null:b.notified?say(l,["Yes","Oui"]):{text:say(l,["Not yet","Pas encore"]),tone:"high"}])}],
  facts:[[say(l,["Month","Mois"]),month.slice(5)+"/"+month.slice(0,4)],[say(l,["Births","Naissances"]),String(list.length)],[say(l,["Live births","Nés vivants"]),String(list.filter(live).length)],[say(l,["Stillborn","Mort-nés"]),String(list.filter(b=>b.outcome==="STILLBIRTH").length)],[say(l,["Caesareans","Césariennes"]),String(list.filter(b=>b.mode==="CAESAREAN").length)]],
  ...(cut?{alerts:[say(l,["This list is not complete: the service gives the 200 latest births only.","Cette liste n’est pas complète : le système ne donne que les 200 dernières naissances."])]}:{}),
  notes:[...nameNote(list.map(b=>b.motherPatientId),people,l)]};
}
