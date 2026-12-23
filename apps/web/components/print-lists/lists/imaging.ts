/** Imaging, blood bank and theatre: where each printable list is read. The sheets are made in lib/print-lists/imaging.ts. */
import {Banknote,Bone,CalendarDays,DoorOpen,Droplet,Droplets,Flame,Package,ScanLine,Scissors,ShieldQuestion,Syringe,Wrench} from "lucide-react";
import type {PrintGroup} from "../types";
import {ListReadError,readAll,readExtra,readJson} from "../read";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {dayStart} from "../../../lib/dashboards/my-work-totals";
import {TRAY_STATES,bloodProductSheet,bloodStockSheet,examSheet,imagingPriceSheet,imagingStockSheet,implantSheet,implantsOf,isPatientId,machineSheet,procedureSheet,programmeSheet,safetySheet,steriliserSheet,theatreRoomSheet,traySheet,
 type BloodUnit,type ConfigItem,type Exam,type Fmt,type Implant,type Machine,type PatientName,type Price,type StaffPerson,type Steriliser,type StockItem,type TheatreCase,type TheatreEntry,type Tray} from "../../../lib/print-lists/imaging";

const IMG="/api/imaging/proxy/",OPS="/api/operations/proxy/M14/",BLOOD="/api/blood-bank/proxy/",BILL="/api/billing-and-cashier/proxy/";
type Items<T>={items:T[]};
type PricePage={items:Price[];hasMore:boolean;nextCursor:string|null};
/** The hospital's date format and time zone, read before the list so no date is written in this computer's own zone. */
async function format():Promise<Fmt>{
 const p=await readFacilityProfile();
 return {dateFormat:p.values.dateFormat,timeFormat:p.values.timeFormat,zone:p.timeZone??null,now:Date.now()};
}
const zoneOf=(f:Fmt):string=>{if(!f.zone)throw new ListReadError("unavailable");return f.zone;};
const prices=(query:string,signal?:AbortSignal)=>readAll<PricePage,Price>(BILL+"price-list?"+query+"&inForce=true&limit=200",p=>p.items,p=>p.hasMore&&p.nextCursor?BILL+"price-list?"+query+"&inForce=true&limit=200&after="+p.nextCursor:null,signal);
/** The bags still in use: finished ones (given or destroyed) are left out by the service. */
const units=(signal?:AbortSignal)=>readAll<BloodUnit[],BloodUnit>(BLOOD+"units?open=true&limit=200&offset=0",p=>p,(p,n)=>p.length<200?null:BLOOD+"units?open=true&limit=200&offset="+n,signal);
const entries=(kind:string,signal?:AbortSignal)=>readJson<TheatreEntry[]>(OPS+"config?kind="+kind,signal);
/** The registry answers 50 patients in one read. null when none could be read. */
async function names(refs:string[],signal?:AbortSignal):Promise<PatientName[]|null>{
 const ids=[...new Set(refs.filter(isPatientId).map(x=>x.toLowerCase()))],parts:string[][]=[];
 for(let i=0;i<ids.length;i+=50)parts.push(ids.slice(i,i+50));
 const got=await Promise.all(parts.map(p=>readExtra<Items<PatientName>>("/api/registry/proxy/names?ids="+p.join(","),signal)));
 return got.some(Boolean)?got.flatMap(g=>g?.items??[]):null;
}
const nextDay=(day:string)=>new Date(Date.parse(day+"T00:00:00Z")+86_400_000).toISOString().slice(0,10);

