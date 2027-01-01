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
/** The round that saving vital signs writes by itself (lib/nursing/vital-round) says nothing about the patient: it never stands as the last note. */
const BY_ITSELF=["Vital signs measured","Constantes mesurées"];
export const isWrittenNote=note=>!!text(note)&&!BY_ITSELF.includes(text(note));

/** The labels NurseWriteHandover puts into "What to do" when it sends (its lvLabel, todoLabel, waitLabel, shiftLabel, generalLabel). */
const SENT={condition:["Condition","État"],todo:["To do","À faire"],wait:["Waiting for","En attente de"],shift:["Shift","Équipe"],general:["General message","Message général"]};
/** The condition and the shift are lists: only their own words are taken out, never a sentence of the nurse that begins alike. */
const CHOICES={condition:["Unstable","Watch","Stable","Instable","À surveiller"],shift:["Day to Night","Night to Day","Weekend cover","Jour vers nuit","Nuit vers jour","Garde du week-end"]};
/** An entry this form wrote from the records ends with its time: "Amoxicillin (24 Dec, 10:00)". */
const TIMED=/\([^()]*\d{1,2}[:h]\d{2}[^()]*\)$/;
/**
 * "What to do" of the last handover without what belonged to that handover alone: the condition, the shift, the general message, and the tasks and
 * doses with their time, which are read again. Otherwise a patient would be handed over with yesterday's condition and with doses already given.
 */
export function ownTodo(old){
 const kept=[];let part="";
 const open=line=>Object.keys(SENT).find(k=>SENT[k].some(label=>line.startsWith(label+": ")&&(!CHOICES[k]||CHOICES[k].includes(line.slice(label.length+2).trim()))));
 const written=(label,items)=>{const own=items.map(text).filter(x=>x&&x!=="…"&&!TIMED.test(x));if(own.length)kept.push(label+own.join("; "));};
 for(const line of text(old).split(/\r?\n/)){
  const now=open(line);
  if(now){part=now;const at=line.indexOf(": ")+2;if(now==="todo"||now==="wait")written(line.slice(0,at),line.slice(at).split("; "));continue;}
  if(part==="wait")written("",[line]);
  else if(part!=="general")kept.push(line); // the general message is the last part and may have several lines
 }
 return kept.join("\n").trim();
}
/** One refusal of the handover service in plain words, or "" when the code has its own words elsewhere. */
const REFUSALS={
 handover_open_exists:["A handover is already waiting to be accepted. Let the receiver accept it, or withdraw it (you or a colleague on the ward) before sending another.",
  "Une transmission attend déjà d’être acceptée. Laissez le destinataire l’accepter, ou retirez-la (vous ou un collègue du service) avant d’en envoyer une autre."],
 // V1642: a handover given to the next shift of a ward
 not_on_ward_shift:["This handover was given to the next shift of a ward, and your shift is not planned on that ward now. The ward manager plans the shifts.",
  "Cette transmission est destinée à la relève d’un service, et votre garde n’est pas planifiée dans ce service en ce moment. Le responsable du service planifie les gardes."],
 invalid_ward:["This patient no longer holds a bed of the ward you chose. Read the ward again, or name a nurse.",
  "Ce patient n’occupe plus de lit dans le service choisi. Relisez le service, ou nommez un infirmier."]};
export const handoverRefusal=(code,lang)=>REFUSALS[code]?.[lang==="fr"?1:0]??"";

/** The one handover of a stay that nobody accepted yet, or null. It stands in the way of a new one until it is accepted or withdrawn. */
export const openHandover=list=>(Array.isArray(list)?list:[]).find(h=>h&&h.status==="SUBMITTED"&&text(h.handoverId))??null;

/** The old text without the lines an earlier filling-in wrote, so they are replaced and never pile up. */
export const ownWords=old=>text(old).split(/\r?\n/).filter(line=>!BEGINS.some(b=>line.startsWith(b+": "))).join("\n").trim();

/**
 * old: {s,b,a,r} of the last handover received. records: reason (string|null), allergy (its words|null), rounds ([{note,news2Score,recordedAt}]|null),
 * doses ([{medicationDisplay,scheduledAt,status}]|null), tasks ([{description,categoryDisplay,dueAt}]|null); null = could not be read. at: writes a time.
 * Answers the fields {s,b,a,td,pd} and "unread", the names of the records that could not be read.
 */
export function fillFromRecords(old,records,lang,at){
 const w=WORDS[lang==="fr"?"fr":"en"],lines=(...x)=>x.filter(Boolean).join("\n");
 const rounds=[...(records.rounds??[])].sort((x,y)=>text(y.recordedAt).localeCompare(text(x.recordedAt)));
 const news=rounds.find(r=>typeof r.news2Score==="number"),note=rounds.find(r=>isWrittenNote(r.note));
 const when=x=>text(x.recordedAt)?" ("+at(x.recordedAt)+")":"";
 // Both lists are sent inside "What to do", 1000 characters with everything else. What does not fit is marked "…"; the service itself hands over every
 // open task and dose, so none is lost. Whole entries only: half a medicine name is never shown.
 const room=Math.max(0,870-text(old.r).length);
 const fit=(items,n)=>{const out=[];let used=0;for(const x of items){if(used+x.length+2>n-3){out.push("…");break;}out.push(x);used+=x.length+2;}return out.join("\n");};
 const list=(rows,name,time,n)=>fit((rows??[]).map(x=>{const n=text(x[name])||text(x.categoryDisplay);return n&&n.replace(/\s*\r?\n\s*/g," ")+(text(x[time])?" ("+at(x[time])+")":"");}).filter(Boolean),n);
 const td=list(records.tasks,"description","dueAt",Math.floor(room*0.6));
 return {
  s:cut(lines(text(records.reason)&&w.reason+": "+text(records.reason).replace(/\s*\r?\n\s*/g," "),ownWords(old.s)),1000),
  b:cut(lines(w.allergies+": "+(text(records.allergy)||w.unread),ownWords(old.b)),1000),
  a:cut(lines(news&&w.news+": "+news.news2Score+when(news),note&&w.note+": "+cut(text(note.note).replace(/\s*\r?\n\s*/g," "),400)+when(note),ownWords(old.a)),1000),
  td,
  pd:list((records.doses??[]).filter(d=>d.status==="DUE"||d.status==="CHECKED"),"medicationDisplay","scheduledAt",room-td.length),
  unread:[records.reason===null&&w.bits.stay,records.allergy===null&&w.bits.allergy,records.rounds===null&&w.bits.rounds,records.doses===null&&w.bits.doses,records.tasks===null&&w.bits.tasks].filter(Boolean),
 };
}
