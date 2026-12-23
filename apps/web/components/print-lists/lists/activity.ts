/** The activity log on paper and in Excel, with what was chosen on the activity log page. */
import {History} from "lucide-react";
import {KINDS,OUTCOME,RESULTS,dayAfter,parseActivity,serviceQuery,specialActor,subjectIsStaff,type Kind,type Result} from "../../../lib/audit/activity";
import {readPeople,shownName,withLineNames} from "../../../lib/audit/people";
import {dayStart} from "../../../lib/dashboards/my-work-totals";
import {activitySheet} from "../../../lib/print-lists/activity";
import {readNamesTogether} from "../../../lib/registry/names-together";
import {ListReadError,readJson} from "../read";
import type {Lang,PrintGroup} from "../types";
import {hospitalClock} from "./wards";

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i,DAY=/^\d{4}-\d{2}-\d{2}$/;
const everything=(lang:Lang)=>({value:"all",label:lang==="fr"?"Tout":"Everything"});
export const ACTIVITY:PrintGroup={id:"activity",title:["Activity log","Journal d’activité"],icon:History,lists:[
 {id:"activity-log",title:["Activity log","Journal d’activité"],say:["Who did what, when and with what result","Qui a fait quoi, quand et avec quel résultat"],icon:History,ref:"LOG",module:"M34.activity",landscape:true,
  carries:["from","to","kind","result","staff","patient","department"],
  params:[{key:"from",label:["From","Du"],kind:"date"},{key:"to",label:["To","Au"],kind:"date"},
   {key:"kind",label:["Kind","Type"],kind:"choice",options:({lang})=>[everything(lang),...Object.entries(KINDS).map(([value,l])=>({value,label:l[lang==="fr"?1:0]}))]},
   {key:"result",label:["Result","Résultat"],kind:"choice",options:({lang})=>[everything(lang),...Object.entries(RESULTS).map(([value,l])=>({value,label:l[lang==="fr"?1:0]}))]}],
  load:async({lang,param,signal})=>{
   const c=await hospitalClock();if(!c.zone||!DAY.test(param.from)||!DAY.test(param.to))throw new ListReadError("unavailable");
   // Days given the wrong way round still mean the days between them.
   const [from,to]=[param.from,param.to].sort(),kind=(param.kind in KINDS?param.kind:"") as ""|Kind,result=(param.result in OUTCOME?param.result:"") as ""|Result;
   const id=(v?:string)=>v&&UUID.test(v)?v.toLowerCase():"";
   const staff=id(param.staff),patient=id(param.patient),department=/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(param.department??"")?param.department:"";
   const q=serviceQuery({from,to,staff,patient,department,kind,result},{from:dayStart(from,c.zone).toISOString(),to:dayStart(dayAfter(to),c.zone).toISOString()});
   const [body,known]=await Promise.all([readJson<unknown>("/api/audit/proxy/activity/export?"+new URLSearchParams(q),signal),readPeople(signal)]);
   const log=parseActivity(body);if(!log)throw new ListReadError("unavailable");
   // The paper prints without these names rather than not at all.
   const people=await withLineNames(known,[...log.items.flatMap(r=>[...(specialActor(r.actorRef,lang)?[]:[r.actorRef]),...(r.subjectRef&&subjectIsStaff(r.source)?[r.subjectRef]:[])]),...(staff?[staff]:[])],signal)??known;
   const names=new Map<string,string>();
   await readNamesTogether([...new Set(log.items.flatMap(r=>r.subjectRef&&UUID.test(r.subjectRef)&&!/^m(33|24)\./.test(r.source)?[r.subjectRef]:[]))],found=>{for(const [k,v] of Object.entries(found))if(v&&typeof v.legalName==="string")names.set(k.toLowerCase(),v.legalName);},{signal});
   return activitySheet(log,people,names,c,lang,{from,to,kind,person:staff?shownName(people,staff,lang)+(people.byRef.get(staff)?.number?" · "+people.byRef.get(staff)?.number:""):null,patient:!!patient});
  }},
]};
