// The codes behind the choices of the signing settings. A person picks or writes words; the code is made here and checked by the services.
/** A name written in words as the short code the registry and the settings accept (V046: capital letters, digits and _, 3 to 64); "" when it cannot be one. */
export function codeFromWords(words:string,max=64):string{
 const code=words.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[^A-Z]+/,"").slice(0,max).replace(/_+$/,"");
 return code.length>=3?code:"";
}
/** Every known code once, those already chosen included, in order of their words. */
export const choicesFrom=(say:(code:string)=>string,...lists:(readonly string[])[]):string[]=>[...new Set(lists.flat())].sort((a,b)=>say(a).localeCompare(say(b)));
