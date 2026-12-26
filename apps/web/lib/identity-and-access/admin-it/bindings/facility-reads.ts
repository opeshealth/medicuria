/**
 * What the four hospital structure registers share (facility, locations, services, publications): the two reads and the row of one place.
 */
import type {Bi,FieldDef} from "../spec-types.ts";
import {remember} from "./structure-steps";
import {L2,optionCode,type Lang} from "../model.ts";
import {SPEC} from "../spec.ts";
import {titleIn} from "../../../service-names";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {row,stateOf,dateOnly,type Ctx,type ReadResult,type Kind} from "./shared";
import {opsRead} from "./operations-calls";

export type Node={id:string;key:string;recordType:string;status:string;title:string;parentKey:string|null;departmentRef:string;effectiveAt:string;version:number;
 /** Kept since 24 December 2026; an older service does not send them. */
 owner?:string|null;areaKind?:string|null};
export type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,unknown>};
export const FACILITY_WHY:Bi=["The administrator prepares the draft; another person, normally the hospital director, puts it in force.",
 "L’administrateur prépare le brouillon ; une autre personne, en principe le directeur de l’hôpital, le met en vigueur."];
/** Asked on every draft: the person who approves reads what it changes, and the service puts nothing in force without it. */
export const IMPACT:FieldDef={k:"impact",en:"What this changes for the hospital",fr:"Ce que cela change pour l’hôpital",type:"area",opts:"",req:true};
/** A drawn choice kept by its English half ("Ward"), or whole by the older form ("Ward|Service"), is shown in the reader's language; any other word stays as it is. */
export const drawnWord=(opts:string,v:string,lang:Lang)=>{const o=opts.split(";").find(x=>optionCode(x)===v||x===v);return o?L2(o,lang):v;};
const optsOf=(page:string,k:string)=>SPEC.screens[page].f.find(f=>f.k===k)?.opts??"";
export const departmentWord=(v:string,lang:Lang)=>drawnWord(optsOf("services","dept"),v,lang);
const kind=(n:Node,page:string,k:string,lang:Lang)=>n.areaKind?drawnWord(optsOf(page,k),n.areaKind,lang):word(lang,n.recordType);
/** A published place is one that is in use; one that was only checked is not in use yet, so its next step is still "Put into use". */
const placeState=(st:string)=>({PUBLISHED:"ACTIVE",SERVICE_PUBLISHED:"ACTIVE",REVIEWED:"DRAFT",SERVICE_REVIEWED:"DRAFT"} as Record<string,string>)[st]??stateOf(st);
export const nodeRow=(n:Node,all:Node[],ctx:Ctx)=>{
 const parent=all.find(x=>x.key===n.parentKey);const dept=all.find(x=>x.key===n.departmentRef||x.id===n.departmentRef);
 return row(n.id,placeState(n.status),{name:titleIn(n.title,ctx.lang),kind:kind(n,"facility","kind",ctx.lang),parent:titleIn(parent?.title??"",ctx.lang),owner:n.owner??"",
   code:n.key,parentDept:titleIn(dept?.title??"",ctx.lang),type:kind(n,"locations","type",ctx.lang),from:dateOnly(n.effectiveAt,ctx.lang)},
  {title:titleIn(n.title,ctx.lang),at:n.effectiveAt});
};
export const hierarchyRead=async():Promise<ReadResult>=>{const r=await opsRead<{nodes:Node[]}>("M29/hierarchy");if(!r.ok)return r;
 for(const n of r.data.nodes)remember(n.id,{status:n.status,recordType:n.recordType,version:n.version,key:n.key});
 return {ok:true,items:r.data.nodes};};
export const itemState=(st:string)=>({DRAFT:"DRAFT",SERVICE_DRAFT:"DRAFT",REVIEWED:"SUBMITTED",SERVICE_REVIEWED:"SUBMITTED",PUBLISHED:"PUBLISHED",
  SERVICE_PUBLISHED:"PUBLISHED",SUPERSEDED:"RETIRED"} as Record<string,string>)[st]??stateOf(st);
export const itemsRead=async():Promise<{ok:true;items:Item[]}|{ok:false;kind:Kind;code:string}>=>{
 const r=await opsRead<Item[]>("M29/items?limit=100");return r.ok?{ok:true,items:r.data}:r;};
