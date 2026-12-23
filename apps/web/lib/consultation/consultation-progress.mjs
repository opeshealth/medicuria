/**
 * Consultation progress (owner request 2026-12-09: each step shows what is saved and what is not).
 * Pure helpers shared by the consultation chart and its tests. Nothing here decides a clinical rule: a step counts as saved only
 * when a record the clinical services returned (or a save they confirmed) belongs to this visit.
 */

/** Steps that have a record to count. Other steps (allergies, follow-up, referral, finish) open their own screen and show no state. */
export const COUNTED_STEPS=Object.freeze(["vitals","note","dx","rx","lab","img"]);

const lower=v=>typeof v==="string"?v.trim().toLowerCase():"";

/** Same record identifier, whatever the letter case the service used. */
export function sameId(a,b){
 const x=lower(a),y=lower(b);
 return x!==""&&x===y;
}

/** How many rows belong to this visit; null while the list is not loaded (unknown is never shown as "not yet"). */
export function countForVisit(rows,encounterId,key="encounter"){
 if(!Array.isArray(rows))return null;
 return rows.filter(r=>r&&typeof r==="object"&&sameId(r[key],encounterId)).length;
}

/**
 * The state of one step: "saved" when this visit holds at least one record for it (or one was saved from this chart),
 * "todo" when the list was read and holds none, null when the step has no record to count or its list could not be read.
 */
export function stepState(step,counts,savedHere){
 if(!COUNTED_STEPS.includes(step))return null;
 if(savedHere instanceof Set&&savedHere.has(step))return "saved";
 const n=counts?.[step];
 if(typeof n!=="number"||!Number.isFinite(n))return null;
 return n>0?"saved":"todo";
}

/** "2 of 6 steps saved": only steps whose state is known are counted. */
export function progressSummary(states){
 const known=states.filter(s=>s==="saved"||s==="todo");
 return {saved:known.filter(s=>s==="saved").length,known:known.length};
}

/**
 * The queue ticket to finish from the chart, from the queue list the server returned. Only a ticket that is in consultation can be
 * finished; a ticket no longer in the list was already finished or removed by someone else.
 */
export function ticketToFinish(body,entryId){
 const entries=body&&typeof body==="object"&&Array.isArray(body.entries)?body.entries:null;
 if(!entries)return {kind:"unreadable"};
 const entry=entries.find(e=>e&&typeof e==="object"&&sameId(e.entryId,entryId));
 if(!entry)return {kind:"gone"};
 if(entry.state!=="IN_CONSULTATION"||typeof entry.revision!=="number")return {kind:"not-started",state:typeof entry.state==="string"?entry.state:null};
 return {kind:"ready",entryId:entry.entryId,revision:entry.revision};
}

/** A COMPLETE counts only when the receipt names this ticket at the next revision (same rule as the queue). */
export function finishConfirmed(ticket,receipt){
 return Boolean(receipt&&typeof receipt==="object"&&receipt.entryId===ticket.entryId&&receipt.revision===ticket.revision+1);
}

const FINISH={
 en:{title:"Finish this consultation?",
  message:"The patient leaves your consultation queue. Notes, diagnoses and orders already saved stay on the chart; anything not saved is lost.",
  chart:"Finish and return to the queue",queue:"Finish consultation",
  critical:"A critical result for this patient has not been acknowledged yet. Read it in the Results inbox before finishing. You can still finish now: your confirmation is recorded.",
  seen:"I have seen it: finish",
  criticalUnread:"This patient's critical results could not be read. This does not mean there are none: check the Results inbox. You can still finish now."},
 fr:{title:"Terminer cette consultation\u00a0?",
  message:"Le patient quitte votre file de consultation. Les notes, diagnostics et prescriptions déjà enregistrés restent au dossier\u00a0; ce qui n’est pas enregistré est perdu.",
  chart:"Terminer et revenir à la file",queue:"Terminer la consultation",
  critical:"Un résultat critique de ce patient n’a pas encore été acquitté. Lisez-le dans la boîte des résultats avant de terminer. Vous pouvez tout de même terminer maintenant\u00a0: votre confirmation est enregistrée.",
  seen:"Je l’ai vu\u00a0: terminer",
  criticalUnread:"Les résultats critiques de ce patient n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas\u00a0: vérifiez la boîte des résultats. Vous pouvez tout de même terminer maintenant."}
};
/**
 * The one question asked before a consultation is finished, from the chart and from the doctor's queue row alike.
 * Only the confirm button differs: the chart goes back to the queue, the queue is already there.
 * critical (queue row): the patient's critical results still open ({resultId,words}), null when they could not be read. Each one is named in the
 * question, the button then says "I have seen it", and it never stops the doctor. The chart asks it before this question, so it passes nothing.
 */
export function finishConfirmation(lang,where,critical=[]){
 const t=FINISH[lang==="fr"?"fr":"en"];
 const open=critical!==null&&critical.length>0,named=open?critical.map(r=>r.words).filter(Boolean).join(", "):"";
 const warning=critical===null?t.criticalUnread:open?(named?named+". ":"")+t.critical:"";
 return {title:t.title,message:warning?warning+" "+t.message:t.message,warns:warning!=="",confirmLabel:open?t.seen:where==="queue"?t.queue:t.chart};
}
