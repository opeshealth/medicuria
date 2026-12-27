/**
 * The triage answers of one visit as label/value rows (2-doctor.html, card 1 "Triage"). The nurse's card stores its answers as
 * "Label: value" lines in the triage note, in the language the nurse worked in; both languages are read here. A line that is not one of
 * the known answers is kept as free text, so nothing the nurse wrote is lost. An answer that was not given is null, never "No".
 */
const LABELS=[
 ["arrived",["Arrived","Arrivée"]],["complaint",["Main complaint","Motif principal"]],["since",["Since","Depuis"]],
 ["danger",["Danger signs","Signes de danger"]],["medicine",["Medicine taken","Médicament pris","Médicaments pris"]],["allergies",["Allergies"]],
 ["pregnant",["Pregnant","Enceinte"]],["notes",["Notes"]],["priority",["Proposed priority","Priorité proposée"]],["sendTo",["Send to","Envoyé à"]],
];
const keyOf=label=>LABELS.find(([,names])=>names.some(n=>n.toLowerCase()===label.trim().toLowerCase()))?.[0]??null;

/** The stored note split into its answers; text that carries no known label goes to `free`. A line without a label continues the answer above it. */
export function triageAnswers(narrative){
 const answers={},free=[];let last=null;
 for(const raw of typeof narrative==="string"?narrative.split(/\r?\n/):[]){
  const line=raw.trim();if(!line)continue;
  const m=/^([^:]{2,40}?)\s*:\s*(.*)$/.exec(line),key=m?keyOf(m[1]):null;
  if(key&&answers[key]===undefined){answers[key]=m[2].trim();last=key;}
  else if(last&&!key)answers[last]=(answers[last]+"\n"+line).trim();
  else free.push(line);
 }
 return {answers,free:free.join("\n")};
}

/**
 * What the patient came for, for a list or a summary: the complaint the nurse wrote at triage (the newer words), else the reason recorded at
 * arrival, else the first line of a note without labels. A note that has labels but no complaint gives null: "Arrived: Walking" is not a complaint.
 */
export function complaintOf(record){
 const {answers,free}=triageAnswers(record?.narrative),reason=typeof record?.arrivalReason==="string"?record.arrivalReason.trim():"";
 return answers.complaint||reason||(Object.keys(answers).length?"":free.split("\n")[0])||null;
}

/** The answers the nurse chooses from a list, in both languages. They are stored in the nurse's language and read in the reader's. */
const CHOSEN=[["None","Aucun"],["No","Non"],["Yes","Oui"],["Not known","Ne sait pas"],["Not applicable","Sans objet"],["No known allergy","Aucune allergie connue"],["Penicillin","Pénicilline"],
 ["Difficulty breathing","Difficulté à respirer"],["Severe bleeding","Saignement important"],["Unconscious or confused","Inconscient ou confus"],["Severe chest pain","Douleur thoracique intense"],["Convulsions","Convulsions"]];
/** A chosen answer in the reader's language; words the nurse typed are shown exactly as they were written. */
export function answerIn(value,lang){
 const pair=typeof value==="string"?CHOSEN.find(p=>p.includes(value.trim())):undefined;
 return pair?pair[lang==="fr"?1:0]:value;
}

/** The drawn rows, in the drawn order. `record` is the triage record as the queue service answers it. */
export function triageRows(record){
 const {answers,free}=triageAnswers(record?.narrative),of=k=>answers[k]||null;
 const pain=(Array.isArray(record?.observations)?record.observations:[]).filter(o=>o?.code==="PAIN_SCORE")
  .sort((a,b)=>(Date.parse(b.takenAt)||0)-(Date.parse(a.takenAt)||0))[0];
 const reason=typeof record?.arrivalReason==="string"&&record.arrivalReason.trim()?record.arrivalReason.trim():null;
 const rows=[["complaint",of("complaint")??reason],["since",of("since")],["danger",of("danger")],["medicine",of("medicine")],["pregnant",of("pregnant")],
  ["pain",pain?String(pain.value)+" / 10":null]].map(([key,value])=>({key,value}));
 // What the nurse added beyond the six drawn answers stays readable under them.
 for(const [key,value] of [["reason",reason&&reason!==rows[0].value?reason:null],["allergies",of("allergies")],["notes",of("notes")],["free",free||null]])if(value)rows.push({key,value});
 for(const text of Array.isArray(record?.addenda)?record.addenda:[])if(typeof text==="string"&&text.trim())rows.push({key:"addendum",value:text.trim()});
 return rows;
}
