// Typed dates and times in the hospital's format (M29 facility profile). Pure, so it is unit tested without a browser.
// The services always receive the same values as before: "YYYY-MM-DD", "YYYY-MM-DDTHH:MM" with a time, or "HH:MM" for a time alone.
export type DateInputFormat={dateFormat?:string|null;timeFormat?:string|null};
export type DateInputKind="date"|"datetime-local"|"time";
type Order="DMY"|"MDY"|"YMD";
const order=(f:DateInputFormat):Order=>f.dateFormat==="MM/DD/YYYY"?"MDY":f.dateFormat==="YYYY-MM-DD"?"YMD":"DMY";
const two=(n:number|string)=>String(n).padStart(2,"0");
const arrange=(o:Order,y:string,m:string,d:string)=>o==="YMD"?y+"-"+m+"-"+d:o==="MDY"?m+"/"+d+"/"+y:d+"/"+m+"/"+y;
const ISO=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;
const CLOCK=/^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;
const half=(f:DateInputFormat)=>f.timeFormat==="12H";
const clockText=(hh:string,mm:string,ss:string|undefined,f:DateInputFormat)=>{
 const h=Number(hh),rest=":"+mm+(ss&&ss!=="00"?":"+ss:"");
 return half(f)?(h%12||12)+rest+(h<12?" AM":" PM"):hh+rest;
};
/** A typed time as "HH:MM", or null. `sure` refuses 2:05 without AM or PM where the hospital writes twelve hours: it could be either. */
function readClock(text:string,sure:boolean):string|null{
 const t=/^,?\s*(\d{1,2})\s*[:h.]\s*(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([ap]m)?$/i.exec(text);
 if(!t)return null;
 let hour=Number(t[1]);
 if(t[4]){if(hour<1||hour>12)return null;hour=hour%12+(t[4].toLowerCase()==="pm"?12:0);}
 else if(sure&&hour>0&&hour<13)return null;
 if(hour>23||Number(t[2])>59||Number(t[3]??0)>59)return null;
 return two(hour)+":"+t[2]+(t[3]&&t[3]!=="00"?":"+t[3]:"");
}

/** The stored value ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM") as the hospital writes it. Empty for anything that is not one. */
export function dateInputText(value:unknown,kind:DateInputKind,f:DateInputFormat):string{
 if(kind==="time"){const c=CLOCK.exec(String(value??""));return c?clockText(c[1],c[2],c[3],f):"";}
 const m=ISO.exec(String(value??""));
 if(!m)return "";
 const date=arrange(order(f),m[1],m[2],m[3]);
 if(kind==="date"||m[4]===undefined)return date;
 return date+" "+clockText(m[4],m[5],m[6],f);
}
/** What was typed as the stored value: null when it is not (yet) a real date. Any of / . - or a space may separate the parts, or nothing at all
 * (22122026). A value already in the stored form is accepted as it is, so pasting one works. */
export function readDateInput(text:string,kind:DateInputKind,f:DateInputFormat):string|null{
 const raw=text.trim();
 if(kind==="time")return readClock(raw,half(f));
 const stored=ISO.exec(raw);
 let y:string,m:string,d:string,rest:string;
 if(stored){[y,m,d]=[stored[1],stored[2],stored[3]];rest=raw.slice(11);}
 else{
  const o=order(f);
  const p=o==="YMD"?/^(\d{4})[\s/.-]?(\d{1,2})[\s/.-]?(\d{1,2})(?!\d)(.*)$/.exec(raw):/^(\d{1,2})[\s/.-](\d{1,2})[\s/.-](\d{4})(?!\d)(.*)$/.exec(raw)??/^(\d{2})(\d{2})(\d{4})(?!\d)(.*)$/.exec(raw);
  if(!p)return null;
  [y,m,d]=o==="YMD"?[p[1],p[2],p[3]]:o==="MDY"?[p[3],p[1],p[2]]:[p[3],p[2],p[1]];
  rest=p[4];
 }
 const at=new Date(Date.UTC(Number(y),Number(m)-1,Number(d)));
 if(Number(y)<1000||at.getUTCMonth()!==Number(m)-1||at.getUTCDate()!==Number(d))return null;
 const day=y+"-"+two(m)+"-"+two(d);
 rest=rest.trim();
 if(kind==="date")return rest?null:day;
 const clock=readClock(rest,half(f)&&!stored);
 return clock&&day+"T"+clock;
}
/** The colon comes by itself (1405 and 905 are enough); where the hospital writes twelve hours, "a" or "p" after the minutes writes AM or PM. */
function typeClock(before:string,next:string,f:DateInputFormat):string{
 const key=next.slice(-1),whole=/^\d{1,2}:\d{2}$/;
 if(half(f)&&/^\d{1,2}:\d{2} ?$/.test(before)&&/[ap]/i.test(key))return before.trimEnd()+" "+key.toUpperCase()+"M";
 if(/ [AP]M$/.test(before))return before;
 if(!/\d/.test(key))return next;
 if(whole.test(before))return before;
 if(/^\d{2}$/.test(before))return before+":"+key;
 if(/^[3-9]$/.test(next)||half(f)&&next==="2")return (half(f)?"":"0")+next+":";
 return /^\d{2}$/.test(next)?next+":":next;
}
/** Puts the separators in while the person types digits at the end of the box, so a number keypad is enough. Deleting is left alone; the
 * separator a deletion took away comes back with the next digit. Pasted digits (14031985) get theirs too. A date holds eight digits, no more. */
export function typeDateInput(before:string,next:string,kind:DateInputKind,f:DateInputFormat):string{
 if(next.length!==before.length+1||!next.startsWith(before)) // not one key at the end: a paste, a deletion, or typing in the middle
  return next.length>before.length&&/^\d{2,}$/.test(next)?[...next].reduce((t,c)=>typeDateInput(t,t+c,kind,f),""):next;
 if(/[\s/.:-]$/.test(before)&&/[\s/.:-]$/.test(next))return before; // the separator is already there
 if(kind==="time")return typeClock(before,next,f);
 // The time after a whole date is helped like a time alone where the hospital writes twelve hours.
 if(kind==="datetime-local"&&half(f)&&/^[\d/-]{10} /.test(before))return next.slice(0,11)+typeClock(before.slice(11),next.slice(11),f);
 if(!/\d$/.test(next))return next;
 const o=order(f),sep=o==="YMD"?"-":"/",whole=o==="YMD"?/^\d{4}-\d{2}-\d{2}$/:/^\d{2}\/\d{2}\/\d{4}$/;
 if(o==="YMD"?/^(\d{4}|\d{4}-\d{2})$/.test(next):/^(\d{2}|\d{2}\/\d{2})$/.test(next))return next+sep;
 // A digit after a complete part whose separator was deleted: the separator first.
 if(o==="YMD"?/^(\d{4}|\d{4}-\d{2})$/.test(before):/^(\d{2}|\d{2}\/\d{2})$/.test(before))return before+sep+next.slice(-1);
 if(whole.test(before))return kind==="date"?before:before+" "+next.slice(-1);
 if(kind==="datetime-local"){
  if(whole.test(next))return next+" ";
  if(f.timeFormat!=="12H"&&/ \d{2}$/.test(next))return next+":";
 }
 return next;
}
/** The words in the empty box: DD/MM/YYYY, in French JJ/MM/AAAA. */
export function dateInputPlaceholder(kind:DateInputKind,f:DateInputFormat,lang:"en"|"fr"):string{
 const fr=lang==="fr";
 if(kind==="time")return half(f)?"HH:MM AM/PM":"HH:MM";
 return arrange(order(f),fr?"AAAA":"YYYY","MM",fr?"JJ":"DD")+(kind==="datetime-local"?" HH:MM":"");
}
export type DateProblem={why:"format"}|{why:"min"|"max";limit:string};
/** Why a value is outside its limits, or null. Both are in the stored form, so they compare as text. */
export function dateOutside(value:string,min?:unknown,max?:unknown):DateProblem|null{
 const lo=typeof min==="string"?min:"",hi=typeof max==="string"?max:"";
 if(value&&lo&&value<lo.slice(0,value.length))return {why:"min",limit:lo};
 if(value&&hi&&value.slice(0,hi.length)>hi)return {why:"max",limit:hi};
 return null;
}
export function dateProblemWords(p:DateProblem,kind:DateInputKind,f:DateInputFormat,lang:"en"|"fr"):string{
 const fr=lang==="fr";
 if(kind==="time"){
  if(p.why==="format")return (fr?"Cette heure n’est pas valable. Écrivez-la ainsi : ":"This is not a valid time. Write it like this: ")+dateInputText("14:30",kind,f)+".";
  const limit=dateInputText(p.limit,kind,f);
  return p.why==="min"?(fr?"Choisissez une heure à partir de "+limit+".":"Choose "+limit+" or later."):(fr?"Choisissez une heure jusqu’à "+limit+".":"Choose "+limit+" or earlier.");
 }
 if(p.why!=="format"){
  const limit=dateInputText(p.limit,kind,f);
  return p.why==="min"?(fr?"Choisissez une date à partir du "+limit+".":"Choose "+limit+" or later."):(fr?"Choisissez une date jusqu’au "+limit+".":"Choose "+limit+" or earlier.");
 }
 const example=dateInputText("2026-12-22T14:30",kind,f);
 return (fr?(kind==="date"?"Cette date n’est pas valable. Écrivez-la ainsi : ":"Cette date et cette heure ne sont pas valables. Écrivez-les ainsi : "):(kind==="date"?"This is not a valid date. Write it like this: ":"This is not a valid date and time. Write them like this: "))+example+".";
}
