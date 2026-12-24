/**
 * Written handover, filled in from the records of the stay (NurseWriteHandover). Pure words: nothing is judged or worked out here. Each line quotes what
 * is on file, with its time; the nurse reads it, adds what is missing, chooses the condition and sends. A record that could not be read is named, never
 * shown as "nothing". What the nurse wrote in the last handover is kept under the fresh lines.
 */
const WORDS={
 en:{reason:"In hospital for",allergies:"Allergies",unread:"could not be read",news:"Last NEWS2",note:"Last round note",
  bits:{stay:"reason for the stay",allergy:"allergies",rounds:"round notes",doses:"doses",tasks:"tasks"}},
 fr:{reason:"Hospitalisé pour",allergies:"Allergies",unread:"lecture impossible",news:"Dernier NEWS2",note:"Dernière note de visite",
  bits:{stay:"motif du séjour",allergy:"allergies",rounds:"notes de visite",doses:"doses",tasks:"tâches"}},
};
const text=v=>typeof v==="string"?v.trim():"";
/** A field holds 1000 characters; the start is kept, room is left for the nurse's own words. */
const cut=(v,n)=>v.length>n?v.slice(0,n-1).trimEnd()+"…":v;
const BEGINS=Object.values(WORDS).flatMap(w=>[w.reason,w.allergies,w.news,w.note]);
/** The old text without the lines an earlier filling-in wrote, so they are replaced and never pile up. */
export const ownWords=old=>text(old).split(/\r?\n/).filter(line=>!BEGINS.some(b=>line.startsWith(b+": "))).join("\n").trim();

/**
 * old: {s,b,a} of the last handover received. records: reason (string|null), allergy (its words|null), rounds ([{note,news2Score,recordedAt}]|null),
 * doses ([{medicationDisplay,scheduledAt,status}]|null), tasks ([{description,categoryDisplay,dueAt}]|null); null = could not be read. at: writes a time.
 * Answers the fields {s,b,a,td,pd} and "unread", the names of the records that could not be read.
 */
export function fillFromRecords(old,records,lang,at){
 const w=WORDS[lang==="fr"?"fr":"en"],lines=(...x)=>x.filter(Boolean).join("\n");
 const rounds=[...(records.rounds??[])].sort((x,y)=>text(y.recordedAt).localeCompare(text(x.recordedAt)));
 const news=rounds.find(r=>typeof r.news2Score==="number"),note=rounds.find(r=>text(r.note));
 const when=x=>text(x.recordedAt)?" ("+at(x.recordedAt)+")":"";
 const list=(rows,name,time)=>cut((rows??[]).map(x=>{const n=text(x[name])||text(x.categoryDisplay);return n&&n.replace(/\s*\r?\n\s*/g," ")+(text(x[time])?" ("+at(x[time])+")":"");}).filter(Boolean).join("\n"),900);
 return {
  s:cut(lines(text(records.reason)&&w.reason+": "+text(records.reason).replace(/\s*\r?\n\s*/g," "),ownWords(old.s)),1000),
  b:cut(lines(w.allergies+": "+(text(records.allergy)||w.unread),ownWords(old.b)),1000),
  a:cut(lines(news&&w.news+": "+news.news2Score+when(news),note&&w.note+": "+cut(text(note.note).replace(/\s*\r?\n\s*/g," "),400)+when(note),ownWords(old.a)),1000),
  td:list(records.tasks,"description","dueAt"),
  pd:list((records.doses??[]).filter(d=>d.status==="DUE"||d.status==="CHECKED"),"medicationDisplay","scheduledAt"),
  unread:[records.reason===null&&w.bits.stay,records.allergy===null&&w.bits.allergy,records.rounds===null&&w.bits.rounds,records.doses===null&&w.bits.doses,records.tasks===null&&w.bits.tasks].filter(Boolean),
 };
}
