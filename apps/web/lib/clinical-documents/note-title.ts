/** The name of a visit note for people. The note service calls a note without a title "Untitled draft", also after it is signed; the consultation page
 *  never asks for a title, so such a note is shown as what it is: a consultation note. */
export function noteTitle(title:string|null|undefined,lang:"en"|"fr"):string{
 const own=(title??"").trim();
 return own&&own!=="Untitled draft"?own:lang==="fr"?"Note de consultation":"Consultation note";
}
