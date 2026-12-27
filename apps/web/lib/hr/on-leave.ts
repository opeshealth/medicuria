/**
 * Who is on approved leave today although a published roster names them: leave approved after the roster was published leaves the shift standing.
 * The answer is Human Resources' own (GET rosters/shifts, state ON_LEAVE), the same words as the director's and the reception's lists, never worked out here.
 * One read for each department and hospital day on which such a shift began; a shift that already says it itself (onLeave) needs no read.
 * A department that may not be read, or did not answer, changes nothing: its shifts stay as the roster has them.
 */
import {facilityDay} from "../facility-format.ts";
export type LeaveShift={id:string;staffId?:string|null;startsAt?:string|null;endsAt?:string|null;onLeave?:boolean|null};
type Rostered={/** Code of the department of the roster. */unit:string;shifts:readonly LeaveShift[]};
/** Reads the shifts of one department on one day; null when it was refused or did not answer. */
export type ReadUnitDay=(unit:string,day:string)=>Promise<unknown>;

/** The hospital days of a shift that touches today, by its first day; null for any other shift. */
function firstDay(s:LeaveShift,today:string,zone:string|null):string|null{
 const from=Date.parse(s.startsAt??""),until=Date.parse(s.endsAt??"");
 if(!Number.isFinite(from))return null;
 const first=facilityDay(from,zone),last=Number.isFinite(until)&&until>from?facilityDay(until-1,zone):first;
 return first<=today&&today<=last?first:null;
}
/** The ids of the shifts whose person is on approved leave. */
export async function shiftsOnLeave(rosters:readonly Rostered[],today:string,zone:string|null,read:ReadUnitDay):Promise<Set<string>>{
 const away=new Set<string>(),asked=new Map<string,[string,string]>();
 for(const r of rosters)for(const s of r.shifts){
  if(typeof s.onLeave==="boolean"){if(s.onLeave)away.add(s.id);continue;}
  const day=s.staffId&&r.unit?firstDay(s,today,zone):null;
  if(day)asked.set(r.unit+"|"+day,[r.unit,day]);
 }
 await Promise.all([...asked.values()].map(async([unit,day])=>{
  const answer=await read(unit,day).catch(()=>null) as {items?:unknown}|null;
  if(!Array.isArray(answer?.items))return;
  for(const x of answer.items as ({shiftId?:unknown;state?:unknown}|null)[])if(x?.state==="ON_LEAVE"&&typeof x.shiftId==="string")away.add(x.shiftId);
 }));
 return away;
}
export const ON_LEAVE={en:"On leave",fr:"En congé"} as const;
