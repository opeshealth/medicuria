// Typed dates in the hospital's format (M29 facility profile). Pure, so it is unit tested without a browser.
// The services always receive the same values as before: "YYYY-MM-DD", or "YYYY-MM-DDTHH:MM" with a time.
export type DateInputFormat={dateFormat?:string|null;timeFormat?:string|null};
export type DateInputKind="date"|"datetime-local";
type Order="DMY"|"MDY"|"YMD";
const order=(f:DateInputFormat):Order=>f.dateFormat==="MM/DD/YYYY"?"MDY":f.dateFormat==="YYYY-MM-DD"?"YMD":"DMY";
const two=(n:number|string)=>String(n).padStart(2,"0");
const arrange=(o:Order,y:string,m:string,d:string)=>o==="YMD"?y+"-"+m+"-"+d:o==="MDY"?m+"/"+d+"/"+y:d+"/"+m+"/"+y;
const ISO=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

/** The stored value ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM") as the hospital writes it. Empty for anything that is not one. */
export function dateInputText(value:unknown,kind:DateInputKind,f:DateInputFormat):string{
 const m=ISO.exec(String(value??""));
 if(!m)return "";
 const date=arrange(order(f),m[1],m[2],m[3]);
 if(kind==="date"||m[4]===undefined)return date;
 const h=Number(m[4]),rest=":"+m[5]+(m[6]&&m[6]!=="00"?":"+m[6]:"");
 return date+" "+(f.timeFormat==="12H"?(h%12||12)+rest+(h<12?" AM":" PM"):m[4]+rest);
}
/** What was typed as the stored value: null when it is not (yet) a real date. Any of / . - or a space may separate the parts, or nothing at all
 * (22122026). A value already in the stored form is accepted as it is, so pasting one works. */
export function readDateInput(text:string,kind:DateInputKind,f:DateInputFormat):string|null{
 const raw=text.trim();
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
 const t=/^,?\s*(\d{1,2})\s*[:h.]\s*(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([ap]m)?$/i.exec(rest);
 if(!t)return null;
 let hour=Number(t[1]);
 if(t[4]){if(hour<1||hour>12)return null;hour=hour%12+(t[4].toLowerCase()==="pm"?12:0);}
 if(hour>23||Number(t[2])>59||Number(t[3]??0)>59)return null;
 return day+"T"+two(hour)+":"+t[2]+(t[3]&&t[3]!=="00"?":"+t[3]:"");
}
/** Puts the separators in while the person types digits at the end of the box, so a number keypad is enough. Deleting is left alone; the
 * separator a deletion took away comes back with the next digit. Pasted digits (14031985) get theirs too. A date holds eight digits, no more. */
export function typeDateInput(before:string,next:string,kind:DateInputKind,f:DateInputFormat):string{
 if(next.length!==before.length+1||!next.startsWith(before)) // not one key at the end: a paste, a deletion, or typing in the middle
  return next.length>before.length&&/^\d{2,}$/.test(next)?[...next].reduce((t,c)=>typeDateInput(t,t+c,kind,f),""):next;
 if(/[\s/.:-]$/.test(before)&&/[\s/.:-]$/.test(next))return before; // the separator is already there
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
 if(p.why!=="format"){
  const limit=dateInputText(p.limit,kind,f);
  return p.why==="min"?(fr?"Choisissez une date à partir du "+limit+".":"Choose "+limit+" or later."):(fr?"Choisissez une date jusqu’au "+limit+".":"Choose "+limit+" or earlier.");
 }
 const example=dateInputText("2026-12-22T14:30",kind,f);
 return (fr?(kind==="date"?"Cette date n’est pas valable. Écrivez-la ainsi : ":"Cette date et cette heure ne sont pas valables. Écrivez-les ainsi : "):(kind==="date"?"This is not a valid date. Write it like this: ":"This is not a valid date and time. Write them like this: "))+example+".";
}
