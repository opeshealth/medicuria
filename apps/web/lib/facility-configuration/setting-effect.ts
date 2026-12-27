// Where a setting takes effect, and since when, in the words of the page. Pure, so it is tested without a browser.
type Locale="en"|"fr";
const SINCE:Record<string,[string,string]>={
 immediate:["at once","immédiatement"],
 after_restart:["after the administrator restarts the service","après le redémarrage du service par l’administrateur"],
 restart:["after the administrator restarts the service","après le redémarrage du service par l’administrateur"],
 next_note:["from the next note","dès la prochaine note"],
 next_prescription:["from the next prescription","dès la prochaine ordonnance"],
 "after approval by a second person":["after a second person approves it","après l’approbation d’une seconde personne"],
 next_reading:["from the next reading","dès le prochain relevé"],
 next_birth:["from the next birth","dès la prochaine naissance"],
 next_confirmation:["from the next confirmation","dès la prochaine confirmation"],
 "new staff IDs only; an ID already given never changes, also after a change of department":["for new staff IDs only; an ID already given never changes","pour les nouveaux identifiants seulement ; un identifiant déjà donné ne change jamais"],
 "next preparation":["from the next document prepared","dès le prochain document préparé"],
 next_code:["from the next code given","dès le prochain code délivré"],
 next_request:["from the next request","dès la prochaine demande"],
 next_app_build:["with the next version of the phone app","avec la prochaine version de l’application mobile"],
 next_pause:["from the next form that is paused","dès le prochain formulaire mis en pause"],
 next_signin:["from the next sign-in","dès la prochaine connexion"],
 next_visit:["from the next visit","dès la prochaine visite"]};
/** Since when a change counts, or null for a word of the register nobody has translated. */
export const sinceWhen=(effect:string,locale:Locale):string|null=>SINCE[effect]?.[locale==="fr"?1:0]??null;
/** The page where the change is seen: its own page; for a setting that is only kept here, the first page of its module; null when it counts for the whole hospital. */
export function pageOfEffect(s:{screenId:string;module:string},known:(id:string)=>boolean):string|null{
 if(s.screenId!=="M29-S01")return s.screenId;
 return s.module!=="M29"&&known(s.module+"-S01")?s.module+"-S01":null;
}
