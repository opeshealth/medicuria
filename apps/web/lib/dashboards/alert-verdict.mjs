/**
 * What an alert card may say when it has no alert to show (tester's T8, 22 December): the tick and "Nothing urgent" are a statement about
 * patients, so they need every list behind the card to have been read. Pure functions, unit-tested in tests/alert_verdict.test.mjs.
 *
 * A state per list: "ok" (read), "loading" (no answer yet) or "unread" (failed, or refused while the card promises this list).
 */
export function alertVerdict(states){
 if(!states.length||states.includes("unread"))return "unread";
 return states.includes("loading")?"loading":"clear";
}
/** State of a value kept as null (being read), a word such as "off" or "denied" (not read), or the data itself. */
export const listState=v=>v===null||v===undefined?"loading":typeof v==="string"?"unread":"ok";
/** The words under a card whose lists could not all be read. */
export const UNREAD_ALERTS=Object.freeze({
 en:"The urgent cases could not all be read. This does not mean there is nothing urgent.",
 fr:"Les cas urgents n’ont pas tous pu être lus. Cela ne signifie pas qu’il n’y a rien d’urgent.",
});
