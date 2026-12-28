/**
 * The two numbers of a worker, under two names. The staff ID is the one people sign in with; the older staff number stands in only for somebody who has none.
 * An answer that says nothing about the staff ID (signInId is missing) carries the payroll number, and it is called so.
 */
export type Numbered={staffNumber?:string|null;/** The staff ID; null: the person has none. */signInId?:string|null};
const STAFF_ID={en:"Staff ID",fr:"Matricule"} as const,PAYROLL={en:"Staff number (payroll)",fr:"Numéro de paie"} as const;
export const shownNumber=(x:Numbered):string=>x.signInId??x.staffNumber??"";
/** What the number of one person, or the column of a list, is called. */
export const numberName=(x:Numbered|readonly Numbered[],lang:"en"|"fr"):string=>{const all=Array.isArray(x)?x as readonly Numbered[]:[x as Numbered];return (all.length&&all.every(r=>r.signInId!==undefined)?STAFF_ID:PAYROLL)[lang];};
