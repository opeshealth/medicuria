// Typed clinical text is saved whole or refused with a sentence: it is never cut without a word. The limits are those of the services, not hospital
// choices. Lengths are counted as the services count them (UTF-16 units). Types are in kept-text.d.mts; a change here is made there too.

/** What encounter.submit_discharge_plan keeps (EncounterActions, 4096). */
export const DISCHARGE_PLAN_MAX=4096;

const overBy=(length,max)=>Math.max(0,length-max);

/** Under a box: how many characters are left, or how many are too many. */
export function leftWords(lang,length,max){
 const over=overBy(length,max),n=over||max-length;
 if(lang==="fr")return over?`${n} caractère${n>1?"s":""} de trop : raccourcissez le texte.`:`${n} caractère${n>1?"s":""} restant${n>1?"s":""}`;
 return over?`${n} character${n===1?"":"s"} too many: shorten the text.`:`${n} character${n===1?"":"s"} left`;
}

/** The same as leftWords, but only once the end is near (the last tenth) or passed; "" before that. */
export const leftNear=(lang,length,max)=>max-length<=max/10?leftWords(lang,length,max):"";

/** What the outcome of a stay keeps as its reason (contract m04-adt-workflow, encounter_outcomes.reason). */
export const STAY_REASON_MAX=500;
const WHOLE_IN={
 plan:{en:"whole text in the discharge plan",fr:"texte entier dans le plan de sortie"},
 note:{en:"whole text in the discharge note",fr:"texte entier dans la note de sortie"},
 operation:{en:"whole text in the operation record",fr:"texte entier dans le compte rendu opératoire"},
 round:{en:"whole list on the ward round",fr:"liste entière dans la visite du service"},
};
/** A copy of a text that is kept whole somewhere else. A copy that does not fit ends with where the whole text is, so that nobody takes it for all of it.
 *  Never for a text that is kept nowhere else: that one is refused with tooLong. */
export function shortCopy(lang,text,max,whole){
 const all=String(text??"").trim();
 if(all.length<=max)return all;
 const end=" … ["+WHOLE_IN[whole][lang==="fr"?"fr":"en"]+"]",head=all.slice(0,max-end.length),at=head.search(/\s\S*$/);
 // Cut between two words, so that a dose or a number is never shown in half.
 return (at>0?head.slice(0,at):head).trimEnd()+end;
}
/** Proposed lines for a box: only whole lines, and a last line that says how many did not fit. */
export function wholeLines(lang,lines,max){
 const all=lines.join("\n");
 if(all.length<=max)return all;
 const more=n=>lang==="fr"?`… et ${n} de plus : voir la liste des tâches.`:`… and ${n} more: see the task list.`;
 let kept=lines.length-1;
 while(kept>0&&[...lines.slice(0,kept),more(lines.length-kept)].join("\n").length>max)kept--;
 return [...lines.slice(0,kept),more(lines.length-kept)].join("\n");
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
/** How long the summary may be, once the other lines of the plan have their place. */
export const dischargeSummaryRoom=parts=>DISCHARGE_PLAN_MAX-dischargePlan({...parts,summary:""}).length;
