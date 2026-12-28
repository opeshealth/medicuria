/** Printable lists of the administration. The rows are made in lib/print-lists/administration.ts. */
import {BookOpen,Car,DoorOpen,KeyRound,MapPin,Settings,SlidersHorizontal,Stethoscope,Users,Utensils,Wrench} from "lucide-react";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {facilityDay} from "../../../lib/facility-format";
import {readDisplay} from "../../../lib/hospital-areas/areas.mjs";
import {CHAPTERS,CONCEPTS_READ,accountsSheet,areasSheet,departmentsSheet,diagnosesSheet,dietsSheet,equipmentSheet,icd10Of,jobsSheet,placesSheet,readChapter,settingsSheet,vehiclesSheet} from "../../../lib/print-lists/administration";
import type {Account,AssetCount,AssetRow,CodeSystem,Concept,Diet,Due,Item,Job,Names,Organisation,PlanNode,Setting,Vehicle} from "../../../lib/print-lists/administration";
import {wardName,type Ward} from "../../../lib/print-lists/wards";
import {ListReadError,readAll,readExtra,readJson} from "../read";
import type {Bi,Lang,PrintGroup} from "../types";
import {hospitalClock} from "./wards";

const OPS="/api/operations/proxy/",ACCESS="/api/identity-and-access/workforce/",CONTENT="/api/content/proxy/";
const names=<T,>(list:readonly T[]|undefined,id:(x:T)=>string,name:(x:T)=>string):Names|null=>list?new Map(list.map(x=>[id(x).toLowerCase(),name(x)])):null;
const readDepartments=async(signal?:AbortSignal)=>names((await readExtra<Organisation>("/api/hr/proxy/organisation",signal))?.departments,d=>d.id,d=>d.name);
const readWards=async(signal?:AbortSignal)=>(await readExtra<{wards:Ward[]}>("/api/beds/proxy/occupancy",signal))?.wards;
type Point={pointId:string;nameEn?:string;nameFr?:string};
const readPoints=async(lang:Lang,signal?:AbortSignal)=>names((await readExtra<{points:Point[]}>("/api/clinical/triage/consultation/points",signal))?.points,p=>p.pointId,p=>(lang==="fr"?p.nameFr:p.nameEn)??p.nameEn??"");
/** The modules that give their settings with a name in both languages and their value. */
const PARTS:[Bi,string][]=[[["Purchasing","Achats"],OPS+"M21/facility-settings"],[["Stores","Magasins"],OPS+"M22/facility-settings"],[["Equipment and maintenance","Équipements et maintenance"],OPS+"M23/facility-settings"],[["Transport","Transport"],OPS+"M25/facility-settings"],[["Mortuary","Morgue"],OPS+"M27/facility-settings"],
 [["Human resources and pay","Ressources humaines et paie"],"/api/hr/proxy/facility-settings"],[["Meals and diets","Repas et régimes"],"/api/nutrition/proxy/facility-settings"],[["Reports and figures","Rapports et chiffres"],"/api/analytics/proxy/facility-settings"],
 [["Links with other systems","Liens avec d’autres systèmes"],"/api/integrations/proxy/facility-settings"],[["Offline work","Travail hors ligne"],"/api/offline/proxy/facility-settings"],[["Backup and recovery","Sauvegarde et reprise"],"/api/reliability/proxy/facility-settings"],[["Health programmes","Programmes de santé"],"/api/programmes/proxy/facility-settings"],[["Blood bank","Banque de sang"],"/api/blood-bank/proxy/facility-settings"]];
const instant=(ms:number)=>new Date(ms).toISOString();
const DAY=86400000;

