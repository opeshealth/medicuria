/**
 * The titles that make a signed note the discharge summary of a visit (setting m31.dischargeSummaryTitles, served with the letterhead). One place, so
 * that the discharge template of the note page writes a title the print finds again.
 */
export const SUMMARY_TITLES:readonly string[]=["Discharge summary","Résumé de sortie"];
/** What the note page wrote before its template followed the setting. Notes signed under these titles stay printable. */
const FORMER_TEMPLATE_TITLES:readonly string[]=["Discharge Summary","Compte-rendu d’hospitalisation / Sortie"];
const same=(a:unknown,b:string)=>typeof a==="string"&&a.trim().toLowerCase()===b.trim().toLowerCase();

/** The hospital's titles from the letterhead answer, or the shipped ones when it cannot be read. */
export function summaryTitles(answer:unknown):readonly string[]{
 const v=(answer as {dischargeSummaryTitles?:unknown}|null|undefined)?.dischargeSummaryTitles;
 return Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==="string"&&x.trim())?v as string[]:SUMMARY_TITLES;
}
/** The title the discharge template writes: the first title in English, the second in French (the order of the setting), else the first. */
export function summaryTemplateTitle(answer:unknown,lang:"en"|"fr"):string{
 const titles=summaryTitles(answer);
 return lang==="fr"?titles[1]??titles[0]:titles[0];
}
/** The notes that are the discharge summary. The former template titles count only when no note carries a title of the hospital. */
export function summaryNotes<T extends {title?:unknown}>(notes:T[],answer:unknown):T[]{
 const having=(titles:readonly string[])=>notes.filter(n=>titles.some(t=>same(n.title,t)));
 const own=having(summaryTitles(answer));
 return own.length>0?own:having(FORMER_TEMPLATE_TITLES);
}
