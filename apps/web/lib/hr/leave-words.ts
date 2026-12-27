/** The kinds of leave in English and French, by the code of the hospital's leave type. No other import: the printed lists and the director's requests share it. */
const LEAVE:Record<string,readonly [string,string]>={AL:["Annual leave","Congé annuel"],ANNUAL:["Annual leave","Congé annuel"],SICK:["Sick leave","Congé maladie"],MAT:["Maternity leave","Congé de maternité"],MATERNITY:["Maternity leave","Congé de maternité"],
 PAT:["Paternity leave","Congé de paternité"],PATERNITY:["Paternity leave","Congé de paternité"],FAM:["Family event","Événement familial"],FAMILY:["Family event","Événement familial"],UNPAID:["Unpaid leave","Congé sans solde"],
 STUDY:["Study leave","Congé de formation"],EXAM:["Examination leave","Congé d’examen"],COURT:["Court or civic duty","Devoir civique ou tribunal"],UNION:["Staff delegate duty","Mandat de délégué"],ACC:["Work accident leave","Congé d’accident de travail"]};
/** The hospital's own leave types keep the hospital's own wording. */
export const leaveWords=(code:string,lang:"en"|"fr"):string=>{const k=code.toUpperCase().replace(/^(?:SYN|DEMO)[_-]/,"").replace(/[_-]LEAVE$/,"");return LEAVE[k]?.[lang==="fr"?1:0]??code.charAt(0).toUpperCase()+code.slice(1).toLowerCase().replace(/[_-]+/g," ");};
export const knownLeave=(code:string):boolean=>Object.hasOwn(LEAVE,code.toUpperCase().replace(/^(?:SYN|DEMO)[_-]/,"").replace(/[_-]LEAVE$/,""));
