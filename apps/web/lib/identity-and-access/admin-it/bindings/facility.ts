/**
 * Register: facility (Facility hierarchy). Add makes a draft of the hospital structure; Put into use, Close and Reopen are its real steps.
 */
import {optionCode} from "../model.ts";
import {SPEC} from "../spec.ts";
import {titleIn} from "../../../service-names";
import {s,type Binding} from "./shared";
import {choices} from "./choices";
import {approve,badCode,close,codeFrom,draft,reopen} from "./structure-steps";
import {hierarchyRead,nodeRow,FACILITY_WHY,IMPACT,type Node} from "./facility-reads";

let parents=choices([]);

export const FACILITY:Binding={
 read:async()=>{const r=await hierarchyRead();if(!r.ok)return r;const all=r.items as Node[];return {ok:true,items:all.map(n=>({...n,_all:all}))};},
 map:(r,ctx)=>nodeRow(r as unknown as Node,(r._all as Node[])||[],ctx),
 why:FACILITY_WHY,
 create:{
  /* "Belongs to" is chosen from the places that exist, so the new one really hangs under it. */
  load:async()=>{const r=await hierarchyRead();if(!r.ok)return {code:"list_not_read"};
   parents=choices((r.items as Node[]).map(n=>({id:n.key,en:titleIn(n.title,"en"),fr:titleIn(n.title,"fr"),also:n.key})));
   return {fields:[...SPEC.screens.facility.f.map(f=>f.k==="parent"?{...f,type:"select" as const,opts:parents.opts}:f),IMPACT]};},
  check:v=>badCode(codeFrom(v.name)),
  run:async v=>draft("CONFIGURATION",{title:v.name,locationRef:codeFrom(v.name),parentRef:parents.idOf(v.parent),owner:v.owner,areaKind:optionCode(s(v.kind)),
   schemaVersion:"1",changeImpact:v.impact})},
 acts:{use:approve,retire:close,back:reopen}
};
