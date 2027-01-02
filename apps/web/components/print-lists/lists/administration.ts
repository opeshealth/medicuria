/** Printable lists of the administration. The rows are made in lib/print-lists/administration.ts. */
import {BookOpen,Car,ConciergeBell,DoorOpen,KeyRound,MapPin,Settings,SlidersHorizontal,Stethoscope,Users,Utensils,Wrench} from "lucide-react";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {facilityDay} from "../../../lib/facility-format";
import {readDisplay} from "../../../lib/hospital-areas/areas.mjs";
import {CHAPTERS,CONCEPTS_READ,EQUIPMENT_READ,accountsSheet,areasSheet,departmentsSheet,diagnosesSheet,dietsSheet,equipmentSheet,icd10Of,jobsSheet,placesSheet,readChapter,servicePointsSheet,settingsSheet,vehiclesSheet} from "../../../lib/print-lists/administration";
import type {Account,AssetCount,AssetRow,Bookable,CodeSystem,Concept,DepartmentHead,Diet,Due,Item,Job,Names,Organisation,PlanNode,Setting,Station,Vehicle} from "../../../lib/print-lists/administration";
import {wardName,type Door,type Point,type Ward} from "../../../lib/print-lists/wards";
import {departmentName,learnFrenchNames} from "../../../lib/service-names";
import {ListReadError,readAll,readExtra,readJson} from "../read";
import type {Bi,Lang,PrintGroup} from "../types";
import {hospitalClock} from "./wards";

const OPS="/api/operations/proxy/",ACCESS="/api/identity-and-access/workforce/",CONTENT="/api/content/proxy/";
const names=<T,>(list:readonly T[]|undefined,id:(x:T)=>string,name:(x:T)=>string):Names|null=>list?new Map(list.map(x=>[id(x).toLowerCase(),name(x)])):null;
const readDepartments=async(lang:Lang,signal?:AbortSignal)=>{const all=await readExtra<Organisation>("/api/hr/proxy/organisation",signal);learnFrenchNames(all);return names(all?.departments,d=>d.id,d=>departmentName(d.name,lang));};
const readWards=async(signal?:AbortSignal)=>(await readExtra<{wards:Ward[]}>("/api/beds/proxy/occupancy",signal))?.wards;
const readPoints=async(lang:Lang,signal?:AbortSignal)=>names((await readExtra<{points:Point[]}>("/api/clinical/triage/consultation/points",signal))?.points,p=>p.pointId,p=>(lang==="fr"?p.nameFr:p.nameEn)??p.nameEn??"");
/** The modules that give their settings with a name in both languages and their value. */
const PARTS:[Bi,string][]=[[["Purchasing","Achats"],OPS+"M21/facility-settings"],[["Stores","Magasins"],OPS+"M22/facility-settings"],[["Equipment and maintenance","Équipements et maintenance"],OPS+"M23/facility-settings"],[["Transport","Transport"],OPS+"M25/facility-settings"],[["Mortuary","Morgue"],OPS+"M27/facility-settings"],
 [["Human resources and pay","Ressources humaines et paie"],"/api/hr/proxy/facility-settings"],[["Meals and diets","Repas et régimes"],"/api/nutrition/proxy/facility-settings"],[["Reports and figures","Rapports et chiffres"],"/api/analytics/proxy/facility-settings"],
 [["Links with other systems","Liens avec d’autres systèmes"],"/api/integrations/proxy/facility-settings"],[["Offline work","Travail hors ligne"],"/api/offline/proxy/facility-settings"],[["Backup and recovery","Sauvegarde et reprise"],"/api/reliability/proxy/facility-settings"],[["Health programmes","Programmes de santé"],"/api/programmes/proxy/facility-settings"],[["Blood bank","Banque de sang"],"/api/blood-bank/proxy/facility-settings"]];
const instant=(ms:number)=>new Date(ms).toISOString();
const DAY=86400000;
/** Every entry of the equipment register, 100 in one read. */
async function readEquipment(signal?:AbortSignal):Promise<Item[]>{
 for(let all:Item[]=[];;){const page=await readJson<Item[]>(OPS+"M23/items?limit="+EQUIPMENT_READ+"&offset="+all.length,signal);all=[...all,...page];if(page.length<EQUIPMENT_READ)return all;if(all.length>=40000)throw new ListReadError("unavailable");}
}
/** The planned visits between two moments. A window that fills one read is read again in halves, so none is left out. */
async function readVisits(from:number,to:number,signal?:AbortSignal):Promise<Due[]|null>{
 const r=await readExtra<Due[]>(OPS+"M23/maintenance/calendar?limit="+EQUIPMENT_READ+"&from="+instant(from)+"&to="+instant(to),signal);
 if(!r||r.length<EQUIPMENT_READ)return r;
 if(to-from<=60000)return null; // more visits in one minute than one read holds: said as not read, never cut off in silence
 const half=from+Math.floor((to-from)/2),a=await readVisits(from,half,signal),b=await readVisits(half,to,signal);return a&&b?[...a,...b]:null;
}
/** The clinics and rooms appointments are booked in, every page; null when this job may not read them. */
async function readBookable(signal?:AbortSignal):Promise<Bookable[]|null>{
 type P={items:Bookable[];nextCursor?:string|null};const url=(after?:string)=>"/api/scheduling/proxy/resources/page?limit=100"+(after?"&after="+encodeURIComponent(after):"");
 try{return await readAll<P,Bookable>(url(),p=>p.items,p=>p.nextCursor?url(p.nextCursor):null,signal);}catch(e){if(signal?.aborted)throw e;return null;}
}

