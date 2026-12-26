/**
 * Which published list a field takes its values from, so that the prescriber is not asked for the list as well as for the value.
 * Only the LIST is found here, by its published name or address; the value itself (the unit, the frequency) is always the prescriber's.
 * null when no list, or more than one, fits: the person then chooses the list as before.
 */
const WORDS={unit:/unit/i,frequency:/freq|timing/i,duration:/duration|dur[ée]e/i};
/** @param {{systemUri:string,name:string}[]} lists @param {"unit"|"frequency"|"duration"|undefined} kind */
export function listFor(lists,kind){
 if(!kind||!WORDS[kind])return null;
 const fits=word=>lists.filter(l=>word.test(l.name)||word.test(l.systemUri)),own=fits(WORDS[kind]);
 // Units of time are usually published with the other units.
 const found=own.length||kind!=="duration"?own:fits(WORDS.unit);
 return found.length===1?found[0]:null;
}
