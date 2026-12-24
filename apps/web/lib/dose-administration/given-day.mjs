/**
 * The day a dose was given, when the nurse has typed only the time: the hospital day on which that time lies nearest to the due time, never in the future.
 * A dose due yesterday at 08:00, given at 08:05 and typed in today, was given yesterday; one due at 23:50 and given at 00:05 was given the day after.
 * The nurse sees the full date and can change it. dayOf and instantAt work on the hospital's clock (lib/facility-profile).
 */
export function givenDay(hhmm,due,now,today,dayOf,instantAt){
 const at=Date.parse(due??"");
 if(!/^\d{2}:\d{2}$/.test(hhmm)||!Number.isFinite(at))return today;
 const middle=Date.parse((dayOf(at)??today)+"T12:00:00Z");
 let best=today,distance=Infinity;
 for(const step of [-1,0,1]){
  const day=new Date(middle+step*86400000).toISOString().slice(0,10),moment=Date.parse(instantAt(day,hhmm)??"");
  if(Number.isFinite(moment)&&moment<=now&&Math.abs(moment-at)<distance){best=day;distance=Math.abs(moment-at);}
 }
 return best;
}
