/**
 * Register: locations (Locations). New location makes a draft of the hospital structure. Rooms noted with the older form live only in this list and
 * keep their own steps (with-steps.ts).
 */
import {screenPath} from "../../../app-shell/workforce-routes.mjs";
import {facilityInstant,facilityToday} from "../../../facility-profile";
import {optionCode} from "../model.ts";
import {s,why5,type Binding} from "./shared";
import {approve,badCode,close,draft,reopen} from "./structure-steps";
import {departmentWord,hierarchyRead,nodeRow,FACILITY_WHY,IMPACT,type Node} from "./facility-reads";

const PLACE=/ROOM|WARD|LOCATION|BED|COUNTER|THEATRE|THEATER|STORE|CLINIC|BAY|UNIT/i;

export const LOCATIONS:Binding={
 read:async()=>{const r=await hierarchyRead();if(!r.ok)return r;const all=r.items as Node[];
  return {ok:true,items:all.filter(n=>PLACE.test(n.areaKind||n.recordType)).map(n=>({...n,_all:all}))};},
 map:(r,ctx)=>{const n=r as unknown as Node,x=nodeRow(n,(r._all as Node[])||[],ctx);
  return {...x,v:{...x.v,parent:x.v.parentDept||departmentWord(n.departmentRef,ctx.lang)},
   links:[{label:ctx.lang==="fr"?"Ouvrir la publication":"Open the publication page",href:screenPath("M29-S04")}]};},
 why:FACILITY_WHY,
 create:{add:[IMPACT],check:v=>badCode(s(v.code).trim()),
  run:async v=>{const from=facilityInstant(s(v.from),"00:00");if(!from)return {ok:false,code:"no_time_zone"};
   return draft("CONFIGURATION",{title:v.name,locationRef:v.code,departmentRef:optionCode(s(v.parent)),areaKind:optionCode(s(v.type)),effectiveAt:from,
    schemaVersion:"1",changeImpact:v.impact});}},
 acts:{use:approve,back:reopen,
  /* The service closes a place at once, so a later last day is refused and never silently ignored. */
  retire:{...close,check:(v,ctx)=>s(v.at)>facilityToday()?"closes_today":why5(v)??close.check?.(v,ctx)??null}}
};
