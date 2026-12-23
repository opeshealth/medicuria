/** Which doses of the hospital's vaccine calendar a child still needs (V1300). Pure: the calendar and the doses come from the maternity service, nothing is assumed here. */
import type {CalendarDose,ChildVaccine} from "./client.ts";
export type DoseToGive=CalendarDose&{/** The day the dose is due (YYYY-MM-DD); null when the birth date is not known. */dueOn:string|null;late:boolean};
/** The vaccines noted in the newborn care, as the calendar dose they stand for. */
const AT_BIRTH:Record<string,(d:CalendarDose)=>boolean>={
 BCG:d=>d.vaccine==="BCG"&&d.doseNumber<=1,
 POLIO_0:d=>d.doseNumber===0&&/POLIO|OPV|VPO/.test(d.vaccine),
 HEPATITIS_B:d=>d.doseNumber===0&&/HEP/.test(d.vaccine)};
export const addDays=(day:string,n:number)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function dosesToGive(calendar:readonly CalendarDose[],given:readonly Pick<ChildVaccine,"vaccine"|"doseNumber"|"errorReason">[],atBirth:readonly {care:string}[],birthDate:string|null,today:string):DoseToGive[]{
 return calendar.filter(d=>!given.some(g=>!g.errorReason&&g.vaccine===d.vaccine&&g.doseNumber===d.doseNumber)&&!atBirth.some(b=>AT_BIRTH[b.care]?.(d)))
  .map(d=>{const dueOn=birthDate?addDays(birthDate,d.dueAgeDays):null;return {...d,dueOn,late:dueOn!==null&&dueOn<today};});
}
