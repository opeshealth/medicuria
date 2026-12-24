/**
 * The latest vital signs of a stay in one line. Three different answers: the values, "—" when none is recorded, and words when a read failed.
 * reads, in this order: systolic, diastolic, heart rate, temperature, oxygen; each is {ok:false} (not read) or {ok:true,v:value or null,u:unit}.
 */
export function vitalsLine(reads,lang){
 const fr=lang==="fr",[sys,dia,hr,temp,spo2]=reads,has=r=>!!r?.ok&&r.v!=null,parts=[];
 // A half blood pressure whose other half was not read shows a question mark, never a value alone as if it were complete.
 if(has(sys)||has(dia))parts.push((fr?"TA ":"BP ")+(has(sys)?sys.v:"?")+(has(dia)?"/"+dia.v:dia?.ok?"":"/?")+" "+(has(sys)?sys.u:dia.u));
 if(has(hr))parts.push((fr?"FC ":"HR ")+hr.v+" "+hr.u);
 if(has(temp))parts.push("T "+temp.v+" "+temp.u);
 if(has(spo2))parts.push("SpO₂ "+spo2.v+spo2.u);
 const failed=reads.filter(r=>!r?.ok).length;
 if(failed===reads.length)return fr?"Lecture impossible":"Could not be read";
 if(failed)return parts.length?parts.join(" · ")+(fr?" · certaines n’ont pas pu être lues":" · some could not be read"):fr?"Certaines n’ont pas pu être lues":"Some could not be read";
 return parts.length?parts.join(" · "):"—";
}
