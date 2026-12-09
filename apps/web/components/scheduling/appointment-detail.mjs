// Appointment detail and booking rules for the scheduling screens. Pure functions only, so they can be tested without a browser.
// The transitions mirror services/scheduling-core SchedulingStore.appointmentAction and reschedule; the service stays authoritative.

/**
 * Actions the service accepts from each appointment status, in display order.
 * confirm: REQUESTED. arrive, no-show: CONFIRMED. fulfil: ARRIVED. cancel: REQUESTED, CONFIRMED, ARRIVED.
 * reschedule: REQUESTED, CONFIRMED.
 */
const BY_STATUS=Object.freeze({
 REQUESTED:Object.freeze(["confirm","reschedule","cancel"]),
 CONFIRMED:Object.freeze(["arrive","reschedule","no-show","cancel"]),
 ARRIVED:Object.freeze(["fulfil","cancel"]),
});
export function appointmentActions(status){
 const s=String(status??"").toUpperCase();
 return Object.hasOwn(BY_STATUS,s)?BY_STATUS[s]:[];
}

/** Actions that close or move the appointment ask for confirmation first (UI rules 5.4). Confirm and arrive do not. */
const CONFIRMED_ACTIONS=Object.freeze(["cancel","no-show","fulfil","reschedule"]);
export function needsConfirmation(action){return CONFIRMED_ACTIONS.includes(action);}

/** Only cancel and no-show carry the optional coded reason; the service refuses a reason on any other action. */
export function takesReason(action){return action==="cancel"||action==="no-show";}

const ACTION_WORDS=Object.freeze({
 en:{confirm:"Confirm the appointment",arrive:"Mark the patient arrived","no-show":"Record a no-show",fulfil:"Close the visit",cancel:"Cancel the appointment",reschedule:"Move the appointment"},
 fr:{confirm:"Confirmer le rendez-vous",arrive:"Marquer le patient arrivé","no-show":"Enregistrer une absence",fulfil:"Clore la consultation",cancel:"Annuler le rendez-vous",reschedule:"Déplacer le rendez-vous"},
});
export function actionTitle(action,lang){const words=ACTION_WORDS[lang==="fr"?"fr":"en"];return words[action]??"";}

/**
 * The confirmation sentence: names the patient, the action and the time, then what happens next.
 * @param {{action:string,patient:string,when:string,to?:string,reason?:string,lang:string}} p
 */
export function confirmationText({action,patient,when,to,reason,lang}){
 const fr=lang==="fr";
 const who=patient||(fr?"ce patient":"this patient");
 const at=when?(fr?" du "+when:" on "+when):"";
 switch(action){
  case "cancel":return (fr?"Annuler le rendez-vous de "+who+at+" ?":"Cancel "+who+"'s appointment"+at+"?")+
   (reason?(fr?" Motif : "+reason+".":" Reason: "+reason+"."):"")+(fr?" Le créneau redevient libre.":" The slot becomes free again.");
  case "no-show":return (fr?"Enregistrer l'absence de "+who+at+" ?":"Record that "+who+" did not attend"+at+"?")+
   (reason?(fr?" Motif : "+reason+".":" Reason: "+reason+"."):"");
  case "fulfil":return fr?"Clore la consultation de "+who+at+" ? Le rendez-vous ne pourra plus être modifié.":"Close "+who+"'s visit"+at+"? The appointment can no longer be changed.";
  case "reschedule":return fr?"Déplacer le rendez-vous de "+who+at+(to?" au "+to:"")+" ?":"Move "+who+"'s appointment"+at+(to?" to "+to:"")+"?";
  default:return "";
 }
}

/** Plain words for the audit actions the service writes for an appointment. Status changes use the shared status words instead (null). */
const HISTORY=Object.freeze({
 REQUEST:{en:"Booked",fr:"Réservé"},
 RESCHEDULE:{en:"Moved to another slot",fr:"Déplacé vers un autre créneau"},
 LINKED:{en:"Linked to a visit or referral",fr:"Lié à une consultation ou une orientation"},
 REMINDER_REQUESTED:{en:"Reminder requested",fr:"Rappel demandé"},
 OVERRIDE_AUTHORIZED:{en:"Override authorised",fr:"Dérogation autorisée"},
});
export function historyLabel(action,lang){
 const key=String(action??"").toUpperCase();
 return Object.hasOwn(HISTORY,key)?HISTORY[key][lang==="fr"?"fr":"en"]:null;
}
/** Reminder entries of an appointment, from its history. */
export function reminderEvents(events){return (Array.isArray(events)?events:[]).filter(e=>String(e?.action??"").toUpperCase()==="REMINDER_REQUESTED");}

/** Whole minutes between two ISO times, or null when either is missing or the end is not after the start. */
export function durationMinutes(startsAt,endsAt){
 const a=Date.parse(startsAt??""),b=Date.parse(endsAt??"");
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)return null;
 return Math.round((b-a)/60000);
}
/** "45 min" or "1 h 30 min" ("1 h 30" in French). */
export function durationText(minutes,lang){
 if(minutes==null||!Number.isFinite(minutes)||minutes<=0)return "—";
 const h=Math.floor(minutes/60),m=minutes%60;
 if(!h)return m+" min";
 if(!m)return h+" h";
 return lang==="fr"?h+" h "+String(m).padStart(2,"0"):h+" h "+m+" min";
}

/**
 * Open slots grouped by local day, days in order and slots by start within a day.
 * @param {{slotId:string,startsAt:string,endsAt:string}[]} slots
 * @param {(iso:string)=>string} dayOf the local day (YYYY-MM-DD) of an ISO time in the facility time zone
 * @returns {{day:string,slots:{slotId:string,startsAt:string,endsAt:string}[]}[]}
 */
export function slotsByDay(slots,dayOf){
 const map=new Map();
 for(const s of Array.isArray(slots)?slots:[]){
  if(!s||!Number.isFinite(Date.parse(s.startsAt??"")))continue;
  const d=dayOf(s.startsAt);
  if(!map.has(d))map.set(d,[]);
  map.get(d).push(s);
 }
 return [...map.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)
  .map(([day,list])=>({day,slots:list.sort((x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt))}));
}

/**
 * The booking step the user is on: 1 patient, 2 clinician or resource, 3 date and slot, 4 ready to book.
 * @param {{patientReady:boolean,resourceId:string,slotId:string}} f
 */
export function bookingStep({patientReady,resourceId,slotId}){
 if(!patientReady)return 1;
 if(!resourceId)return 2;
 if(!slotId)return 3;
 return 4;
}
