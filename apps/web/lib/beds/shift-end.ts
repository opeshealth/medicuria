// When the shift that runs now ends, from the hospital's own list of shifts (Human Resources, shift templates).
export type ShiftTemplate={startTime:string;durationMinutes:number;retired?:boolean};
const DAY=1440;
/** Minutes until the running shift ends; null when no shift of the list runs now or the clock is not known. `clock`: "HH:MM" at the hospital.
 * Where several run, the one that started last is the current one; of two that started together, the shorter. */
export function minutesToShiftEnd(list:readonly ShiftTemplate[],clock:string):number|null{
 const minutes=(v:unknown)=>{const m=/^([01]\d|2[0-3]):([0-5]\d)/.exec(typeof v==="string"?v:"");return m?Number(m[1])*60+Number(m[2]):null;};
 const now=minutes(clock);
 if(now===null)return null;
 const running=list.flatMap(x=>{
  const start=minutes(x?.startTime),long=x?.durationMinutes;
  if(start===null||x.retired===true||!Number.isInteger(long)||long<1||long>DAY)return [];
  const gone=(now-start+DAY)%DAY;
  return gone<long?[{gone,left:long-gone}]:[];
 }).sort((a,b)=>a.gone-b.gone||a.left-b.left);
 return running[0]?.left??null;
}
