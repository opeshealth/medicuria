/**
 * The next time the theatre lists start, as the text of a date and time field in the hospital's time ("2026-12-28T07:30").
 * `now` is the hospital's own time in the same form; `minutes` is the setting theatre_list_start_minutes (minutes after midnight).
 */
export function nextListStart(now:string,minutes:number):string{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(now)||!Number.isInteger(minutes)||minutes<0||minutes>1439)return "";
 const two=(n:number)=>String(n).padStart(2,"0"),clock="T"+two(Math.floor(minutes/60))+":"+two(minutes%60),today=now.slice(0,10)+clock;
 if(today>now.slice(0,16))return today;
 const day=new Date(now.slice(0,10)+"T00:00:00Z");day.setUTCDate(day.getUTCDate()+1);
 return day.toISOString().slice(0,10)+clock;
}
