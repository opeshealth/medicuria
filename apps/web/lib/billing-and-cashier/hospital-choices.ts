/** Small choices of the hospital that several billing pages follow: the ages of debts and the shortest transaction number. */
type Row={[k:string]:unknown};
/** The upper limits as days: whole numbers, each larger than the one before; anything else means the service did not send them. */
const limitsOf=(x:unknown):number[]=>Array.isArray(x)&&x.length>0&&x.every((n,i)=>Number.isInteger(n)&&n>0&&(i===0||n>(x[i-1] as number)))?x as number[]:[];
/** "0–30 days", "31–60 days", "Over 90 days", for whatever limits the hospital chose; `first` is 1 where a debt that is not due yet stands apart. */
export function ageLabels(limits:number[],french:boolean,first=0):string[]{
 return [...limits.map((n,i)=>`${i===0?first:limits[i-1]+1}–${n} ${french?"jours":"days"}`),french?`Plus de ${limits[limits.length-1]} jours`:`Over ${limits[limits.length-1]} days`];
}
/** The ages of an answer of ledger/aging. A service that does not send the hospital's own bands yet has the first ones: 30, 60 and 90 days. */
export function agesOf(answer:Row|null|undefined,french:boolean):string[]{const own=limitsOf(answer?.ageLimits);return ageLabels(own.length?own:[30,60,90],french);}
/** What is owed in each of those ages, in the same order; null while the answer has no such part. */
export function owedByAge(answer:Row|null|undefined,part:"patientSummary"|"insurerSummary"|"counterSaleSummary"):number[]|null{
 const sum=answer?.[part] as Row|undefined;if(!sum)return null;
 const own=limitsOf(answer?.ageLimits);
 return (own.length&&Array.isArray(sum.byAge)?sum.byAge:[sum.d0_30,sum.d31_60,sum.d61_90,sum.d90p]).map(n=>Number(n??0));
}
/** The shortest transaction number the hospital accepts; 6 while the setting cannot be read. */
export function shortestReference(settings:Row[]|undefined):number{
 const n=Number(settings?.find(x=>x.key==="transaction_number_min_length")?.value);return Number.isInteger(n)&&n>=1&&n<=40?n:6;
}
