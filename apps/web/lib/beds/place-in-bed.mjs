/**
 * Placing an admitted patient in a bed. The service gives a bed only to the visit it is reserved for and answers bed_not_proposed otherwise.
 * One press of the staff member then reserves the chosen bed and places the patient, as on the doctor's Inpatients page. The service checks
 * every step; the rules here only keep one press from leaving something behind.
 *
 * held(): true when the bed is held for another visit: nothing is sent then (code bed_reserved).
 * place(): one placement attempt, {ok,status,code}; status 0 means that no answer came.
 * reserve(): {why:"",revision} when done (revision of the visit after it), else {why} with the sentence that says why not.
 * release(revision): ends the reservation made in this press, fenced on that revision, so a later one is never ended; "" when done.
 *
 * The answer carries `reservation`, what became of the one made in this press: "" (none made, or used), "released" or "kept".
 * It is released only after a definite refusal. After a lost reply or a server fault the patient may be in the bed, so it is kept.
 */
export async function placeInBed({held,place,reserve,release}){
 if(await held())return {ok:false,status:409,code:"bed_reserved",why:"",reservation:""};
 const first=await place();
 if(first.ok||first.code!=="bed_not_proposed")return {...first,why:"",reservation:""};
 const made=await reserve();
 if(made.why)return {...first,why:made.why,reservation:""};
 const second=await place();
 if(second.ok)return {...second,why:"",reservation:""};
 const reservation=definite(second.status)&&!(await release(made.revision))?"released":"kept";
 return {...second,why:"",reservation};
}
/** A refusal that says nothing was written. An ended sign-in (401), a timeout (408) and "too many" (429) are tried again, so they are not. */
const definite=status=>status>=400&&status<500&&![401,408,429].includes(status);

/** The bed is held for a visit other than this one (`reservation` of the ward board). */
export function heldForAnother(bed,encounter){
 const by=bed?.reservation?.encounterId;
 return !!by&&by.toLowerCase()!==String(encounter).toLowerCase();
}

/** Runs one press at a time: a second press while the first is still working does nothing (the screen's busy state comes one render late). */
export function oneAtATime(){
 let working=false;
 return async job=>{
  if(working)return;
  working=true;
  try{await job();}finally{working=false;}
 };
}
