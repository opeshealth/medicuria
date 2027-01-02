// Typed clinical text is saved whole or refused with a sentence: it is never cut without a word. The limits are those of the services, not hospital
// choices. Lengths are counted as the services count them (UTF-16 units). Types are in kept-text.d.mts; a change here is made there too.

/** What encounter.submit_discharge_plan keeps (EncounterActions, 4096). */
export const DISCHARGE_PLAN_MAX=4096;
/** The medicines to take home in the ward's discharge plan (DischargePlan.java, V1700). */
export const DISCHARGE_MEDICINES_MAX=4000;

const overBy=(length,max)=>Math.max(0,length-max);

/** Under a box: how many characters are left, or how many are too many. */
export function leftWords(lang,length,max){
 const over=overBy(length,max),n=over||max-length;
 if(lang==="fr")return over?`${n} caractère${n>1?"s":""} de trop : raccourcissez le texte.`:`${n} caractère${n>1?"s":""} restant${n>1?"s":""}`;
 return over?`${n} character${n===1?"":"s"} too many: shorten the text.`:`${n} character${n===1?"":"s"} left`;
}

/** The refusal of a text longer than the service keeps, or "" when it fits. Called before anything is sent, so "nothing was saved" is true. */
export function tooLong(lang,label,text,max){
 const over=overBy(String(text??"").length,max);
 if(!over)return "";
 const name=String(label??"").replace(/\s*\*\s*$/,"");
 return lang==="fr"?`${name} : ${over} caractère${over>1?"s":""} de trop (${max} au plus). Rien n’a été enregistré : raccourcissez le texte et recommencez.`
  :`${name}: ${over} character${over===1?"":"s"} too many (${max} at most). Nothing was saved: shorten the text and try again.`;
}

/** The same for a box where each line becomes one entry: too many lines, or one line too long. */
export function linesTooLong(lang,label,text,maxLines,maxEach){
 const lines=String(text??"").split("\n").map(x=>x.trim()).filter(Boolean),name=String(label??"").replace(/\s*\*\s*$/,"");
 if(lines.length>maxLines)return lang==="fr"?`${name} : ${lines.length} lignes, ${maxLines} au plus. Rien n’a été enregistré : regroupez des lignes et recommencez.`
  :`${name}: ${lines.length} lines, ${maxLines} at most. Nothing was saved: join some lines and try again.`;
 const at=lines.findIndex(x=>x.length>maxEach);
 return at<0?"":tooLong(lang,name+(lang==="fr"?`, ligne ${at+1}`:`, line ${at+1}`),lines[at],maxEach);
}

/** The discharge plan as one text: the summary first, then the condition and the follow-up date. */
export function dischargePlan({summaryLabel,summary,conditionLabel,condition,followLabel,follow}){
 return [summaryLabel+": "+String(summary??"").trim(),conditionLabel+": "+condition,follow?followLabel+": "+follow:""].filter(Boolean).join("\n");
}
/** The plan of the planning form: one line for each answer that was given, whole. The form refuses it when it is longer than DISCHARGE_PLAN_MAX. */
export const plannedDischarge=rows=>rows.map(([label,text])=>[label,String(text??"").trim()]).filter(([,text])=>text).map(([label,text])=>label+": "+text).join("\n");
/** How long the summary may be, once the other lines of the plan have their place. */
export const dischargeSummaryRoom=parts=>DISCHARGE_PLAN_MAX-dischargePlan({...parts,summary:""}).length;
