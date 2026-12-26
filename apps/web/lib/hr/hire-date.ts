// A hire date can be "not known yet" (HR service V1542): files loaded together carry the loading day. Until Human Resources enter the true date,
// nothing is counted from it and no certificate names it. A service that does not say (hireDateKnown missing) is read as before: known.
export type HireDated={hireDate:string;hireDateKnown?:boolean};
export const hireDateKnown=(x:HireDated)=>x.hireDateKnown!==false;
export const toConfirm=(fr:boolean)=>fr?"Date d’embauche à confirmer":"Hire date to confirm";
/** The date as the screen writes it, or the words that say it is not known. */
export const hireDateText=(x:HireDated,fr:boolean,show:(day:string)=>string)=>hireDateKnown(x)?show(x.hireDate):toConfirm(fr);
/** Completed years from the hire date to a day; null while the hire date is not known. */
export function yearsOfService(x:HireDated,day:string):number|null{
 if(!hireDateKnown(x))return null;
 const years=Number(day.slice(0,4))-Number(x.hireDate.slice(0,4))-(day.slice(5)<x.hireDate.slice(5)?1:0);
 return Math.max(0,years);
}
/** A leave figure: null is "not counted because the hire date is not known", never 0.
 *  The service sends four decimals ("10.5000"); the zeros say nothing to a reader. */
export const leaveFigure=(figure:string|null|undefined,fr:boolean)=>figure===null?toConfirm(fr):figure===undefined?"—":String(figure).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"").replace(".",fr?",":".");
/** Why a certificate or an attestation is not printed; null when it may be. */
export const certificateRefusal=(x:HireDated,fr:boolean)=>hireDateKnown(x)?null:fr
 ?"Ce document indique la date d’embauche, qui n’est pas encore connue. Les Ressources humaines la saisissent dans Registre du personnel, « Dates d’embauche à confirmer »."
 :"This document states the hire date, which is not known yet. Human Resources enter it in Staff register, “Hire dates to confirm”.";
/** The lines ready to be sent: a complete day, not in the future. */
export const datesToSend=<T extends {id:string}>(people:readonly T[],dates:ReadonlyMap<string,string>,today:string)=>
 people.filter(p=>{const d=dates.get(p.id)??"";return /^\d{4}-\d{2}-\d{2}$/.test(d)&&d>="1900-01-01"&&d<=today;});