export const ADMINISTRATION:PrintGroup={id:"administration",title:["Administration","Administration"],icon:Settings,lists:[
 {id:"hospital-areas",institutional:true,title:["Areas of the hospital","Espaces de l’hôpital"],say:["Every area in use with its wards, consultation rooms and departments","Chaque espace en service avec ses services, salles de consultation et départements"],icon:MapPin,ref:"AREA",
  load:async({lang,signal})=>{
   const [d,wards,points,departments,c]=await Promise.all([readJson<unknown>(OPS+"M29/hospital-areas",signal),readWards(signal),readPoints(lang,signal),readDepartments(lang,signal),hospitalClock()]);
   const areas=readDisplay(d);if(!areas)throw new ListReadError("unavailable");
   return areasSheet(areas.areas,{wards:names(wards,w=>w.wardId,wardName),points,departments},lang,c);}},
 {id:"rooms-and-places",institutional:true,title:["Rooms, places and services","Salles, lieux et services"],say:["The plan of the hospital as the administrator recorded it","Le plan de l’hôpital tel que l’administrateur l’a enregistré"],icon:DoorOpen,ref:"PLACE",module:"M29",
  load:async({lang,signal})=>{const [h,c]=await Promise.all([readJson<{nodes:PlanNode[];truncated:boolean}>(OPS+"M29/hierarchy",signal),hospitalClock()]);return placesSheet(h.nodes,h.truncated,lang,c);}},
 {id:"service-points",institutional:true,title:["Service points","Points de service"],say:["Every place where patients are served: triage, consultation rooms, clinics, counters","Chaque lieu où les patients sont servis : triage, salles de consultation, consultations, guichets"],icon:ConciergeBell,ref:"POINT",module:"M29",
  load:async({lang,signal})=>{
   const [stations,points,doors,bookable,plan,c]=await Promise.all([readExtra<{configured:boolean;stations:Station[]}>("/api/clinical/triage/stations",signal),readExtra<{points:Point[]}>("/api/clinical/triage/consultation/points",signal),
    readExtra<{points:Door[]}>("/api/clinical/triage/queue-calls/points",signal),readBookable(signal),readExtra<{nodes:PlanNode[];truncated:boolean}>(OPS+"M29/hierarchy",signal),hospitalClock()]);
   // Nothing at all could be read: that is no empty list.
   if(!stations&&!points&&!bookable&&!plan)throw new ListReadError("unavailable");
   return servicePointsSheet({stations,points:points?.points??null,doors:doors?.points??null,bookable,plan},lang,c);}},
 {id:"staff-accounts",institutional:true,title:["Staff accounts","Comptes du personnel"],say:["Name, staff number, job and state of every account","Nom, matricule, poste et état de chaque compte"],icon:Users,ref:"ACC",module:"M33",
  load:async({lang,signal})=>{const [a,d,c]=await Promise.all([readJson<{accounts:Account[];limit:number}>(ACCESS+"staff-accounts",signal),readDepartments(lang,signal),hospitalClock()]);return accountsSheet(a.accounts,a.limit,d,lang,c);}},
 {id:"equipment",institutional:true,title:["Equipment","Équipements"],say:["Every piece of equipment, where it is, its state and its next maintenance","Chaque équipement, son emplacement, son état et sa prochaine maintenance"],icon:Wrench,ref:"EQUIP",module:"M23",landscape:true,signs:true,
  load:async({lang,signal})=>{
   const now=Date.now(),m=OPS+"M23/maintenance/";
   const [items,assets,counts,due,c]=await Promise.all([readEquipment(signal),readExtra<AssetRow[]>(m+"reports/availability?limit=100&from="+instant(now-DAY)+"&to="+instant(now),signal),
    readExtra<AssetCount[]>(m+"reports/lifecycle",signal),readVisits(now-90*DAY,now+270*DAY,signal),hospitalClock()]);
   return equipmentSheet(items,assets,counts,due,lang,c);}},
 {id:"departments",institutional:true,landscape:true,read:"hrStaff",title:["Departments and services","Départements et services"],say:["Every department with both names, its head and its jobs","Chaque département avec ses deux noms, son chef et ses postes"],icon:Stethoscope,ref:"DEPT",module:"M24",
  load:async({lang,signal})=>{const [o,h,c]=await Promise.all([readJson<Organisation>("/api/hr/proxy/organisation",signal),readExtra<{items:DepartmentHead[]}>("/api/hr/proxy/departments/heads",signal),hospitalClock()]);learnFrenchNames(o);return departmentsSheet(o,lang,c,h?.items??null);}},
 {id:"jobs-and-rights",institutional:true,title:["Jobs and what each may do","Postes et droits de chacun"],say:["What each job sees, works in and approves, in plain words","Ce que chaque poste consulte, fait et approuve, en mots simples"],icon:KeyRound,ref:"JOB",module:"M33",landscape:true,
  load:async({lang,signal})=>{const [j,c]=await Promise.all([readJson<{jobs:Job[]}>(ACCESS+"staff-jobs",signal),hospitalClock()]);return jobsSheet(j.jobs,lang,c);}},
 {id:"vehicles",institutional:true,title:["Vehicles","Véhicules"],say:["Ambulances and other vehicles, their insurance and next service","Ambulances et autres véhicules, leur assurance et prochain entretien"],icon:Car,ref:"VEH",module:"M25",
  load:async({lang,signal})=>{const [v,c]=await Promise.all([readJson<Vehicle[]>(OPS+"M25/transport/vehicles?limit=100",signal),hospitalClock()]);return vehiclesSheet(v,facilityDay(c.now,c.zone),lang,c);}},
 {id:"hospital-settings",institutional:true,title:["Hospital settings","Paramètres de l’hôpital"],say:["The settings of the hospital in plain words, without any secret value","Les paramètres de l’hôpital en mots simples, sans aucune valeur secrète"],icon:SlidersHorizontal,ref:"SET",module:"M29",
  load:async({lang,signal})=>{
   const [profile,c,staff,...read]=await Promise.all([readFacilityProfile(),hospitalClock(),readExtra<Organisation>("/api/hr/proxy/organisation",signal),...PARTS.map(p=>readExtra<{settings:Setting[]}>(p[1],signal))]);
   return settingsSheet(profile.configured?profile.values:null,profile.timeZone??null,PARTS.map((p,i)=>({title:p[0],settings:read[i]?.settings??null})),lang,c,staff?.departments?new Map(staff.departments.map(d=>[d.code,d.name])):null);}},
 {id:"diets",title:["Diets of the patients","Régimes des patients"],say:["Diet, texture, food allergies and fasting of every patient in a bed","Régime, texture, allergies alimentaires et jeûne de chaque patient hospitalisé"],icon:Utensils,ref:"DIET",module:"M26",landscape:true,
  load:async({lang,signal})=>{
   type P={items:Diet[];page:number;total:number};const url=(n:number)=>"/api/nutrition/proxy/worklist?sort=ward&size=100&page="+n;
   const [list,wards,c]=await Promise.all([readAll<P,Diet>(url(0),p=>p.items,(p,n)=>p.items.length&&n<p.total?url(p.page+1):null,signal),readWards(signal),hospitalClock()]);
   return dietsSheet(list,wards?new Map(wards.map(w=>[w.ward,wardName(w)])):null,lang,c);}},
 {id:"diagnoses",title:["Diagnoses (ICD-10)","Diagnostics (CIM-10)"],say:["The diagnoses of one chapter with their codes","Les diagnostics d’un chapitre avec leurs codes"],icon:BookOpen,ref:"ICD",module:"M30",
  params:[{key:"chapter",label:["Chapter","Chapitre"],kind:"choice",options:({lang})=>CHAPTERS.map(x=>({value:x.from,label:x.from+" – "+x.to+" · "+x.name[lang==="fr"?1:0]}))}],
  load:async({lang,param,signal})=>{
   const ch=CHAPTERS.find(x=>x.from===param.chapter)??CHAPTERS[0];
   type P={items:CodeSystem[];page:number;total:number};const url=(n:number)=>CONTENT+"code-systems?size=100&page="+n;
   const [systems,c]=await Promise.all([readAll<P,CodeSystem>(url(0),p=>p.items,(p,n)=>p.items.length&&n<p.total?url(p.page+1):null,signal),hospitalClock()]);
   const system=icd10Of(systems);
   const list=system?await readChapter(ch,n=>readJson<{items:Concept[];total:number}>(CONTENT+"concepts?systemId="+system.id+"&size="+CONCEPTS_READ+"&page="+n,signal)):[];
   return diagnosesSheet(system,ch,list,lang,c);}},
]};
