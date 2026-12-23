/**
 * A note or a triage copied from a paper sheet after a power cut carries the real time and the number of the sheet, as the ward's vital signs do
 * ("PAPER_SHEET" on the reading, InpatientRecord). A note has no such field, so the line stands at the top of its text and is signed with it.
 */
const LOCAL=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;
export type PaperProblem="sheet"|"time"|"future";
/** What is missing or wrong; null when the line can be written. at and now are hospital times as the date field gives them (2026-12-23T14:05). */
export function paperProblem(sheet:string,at:string,now:string):PaperProblem|null{
 if(!sheet.trim())return "sheet";
 if(!LOCAL.test(at))return "time";
 return at.slice(0,16)>now.slice(0,16)?"future":null;
}
export function paperLine(sheet:string,at:string,lang:"en"|"fr"):string{
 const m=LOCAL.exec(at),no=sheet.trim().replace(/\s+/g," ").slice(0,60),when=m?`${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`:"";
 return lang==="fr"?`Recopié de la feuille papier ${no}, écrite le ${when}.`:`Copied from paper sheet ${no}, written on ${when}.`;
}
/**
 * An order copied from paper: the line follows the reason of the request, so the lists still start with the reason. Orders have no field of their own for it;
 * the reason is signed, kept and audited with the order. Null when both together are longer than the service takes: the person shortens the text, nothing is cut.
 */
export const orderReason=(text:string,line:string,max:number):string|null=>{const all=[text.trim(),line].filter(Boolean).join(" ");return all.length>max?null:all;};
const LINE=/(^|\n)(?:Copied from paper sheet|Recopié de la feuille papier) [^\n]*(?=\n|$)/;
/**
 * The text with the line on top; a line already there is replaced, never doubled. In a triage the line goes last, because the lists show the first
 * line of a triage note as the reason of the visit.
 */
export const withPaperLine=(text:string,line:string,last=false):string=>{const rest=text.replace(LINE,"").replace(/^\n/,"");return !rest?line:last?rest+"\n"+line:line+"\n"+rest;};
