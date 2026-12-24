/** The days in the From and To boxes of the laboratory Reports page. Pure, so it is unit tested. Days are the hospital's own, "YYYY-MM-DD". */
export type ReportRange={from:string;to:string;sec:string};
export const NO_RANGE:ReportRange={from:"",to:"",sec:""};
/** The days a period button covers, as the laboratory service counts them: the week starts on Monday, the month on the 1st; both end today. */
export function periodDays(period:"today"|"week"|"month",today:string):{from:string;to:string}{
 if(period==="month")return {from:today.slice(0,8)+"01",to:today};
 if(period==="week"){const d=new Date(today+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return {from:d.toISOString().slice(0,10),to:today};}
 return {from:today,to:today};
}
/** One box changed: the other keeps the day it shows. An emptied box gives the page back to the period button; the first day never passes the last. */
export function changeDay(range:ReportRange,shown:{from:string;to:string},box:"from"|"to",day:string):ReportRange{
 if(!day)return NO_RANGE;
 const next={...range,from:shown.from,to:shown.to,[box]:day};
 if(next.from>next.to)next[box==="from"?"to":"from"]=day;
 return next;
}
