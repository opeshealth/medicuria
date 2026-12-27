/**
 * One list of what a stored state means, so that the same state has the same colour in every area (docs/drawings/COLOURS.md). The colours themselves
 * are the tokens of app/globals.css. Always give the stored code, never the word on the screen.
 *
 * Two codes are not here because their meaning depends on the record: ISSUED (an invoice is finished, goods from the store still wait to be received)
 * and OPEN for something a person may use (an open clinic slot, an open cash session). Those areas say it themselves.
 */
export type StateMeaning="critical"|"urgent"|"attention"|"done"|"info"|"off";
const LIST:Record<StateMeaning,string>={
 critical:"CRITICAL CRITICAL_LOW CRITICAL_HIGH CRITICAL_MARKED EMERGENCY RESUSCITATION IMMEDIATE LIFE_THREATENING",
 urgent:"URGENT STAT ASAP REJECTED REFUSED DENIED FAILED FAIL ERROR MISMATCH MISSING DISPUTED NOT_ELIGIBLE UPHELD CODE_NOT_CONFIGURED VALIDATION_FAILED VERIFICATION_FAILED DOWN UNHEALTHY OFFLINE DEAD_LETTER ABORTED EXCEPTION ESCALATED ENTERED_IN_ERROR",
 attention:"PENDING PENDING_VERIFICATION REQUESTED SUBMITTED PROPOSED OPEN INITIATED UNKNOWN_PENDING_LOOKUP REVIEW REVIEW_REQUIRED IN_REVIEW HEAD_APPROVAL AWAITING_CONFIRMATION APPROVED_PENDING_DELIVERY READY_FOR_REVIEW HELD OVERDUE LATE MISSED DUE NO_SHOW BLOCKED SUSPENDED INCOMPLETE PARTIAL STALE RETRY CONFLICT QUARANTINED DEGRADED WARN WARNING UNKNOWN INDETERMINATE INCONCLUSIVE APPEALED AUTHORIZATION_REQUIRED RETURNED CORRECTED DEPRECATED ROLLED_BACK FROZEN FENCED DRAINING TIMED_OUT RECORDED ENTERED REOPENED",
 done:"OK SUCCEEDED READY APPROVED VERIFIED ACTIVE COMPLETED DONE PASSED PASS HEALTHY QUALIFIED DEPLOYED APPLIED RESOLVED CONFIRMED PUBLISHED RECONCILED LOCKED NOT_DUE ACKNOWLEDGED DELIVERED DISPATCH_APPROVED RELEASED ACCEPTED PAID SETTLED POSTED INVOICED ELIGIBLE OVERTURNED FULFILLED ARRIVED ATTENDED SIGNED AUTHORIZED DISCHARGED REVIEWED RECEIVED ANSWERED ENABLED ONLINE OBSERVED PROCESSED FIRED NORMAL",
 info:"QUEUED RUNNING IN_PROGRESS SCHEDULED PLANNED BOOKED OFFERED SENT VALIDATED ADJUDICATED CALCULATED INSTRUCTED CAPTURED ONBOARDING ENROLLED MAPPED PICKED PICKED_UP PRESCRIBED LOADED PREPARED DISPATCHED IN_TRANSIT PROVISIONING CANARY PROGRESSING MIGRATING SWITCHED OBSERVING COPYING CAUGHT_UP MITIGATING MITIGATED DB_RESTORED OBJECTS_RECONCILED AUDIT_RECOVERED EFFECTS_RECONCILED VALIDATING ACCEPTED_PENDING_DOMAIN PENDING_DOMAIN REPLAY_RECOMMENDED AMENDED ROUTINE INFO DEBUG",
 off:"DRAFT CANCELLED CLOSED ENDED EXPIRED REVOKED REVERSED RETIRED STOPPED TERMINATED WITHDRAWN SUPERSEDED DISCONTINUED DISCARDED VOIDED ARCHIVED INACTIVE NOT_CHECKED NOT_STARTED",
};
const MEANING=new Map(Object.entries(LIST).flatMap(([m,codes])=>codes.split(" ").map(c=>[c,m as StateMeaning] as const)));
/** What a stored state means; an unknown state has no meaning and is never shown as good. */
export const meaningOfState=(code:unknown):StateMeaning|undefined=>typeof code==="string"?MEANING.get(code.toUpperCase()):undefined;

/** The names the shared badge of the dashboards uses; no name is the grey badge. */
export type BadgeTone="critical"|"urgent"|"warning"|"good"|"info";
const BADGE:Record<StateMeaning,BadgeTone|undefined>={critical:"critical",urgent:"urgent",attention:"warning",done:"good",info:"info",off:undefined};
export const badgeTone=(code:unknown):BadgeTone|undefined=>{const m=meaningOfState(code);return m&&BADGE[m];};

/** The names of the older area badges (Badge of analytics, content, fleet, staff, meals, offline and reliability). */
export type AreaTone="critical"|"info"|"ok"|"warn"|"danger"|"neutral";
const AREA:Record<StateMeaning,AreaTone>={critical:"critical",urgent:"danger",attention:"warn",done:"ok",info:"info",off:"neutral"};
export const areaTone=(code:unknown):AreaTone=>{const m=meaningOfState(code);return m?AREA[m]:"neutral";};

/** The class of the drawn state words (.pill) of the owner's drawings. */
export type PillClass="crit"|"urg"|"warn"|"ok"|"info"|"off";
const PILL:Record<StateMeaning,PillClass>={critical:"crit",urgent:"urg",attention:"warn",done:"ok",info:"info",off:"off"};
export const pillOfState=(code:unknown):PillClass|undefined=>{const m=meaningOfState(code);return m&&PILL[m];};

/** The class for an amount below zero: red with its minus, on every screen. A zero, a missing amount and an amount above zero keep their colour. */
export const belowZero=(amount:unknown):string|undefined=>{
 if(amount===null||amount===undefined||amount==="")return undefined;
 const n=typeof amount==="bigint"?amount:Number(amount);return n<0?"amount-below-zero":undefined;
};
