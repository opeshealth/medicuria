/** A wait in words that fit a drawn list cell: minutes, then hours and minutes, then days and hours (18438 min reads "12 d 19 h"). */
export function waitText(minutes:number,lang:"en"|"fr"):string{
 const m=Math.max(0,Math.round(minutes));
 if(m<60)return `${m} min`;
 const d=Math.floor(m/1440),h=Math.floor((m%1440)/60),r=m%60;
 if(d>0)return lang==="fr"?`${d} j ${h} h`:`${d} d ${h} h`;
 return lang==="fr"?`${h} h ${String(r).padStart(2,"0")}`:`${h} h ${r} min`;
}
