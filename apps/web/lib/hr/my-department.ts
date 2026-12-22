/** "My department": the page of the head and the assistant of any department. Pure functions over what the HR service answers; nothing here grants a right. */
export type MyDepartment={id:string;code:string;name:string;role:"HEAD"|"ASSISTANT"|"MEMBER";actingHead:boolean;headAway:boolean;
 head:{id:string;name:string|null}|null;assistant:{id:string;name:string|null}|null;canPrepareRoster:boolean;canDecideSwaps:boolean};
export type MyDepartments={items:MyDepartment[];canApproveRosters:boolean};
export const MY_DEPARTMENT_PATH="/workforce/hr/area/my-department";

/** The departments this person heads or assists: the only ones the page and the menu item are for. */
export const ledDepartments=(d:MyDepartments|null|undefined):MyDepartment[]=>(d?.items??[]).filter(x=>x.role==="HEAD"||x.role==="ASSISTANT");

export type RosterRow={id:string;departmentId:string;periodStart:string;periodEnd:string;revision:number;status:string;reviewNote:string|null;version:number};
/** The roster that counts for a week: the newest revision that covers any day of it. A replaced copy is never the one shown. */
export function rosterOfWeek(rows:RosterRow[],departmentId:string,week:string[]):RosterRow|null{
 const from=week[0],to=week[week.length-1];
 if(!from||!to)return null;
 return rows.filter(r=>r.departmentId===departmentId&&r.status!=="SUPERSEDED"&&r.periodStart<=to&&r.periodEnd>=from)
  .sort((a,b)=>b.revision-a.revision||b.periodStart.localeCompare(a.periodStart))[0]??null;
}

export type ShiftRow={id:string;templateCode:string;startsAt:string;endsAt:string;staffId:string|null;familyName:string|null;staffNumber:string|null;overtime:boolean};
export type Person={id:string;name:string;sub:string};
export type WeekLine={key:string;person:Person|null;days:ShiftRow[][]};
/** One line per member of staff with the shifts of each day, then one line for the shifts nobody has yet. */
export function weekLines(people:Person[],shifts:ShiftRow[],week:string[],dayOf:(iso:string)=>string|null):WeekLine[]{
 const cells=(own:ShiftRow[])=>week.map(d=>own.filter(s=>dayOf(s.startsAt)===d));
 const known=new Set(people.map(p=>p.id));
 const guests=new Map<string,Person>();
 for(const s of shifts)if(s.staffId&&!known.has(s.staffId))guests.set(s.staffId,{id:s.staffId,name:s.familyName??"—",sub:s.staffNumber??""});
 const lines:WeekLine[]=[...people,...guests.values()].map(p=>({key:p.id,person:p,days:cells(shifts.filter(s=>s.staffId===p.id))}));
 const open=shifts.filter(s=>!s.staffId);
 if(open.length)lines.push({key:"vacant",person:null,days:cells(open)});
 return lines;
}
/** Days of the week the roster covers: a shift can only be added on these. */
export const rosterDays=(r:{periodStart:string;periodEnd:string},week:string[])=>week.filter(d=>d>=r.periodStart&&d<=r.periodEnd);
