// Addresses of the drawn HR workspace screens (plain words, never screen codes). Presentation only: every page asks the HR service again.
import type {Role} from "./catalogue";

export const HR_PATH={
 home:"/workforce/hr/work",
 waiting:"/workforce/hr/waiting",
 reports:"/workforce/hr/reports",
 staff:"/workforce/hr/staff",
 /** Staff account requests of the administrator; the address is also in the notification the identity service sends. */
 accounts:"/workforce/hr/accounts",
 account:(id:string)=>`/workforce/hr/accounts/${encodeURIComponent(id)}`,
 area:(id:string)=>`/workforce/hr/area/${id}`,
 list:(key:string)=>`/workforce/hr/list/${key}`,
 record:(key:string,id:string)=>`/workforce/hr/list/${key}/${encodeURIComponent(id)}`,
 file:(id:string,tab?:string)=>`/workforce/hr/staff/${encodeURIComponent(id)}${tab&&tab!=="overview"?`?tab=${tab}`:""}`
} as const;

/** The role menu profile chosen by the shell (role-nav.json) to the drawn role. A profile that holds both officer and manager is told apart by permission, in persona(). */
const BY_PROFILE:Record<string,Role>={R31:"officer",R31R:"head",R58:"self",R32:"payroll",R38:"director",R38A:"director"};
export type Granted={staffManage?:boolean|null;staffApprove?:boolean|null;payrollPrepare?:boolean|null;rosterManage?:boolean|null;exposureTreat?:boolean|null};
export function personaOf(profile:string|null|undefined,can:Granted):Role{
 const base=profile?BY_PROFILE[profile]:undefined;
 if(base==="officer")return can.staffApprove?"manager":"officer";
 if(base)return base;
 if(can.staffApprove)return "manager";
 if(can.staffManage)return "officer";
 if(can.payrollPrepare)return "payroll";
 if(can.rosterManage)return "head";
 // The medical director treats blood exposure reports when the hospital chose that job: shown as the drawn health service.
 if(can.exposureTreat)return "health";
 return "self";
}
