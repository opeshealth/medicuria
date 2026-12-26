/**
 * What became of a consultation start that was not confirmed: one answer for every page with a "Consult" button.
 * The doctor's own consultations in progress, as clinical-core lists them, decide. A start that is not on that list is never treated as started.
 */
const lower=v=>typeof v==="string"?v.toLowerCase():"";

/**
 * `outcome` is the answer of sendQueueCommand (anything but "done"); `readOwn` reads the doctor's own consultations, null when they could not be read.
 * - started: the service lists this ticket as this doctor's consultation; `ticket` is that line.
 * - not-started: a final answer, and the list does not say otherwise.
 * - unknown: the answer was lost and the ticket was not found. Keep the command: pressing again repeats it and never records it twice.
 * A lost answer is looked for up to `tries` times, `pauseMs` apart, because the start may be recorded a moment later. `live` false stops the search (page left).
 */
export async function confirmStart(entryId,outcome,readOwn,{tries=4,pauseMs=2000,live=()=>true,wait=ms=>new Promise(done=>setTimeout(done,ms))}={}){
 // "refused" with status 200 is an answer that could not be trusted, so it says no more than a lost one.
 const lost=outcome.kind==="unreachable"||(outcome.kind==="refused"&&outcome.status===200);
 for(let n=0;n<(lost?tries:1);n++){
  if(n)await wait(pauseMs);
  if(!live())return {kind:"unknown"};
  let own=null;
  try{own=await readOwn();}catch{/* not read: asked again, or said as unknown */}
  const ticket=own?.find(e=>lower(e.entryId)===lower(entryId));
  if(ticket)return {kind:"started",ticket};
 }
 return {kind:lost?"unknown":"not-started"};
}

const WORDS={
 en:{"not-started":"The consultation was not started. Check the queue and press Consult again.",
  unknown:"No answer came, so it is not known whether the consultation started. Try again: it is never recorded twice.",
  unread:"The queue could not be read, so the consultation was not started. Try again."},
 fr:{"not-started":"La consultation n’a pas été commencée. Vérifiez la file et appuyez de nouveau sur Consulter.",
  unknown:"Aucune réponse n’est arrivée\u00a0: on ne sait pas si la consultation a commencé. Réessayez\u00a0: elle n’est jamais enregistrée deux fois.",
  unread:"La file n’a pas pu être lue\u00a0: la consultation n’a pas été commencée. Réessayez."}
};
/** The sentence for the doctor. "unread": the queue was not read, so no start was sent. */
export const startWords=(kind,lang)=>WORDS[lang==="fr"?"fr":"en"][kind];
