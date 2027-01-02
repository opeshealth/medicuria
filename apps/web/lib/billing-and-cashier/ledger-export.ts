/**
 * The journal file of the books (ledger/export). Billing gives at most this many lines and does not say when it left some out, so a full answer is
 * never written to a file: an accountant would take a cut journal for a whole one. A shorter period gives the whole journal, one part after the other.
 */
export const EXPORT_LINES=5000;
export function exportIsCut(lines:number):boolean{return lines>=EXPORT_LINES;}
export function exportCutText(lang:"en"|"fr"):string{
 return lang==="fr"?"Trop de lignes pour un seul fichier : rien n'a été enregistré. Choisissez une période plus courte et exportez-la partie par partie."
  :"Too many lines for one file: nothing was saved. Choose a shorter period and export it part by part.";
}
