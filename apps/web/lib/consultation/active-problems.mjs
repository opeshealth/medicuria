/**
 * The problems of a patient over every visit, from the diagnoses in force (newest first). The same illness recorded again at another visit is
 * one line: it keeps the newest wording and says since when it is known. A ruled-out or closed diagnosis is never a problem.
 */
const up=v=>typeof v==="string"?v.toUpperCase():"";
export function activeProblems(rows){
 const at=d=>Date.parse(d.recordedAt??"")||0,by=new Map();
 for(const d of [...rows].sort((a,b)=>at(b)-at(a))){
  if(up(d.status)!=="ACTIVE"||up(d.certainty)==="RULED_OUT")continue;
  const key=up(d.code)||up(d.display),had=by.get(key);
  if(had)had.since=d.recordedAt??had.since;
  else by.set(key,{...d,since:d.recordedAt??null,last:d.recordedAt??null});
 }
 return [...by.values()];
}
/**
 * What is still open in the record when a consultation is finished. It warns, it never stops the doctor. Each read is {status,body}; a list
 * that could not be read is named "unread", never taken as "nothing missing".
 */
export function finishWarnings({notes,diagnoses}){
 const list=(read,keys)=>{if(read?.status!==200||!read.body||typeof read.body!=="object")return null;
  const from=[read.body,read.body.data].filter(x=>x&&typeof x==="object");
  for(const b of from)for(const k of keys)if(Array.isArray(b[k]))return b[k];return null;};
 const n=list(notes,["notes"]),d=list(diagnoses,["diagnoses","items"]),out=[];
 if(!n)out.push("notesUnread");
 else if(!n.length)out.push("noNote");
 else if(n.some(x=>!/SIGNED|AMENDED|ERROR|CANCEL|VOID/.test(up(x?.status))||/UNSIGNED/.test(up(x?.status))))out.push("unsignedNote");
 if(!d)out.push("diagnosisUnread");
 else if(!d.some(x=>up(x?.status??"ACTIVE")==="ACTIVE"&&up(x?.certainty)!=="RULED_OUT"))out.push("noDiagnosis");
 return out;
}
