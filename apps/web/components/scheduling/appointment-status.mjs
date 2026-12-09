// Appointment status filters for the appointment list. Only states the scheduling service really has:
// REQUESTED, CONFIRMED, ARRIVED, FULFILLED, CANCELLED, NO_SHOW (services/scheduling-core, V001 migration).
// "Upcoming" is the one derived filter: still requested or confirmed, and the slot start is known and not yet past.
// "Missed" is the service's own NO_SHOW state; nothing is inferred from the clock for it.

/** Filter keys, in tab order. */
export const APPOINTMENT_FILTERS=Object.freeze(["all","upcoming","confirmed","arrived","missed","cancelled","completed"]);

export const APPOINTMENT_FILTER_LABELS=Object.freeze({
 en:{all:"All",upcoming:"Upcoming",confirmed:"Confirmed",arrived:"Arrived",missed:"Missed",cancelled:"Cancelled",completed:"Completed"},
 fr:{all:"Tous",upcoming:"À venir",confirmed:"Confirmés",arrived:"Arrivés",missed:"Absents",cancelled:"Annulés",completed:"Terminés"}
});

/** The URL search parameter that keeps the chosen filter across a reload. */
export const APPOINTMENT_FILTER_PARAM="status";

/** A known filter key, or "all" for anything else (missing, unknown or hand-typed values). */
export function appointmentFilterOf(value){
 const v=typeof value==="string"?value.trim().toLowerCase():"";
 return APPOINTMENT_FILTERS.includes(v)?v:"all";
}

/**
 * Whether an appointment belongs under a filter.
 * @param {string} filter one of APPOINTMENT_FILTERS
 * @param {{status:string}} row the appointment row
 * @param {string|undefined|null} startsAt the slot start (ISO), when known
 * @param {number} now milliseconds since the epoch
 */
export function appointmentMatches(filter,row,startsAt,now){
 const s=String(row?.status??"").toUpperCase();
 switch(filter){
  case "all":return true;
  case "upcoming":{
   if(s!=="REQUESTED"&&s!=="CONFIRMED")return false;
   const at=startsAt?Date.parse(startsAt):Number.NaN;
   return Number.isFinite(at)&&at>=now;
  }
  case "confirmed":return s==="CONFIRMED";
  case "arrived":return s==="ARRIVED";
  case "missed":return s==="NO_SHOW";
  case "cancelled":return s==="CANCELLED";
  case "completed":return s==="FULFILLED";
  default:return false;
 }
}

/** Counts per filter over the rows on screen. */
export function appointmentCounts(rows,startOf,now){
 const out=Object.fromEntries(APPOINTMENT_FILTERS.map(k=>[k,0]));
 for(const row of rows)for(const k of APPOINTMENT_FILTERS)if(appointmentMatches(k,row,startOf(row),now))out[k]++;
 return out;
}