export const IMAGING:PrintGroup={id:"imaging",title:["Imaging, blood bank and theatre","Imagerie, banque de sang et bloc"],icon:ScanLine,lists:[
 {id:"imaging-examinations",title:["Imaging examinations","Catalogue des examens d’imagerie"],say:["Every examination the hospital offers, by type, with its price","Tous les examens proposés par l’hôpital, par type, avec leur prix"],icon:ScanLine,ref:"IMG",module:"M12",
  load:async({lang,signal})=>{
   const [f,offered,cash,money]=await Promise.all([format(),readJson<Items<Exam>>("/api/content/proxy/stock-list/imaging/offered",signal),
    // The price only adds a column: a job that may not see prices still prints its examinations.
    prices("sourceKind=IMAGING",signal).catch(e=>{if(signal?.aborted)throw e;return null;}),readExtra<unknown>(BILL+"config/currencies",signal)]);
   return examSheet(lang,f,offered.items,money?cash:null,money);}},
 {id:"imaging-rooms-machines",title:["Imaging rooms and machines","Salles et appareils d’imagerie"],say:["Each room with its machines, their state and next service","Chaque salle avec ses appareils, leur état et le prochain entretien"],icon:Wrench,ref:"IMGEQ",module:"M12",landscape:true,signs:true,
  load:async({lang,signal})=>{const [f,r]=await Promise.all([format(),readJson<Items<Machine>>(IMG+"worklists/machines",signal)]);return machineSheet(lang,f,r.items);}},
 {id:"imaging-prices",read:"billing",title:["Imaging price list","Liste des prix de l’imagerie"],say:["Every imaging price in force","Tous les prix de l’imagerie en vigueur"],icon:Banknote,ref:"IMGPR",module:"M19",
  load:async({lang,signal})=>{const [f,p,money]=await Promise.all([format(),prices("group=IMAGING",signal),readJson<unknown>(BILL+"config/currencies",signal)]);return imagingPriceSheet(lang,f,p,money);}},
 {id:"imaging-safety-questions",title:["Safety questions before imaging","Questions de sécurité avant l’imagerie"],say:["The approved questions asked before each type of examination","Les questions approuvées, posées avant chaque type d’examen"],icon:ShieldQuestion,ref:"IMGSQ",module:"M12",
  load:async({lang,signal})=>{const [f,r]=await Promise.all([format(),readJson<Items<ConfigItem>>(IMG+"config/screening-protocols",signal)]);return safetySheet(lang,f,r.items);}},
 {id:"imaging-stock",title:["Contrast and imaging consumables","Produits de contraste et consommables"],say:["Batches, expiry dates and quantities in the imaging department","Lots, péremptions et quantités du service d’imagerie"],icon:Syringe,ref:"IMGST",module:"M12",signs:true,
  load:async({lang,signal})=>{const [f,r]=await Promise.all([format(),readJson<Items<StockItem>>(IMG+"worklists/contrast-stock",signal)]);return imagingStockSheet(lang,f,r.items);}},
 {id:"blood-stock",title:["Blood stock","Stock de sang"],say:["Every unit in the blood bank: product, group, expiry and state","Chaque poche de la banque de sang : produit, groupe, péremption et état"],icon:Droplet,ref:"BLD",module:"M15",signs:true,
  load:async({lang,signal})=>{const [f,u]=await Promise.all([format(),units(signal)]);return bloodStockSheet(lang,f,u);}},
 {id:"blood-products",title:["Blood products","Produits sanguins"],say:["Each product, how long it keeps and the units available by group","Chaque produit, sa durée de conservation et les poches disponibles par groupe"],icon:Droplets,ref:"BLDPR",module:"M15",landscape:true,
  load:async({lang,signal})=>{const [f,u,s]=await Promise.all([format(),units(signal),readExtra<{settings:{key:string;value:unknown}[]}>(BLOOD+"facility-settings",signal)]);return bloodProductSheet(lang,f,u,s?.settings??null);}},
 {id:"theatre-programme",title:["Theatre programme","Programme du bloc opératoire"],say:["The operations of one day, by room and time","Les interventions d’un jour, par salle et par heure"],icon:CalendarDays,ref:"THPRG",module:"M14",landscape:true,signs:true,
  params:[{key:"day",label:["Day","Jour"],kind:"date"}],
  load:async({lang,param,signal})=>{
   const f=await format(),zone=zoneOf(f),span="cases?from="+dayStart(param.day,zone).toISOString()+"&to="+dayStart(nextDay(param.day),zone).toISOString()+"&limit=100&offset=";
   const [cases,rooms,procedures]=await Promise.all([readAll<TheatreCase[],TheatreCase>(OPS+span+"0",p=>p,(p,n)=>p.length<100?null:OPS+span+n,signal),entries("ROOM",signal),entries("PROCEDURE",signal)]);
   const [people,staff]=await Promise.all([names(cases.map(c=>c.patientRef),signal),cases.length?readExtra<{practitioners:StaffPerson[]}>("/api/diagnoses/proxy/practitioners/all",signal):null]);
   return programmeSheet(lang,f,param.day,cases,[...rooms,...procedures],people,staff?.practitioners??null);}},
 {id:"theatre-procedures",title:["Theatre procedures","Interventions du bloc"],say:["The procedures that can be booked, with their usual time","Les interventions que l’on peut programmer, avec leur durée habituelle"],icon:Scissors,ref:"THPRO",module:"M14",
  load:async({lang,signal})=>{const [f,e]=await Promise.all([format(),entries("PROCEDURE",signal)]);return procedureSheet(lang,f,e);}},
 {id:"theatre-rooms",title:["Theatre rooms","Salles d’opération"],say:["The operating rooms and their state","Les salles d’opération et leur état"],icon:DoorOpen,ref:"THRM",module:"M14",
  load:async({lang,signal})=>{const [f,e]=await Promise.all([format(),entries("ROOM",signal)]);return theatreRoomSheet(lang,f,e);}},
 {id:"theatre-instrument-sets",title:["Surgical instrument sets","Boîtes d’instruments chirurgicaux"],say:["Every set: pieces, sterile until, state","Chaque boîte : pièces, date de stérilité, état"],icon:Package,ref:"THSET",module:"M14",signs:true,
  load:async({lang,signal})=>{
   // The service gives 100 sets in a read and no second page, so each state is read on its own.
   const [f,...got]=await Promise.all([format(),...TRAY_STATES.map(s=>readJson<{items:Tray[];today:string}>(OPS+"cssd/sets?limit=100&state="+s,signal))]);
   return traySheet(lang,f,got.flatMap(g=>g.items),got[0].today,got.some(g=>g.items.length>=100));}},
 {id:"theatre-sterilisers",title:["Sterilisers","Stérilisateurs"],say:["Each machine, its daily test and maintenance","Chaque appareil, son test du jour et son entretien"],icon:Flame,ref:"THSTE",module:"M14",signs:true,
  load:async({lang,signal})=>{const [f,r]=await Promise.all([format(),readJson<{items:Steriliser[];today:string}>(OPS+"cssd/sterilisers",signal)]);return steriliserSheet(lang,f,r.items,r.today);}},
 {id:"theatre-implants",title:["Implant register","Registre des implants"],say:["The implants recorded in one month, with the patient","Les implants enregistrés en un mois, avec le patient"],icon:Bone,ref:"THIMP",module:"M14",landscape:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async({lang,param,signal})=>{
   const path=OPS+"registers/implants?limit=100&offset=";
   const [f,all,procedures]=await Promise.all([format(),readAll<Items<Implant>,Implant>(path+"0",p=>p.items,(p,n)=>p.items.length<100?null:path+n,signal),entries("PROCEDURE",signal)]);
   zoneOf(f);
   const kept=implantsOf(all,param.month,f);return implantSheet(lang,f,param.month,kept,procedures,await names(kept.map(i=>i.patientRef),signal));}},
]};
