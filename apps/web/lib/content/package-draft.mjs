/**
 * A new version of the prescribing rule package starts from the version in force, so that no rule is lost. These functions only fill in the form of
 * the package page: a person reads the draft, and the service validates it and asks for the two approvals as before. Nothing is published here.
 */
import {USUAL_ROUTE_GROUPS,usualCodeRefs} from "./usual-lists.mjs";
const LIMIT=400_000;
/** The rule package in force to start from: the one asked for by its key, or the only one. "choose" when there are several and none is asked for. */
export function packageInForce(activations,key){
 const all=(Array.isArray(activations)?activations:[]).filter(a=>a?.subjectType==="RULE_PACKAGE"&&a.status==="ACTIVE");
 const own=all.find(a=>a.subjectKey===key);
 if(own)return own;
 return all.length===1?all[0]:all.length?"choose":null;
}
/** Readable text, or the short form when the readable one would be longer than the page accepts. */
const text=value=>{const long=JSON.stringify(value,null,1);return long.length>LIMIT?JSON.stringify(value):long;};
/** The form filled in with the whole version: every rule, condition, code, route group, test case and code system, whatever its fields are called. */
export function draftFrom(version){
 return {key:version.packageKey,source:version.sourceAttribution,def:text(version.definition),
  golden:text((version.goldenCases??[]).map(g=>({name:g.caseName,facts:g.facts,expected:g.expected}))),deps:(version.dependsOn??[]).map(d=>d.key).join("\n")};
}
/**
 * The definition with the usual units, routes, times and route groups it lacks. What is in it stays as it is and in its place. A route group is left out when its
 * name is already a route of this package, or a part of another group: the clinical service refuses a package in which a group stands inside a group.
 */
export function withUsual(definition,systems,published){
 const usual=usualCodeRefs(systems,published),own=Array.isArray(definition.codeRefs)?definition.codeRefs:[],refs=[...own];
 for(const x of usual.codeRefs)if(!own.some(o=>o?.kind===x.kind&&o.system===x.system&&o.code===x.code))refs.push(x);
 const groups={...(definition.routeGroups??{})},routes=new Set(refs.filter(r=>r?.kind==="ROUTE").map(r=>r.code)),inside=new Set(Object.values(groups).flat());
 for(const [name,codes] of Object.entries(USUAL_ROUTE_GROUPS))
  if(!(name in groups)&&!routes.has(name)&&!inside.has(name)&&codes.some(c=>routes.has(c))&&!codes.some(c=>c in groups))groups[name]=[...codes];
 return {definition:{...definition,codeRefs:refs,...(Object.keys(groups).length?{routeGroups:groups}:{})},dependsOn:usual.dependsOn,missing:usual.missing,added:refs.length-own.length};
}
/** The routes a doctor can choose for a medicine whose line in the hospital's list names this route; the same answer as MedicationRoutes.choices. */
export function routesFor(definition,entryRoute){
 const allowed=definition?.routeGroups?.[entryRoute]??[entryRoute];
 return (Array.isArray(definition?.codeRefs)?definition.codeRefs:[]).filter(r=>r?.kind==="ROUTE"&&allowed.includes(r.code)).map(r=>r.code);
}
/**
 * What the version in force has and this draft lacks: rules by their id, codes, and route groups with the routes that are gone. A rule that is left out
 * stops warning on the day the draft is put in force, and nothing else says so. null when nothing is missing.
 */
export function leftOut(inForce,draft){
 const all=(d,k)=>Array.isArray(d?.[k])?d[k]:[],same=c=>[c?.kind,c?.system,c?.code].join("|");
 const ids=new Set(all(draft,"rules").map(r=>r?.id)),codes=new Set(all(draft,"codeRefs").map(same)),now=draft?.routeGroups??{};
 const rules=all(inForce,"rules").map(r=>r?.id).filter(id=>id&&!ids.has(id)),gone=all(inForce,"codeRefs").filter(c=>!codes.has(same(c))).map(c=>({kind:String(c?.kind??""),code:String(c?.code??"")}));
 const groups=Object.entries(inForce?.routeGroups??{}).map(([name,routes])=>({name,whole:!(name in now),routes:(Array.isArray(routes)?routes:[]).filter(r=>!(Array.isArray(now[name])?now[name]:[]).includes(r))}))
  .filter(g=>g.whole||g.routes.length);
 return rules.length||gone.length||groups.length?{rules,codes:gone,groups}:null;
}
/**
 * Compares a draft with the version of the same package in force. call: the content client. "unread": the version in force could not be read, so nothing is
 * known; null: nothing is left out, or no version of this package is in force.
 */
export async function againstForce(call,key,definition){
 const active=await call("GET","activations/active");
 if(!active.ok||!Array.isArray(active.data?.items))return "unread";
 const found=active.data.items.find(a=>a?.subjectType==="RULE_PACKAGE"&&a.status==="ACTIVE"&&a.subjectKey===key);
 if(!found)return null;
 const version=await call("GET","packages/"+found.subjectId);
 if(!version.ok||!version.data?.definition)return "unread";
 const left=leftOut(version.data.definition,definition);
 return left&&{...left,version:version.data.versionNo};
}
const DAY=86_400_000;
/** The day an approval given now for so many days ends; null for a number that cannot be used. */
export const endOf=(days,now=Date.now())=>Number.isInteger(days)&&days>0&&days<=3650?new Date(now+days*DAY).toISOString():null;
/** When the rules stop being usable: the first of the approvals that still count to end. null without one. */
export function approvedUntil(approvals){
 const ends=(Array.isArray(approvals)?approvals:[]).filter(a=>a?.decision==="APPROVE"&&!a.revokedAt&&a.expiresAt).map(a=>a.expiresAt);
 return ends.sort((a,b)=>Date.parse(a)-Date.parse(b))[0]??null;
}