export const ADMINISTRATION:PrintGroup={id:"administration",title:["Administration","Administration"],icon:Settings,lists:[
 {id:"hospital-areas",title:["Areas of the hospital","Espaces de l’hôpital"],say:["Every area in use with its wards, consultation rooms and departments","Chaque espace en service avec ses services, salles de consultation et départements"],icon:MapPin,ref:"AREA",
  load:async({lang,signal})=>{
   const [d,wards,points,departments,c]=await Promise.all([readJson<unknown>(OPS+"M29/hospital-areas",signal),readWards(signal),readPoints(lang,signal),readDepartments(signal),hospitalClock()]);
   const areas=readDisplay(d);if(!areas)throw new ListReadError("unavailable");
   return areasSheet(areas.areas,{wards:names(wards,w=>w.wardId,wardName),points,departments},lang,c);}},
 {id:"rooms-and-places",title:["Rooms, places and services","Salles, lieux et services"],say:["The plan of the hospital as the administrator recorded it","Le plan de l’hôpital tel que l’administrateur l’a enregistré"],icon:DoorOpen,ref:"PLACE",module:"M29",
  load:async({lang,signal})=>{const [h,c]=await Promise.all([readJson<{nodes:PlanNode[];truncated:boolean}>(OPS+"M29/hierarchy",signal),hospitalClock()]);return placesSheet(h.nodes,h.truncated,lang,c);}},
 {id:"staff-accounts",title:["Staff accounts","Comptes du personnel"],say:["Name, staff number, job and state of every account","Nom, matricule, poste et état de chaque compte"],icon:Users,ref:"ACC",module:"M33",
  load:async({lang,signal})=>{const [a,d,c]=await Promise.all([readJson<{accounts:Account[];limit:number}>(ACCESS+"staff-accounts",signal),readDepartments(signal),hospitalClock()]);return accountsSheet(a.accounts,a.limit,d,lang,c);}},
 {id:"equipment",title:["Equipment","Équipements"],say:["Every piece of equipment, where it is, its state and its next maintenance","Chaque équipement, son emplacement, son état et sa prochaine maintenance"],icon:Wrench,ref:"EQUIP",module:"M23",landscape:true,signs:true,
  load:async({lang,signal})=>{
   const now=Date.now(),m=OPS+"M23/maintenance/";
   const [items,assets,counts,due,c]=await Promise.all([readJson<Item[]>(OPS+"M23/items?limit=100",signal),readExtra<AssetRow[]>(m+"reports/availability?limit=100&from="+instant(now-DAY)+"&to="+instant(now),signal),
    readExtra<AssetCount[]>(m+"reports/lifecycle",signal),readExtra<Due[]>(m+"calendar?limit=100&from="+instant(now-90*DAY)+"&to="+instant(now+270*DAY),signal),hospitalClock()]);
   return equipmentSheet(items,assets,counts,due,lang,c);}},
 {id:"departments",read:"hrStaff",title:["Departments and services","Départements et services"],say:["Every department with the posts it has","Chaque département avec ses postes"],icon:Stethoscope,ref:"DEPT",module:"M24",
  load:async({lang,signal})=>{const [o,c]=await Promise.all([readJson<Organisation>("/api/hr/proxy/organisation",signal),hospitalClock()]);return departmentsSheet(o,lang,c);}},
 {id:"jobs-and-rights",title:["Jobs and what each may do","Postes et droits de chacun"],say:["What each job sees, works in and approves, in plain words","Ce que chaque poste consulte, fait et approuve, en mots simples"],icon:KeyRound,ref:"JOB",module:"M33",landscape:true,
  load:async({lang,signal})=>{const [j,c]=await Promise.all([readJson<{jobs:Job[]}>(ACCESS+"staff-jobs",signal),hospitalClock()]);return jobsSheet(j.jobs,lang,c);}},
 {id:"vehicles",title:["Vehicles","Véhicules"],say:["Ambulances and other vehicles, their insurance and next service","Ambulances et autres véhicules, leur assurance et prochain entretien"],icon:Car,ref:"VEH",module:"M25",
  load:async({lang,signal})=>{const [v,c]=await Promise.all([readJson<Vehicle[]>(OPS+"M25/transport/vehicles?limit=100",signal),hospitalClock()]);return vehiclesSheet(v,facilityDay(c.now,c.zone),lang,c);}},
 {id:"hospital-settings",title:["Hospital settings","Paramètres de l’hôpital"],say:["The settings of the hospital in plain words, without any secret value","Les paramètres de l’hôpital en mots simples, sans aucune valeur secrète"],icon:SlidersHorizontal,ref:"SET",module:"M29",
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
