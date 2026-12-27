"use client";
/** Transport reports: what each vehicle did in the period, from the transport service's own use report (GET M25/transport/reports/utilization). */
import {useEffect,useState} from "react";
import {facilityInstant} from "../../lib/facility-profile";
import {addDays} from "../statistics/periods";
import {SheetCard,periodWords,type Lang,type OfficePeriod,type Sheet} from "./OfficeReports";
import {OW} from "./words";

const LIMIT=200,base="/api/operations/proxy/M25/";
type Raw=Record<string,unknown>;
const list=async(path:string,part:(b:unknown)=>unknown=b=>b):Promise<Raw[]|null>=>{try{const r=await fetch(base+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});const b=part(r.ok?await r.json():null);return Array.isArray(b)?b as Raw[]:null;}catch{return null;}};
const n=(v:unknown)=>{const x=Number(v);return Number.isFinite(x)?x:0;};

export function VehicleUse({period,lang}:{period:OfficePeriod;lang:Lang}){
 const fr=lang==="fr",w=OW[lang];
 // The service answers for one year at most: with "All dates" it is asked for the last 366 days, and the heading says so.
 const range=period.range??(period.choice.preset==="all"?{from:addDays(period.today,-365),to:period.today}:null),from=range?.from,to=range?.to;
 const [rows,setRows]=useState<Raw[]|"failed"|null>(null),[names,setNames]=useState<Record<string,string>>({});
 // The vehicles of the dispatch board carry the reference a trip is recorded with; the list of latest items would lose them behind newer trips.
 useEffect(()=>{let live=true;void list("transport/board?limit=100",b=>(b as {vehicles?:unknown}|null)?.vehicles).then(all=>{if(!live||!all)return;const m:Record<string,string>={};
  for(const v of all)if(typeof v.vehicle_id==="string"&&v.plate)m[v.vehicle_id]=String(v.plate);setNames(m);});return()=>{live=false;};},[]);
 useEffect(()=>{if(!from||!to)return;let live=true;setRows(null);const a=facilityInstant(from,"00:00"),b=facilityInstant(addDays(to,1),"00:00");
  if(!a||!b){setRows("failed");return;}
  void list("transport/reports/utilization?from="+encodeURIComponent(a)+"&to="+encodeURIComponent(b)+"&limit="+LIMIT).then(r=>{if(live)setRows(r??"failed");});return()=>{live=false;};},[from,to]);
 if(!range)return null;
 const got=Array.isArray(rows)?rows:[],cut=got.length>=LIMIT;
 const keys=[["trips"],["completed"],["cancelled"],["in_progress","inProgress"],["active_minutes","activeMinutes"]],val=(r:Raw,k:string[])=>n(r[k[0]]??r[k[1]]);
 const vehicle=(r:Raw)=>names[String(r.vehicle_ref??r.vehicleRef??"")]??(fr?"Véhicule (nom indisponible)":"Vehicle (name not available)");
 const sum=(k:string[])=>got.reduce((s,r)=>s+val(r,k),0),first=fr?`Les ${LIMIT} premiers véhicules seulement : pas de total.`:`The first ${LIMIT} vehicles only: no total.`;
 const sheet:Sheet={title:fr?"Utilisation des véhicules":"Vehicle use",cols:fr?["Véhicule","Trajets","Terminés","Annulés","En cours","Minutes en service"]:["Vehicle","Trips","Completed","Cancelled","In progress","Minutes in service"],
  rows:got.map(r=>[vehicle(r),...keys.map(k=>String(val(r,k)))]),total:cut?undefined:[w.total,...keys.map(k=>String(sum(k)))],
  figures:cut||!got.length?undefined:[{label:fr?"Véhicules":"Vehicles",value:String(got.length)},...keys.slice(0,3).map((k,i)=>({label:(fr?["Trajets","Terminés","Annulés"]:["Trips","Completed","Cancelled"])[i],value:String(sum(k))}))],
  notes:cut?[first]:undefined};
 return <SheetCard sheet={sheet} period={periodWords(range,lang)} lang={lang} empty={rows===null?w.loading:rows==="failed"?w.failed:undefined}>
  <p className="fnote">{periodWords(range,lang)}{cut?" · "+first:""}</p></SheetCard>;
}
