/**
 * Words typed under "Fill in" and not saved yet. They wait in the memory of the open page while the person looks at another step or document: never
 * in the browser's storage, never in an address. Only the fields the person changed are kept, so words another person saved are not written over.
 */
export type DocumentDraft={itemVersion:number;values:Record<string,string>;language?:"en"|"fr"};
export type DocumentDrafts=Map<string,DocumentDraft>;
type Stored={itemId:string;itemVersion:number;values:Record<string,string>;language:"en"|"fr"};

/** What the person changed compared with the stored document; null when nothing is left to save. */
export function draftOf(stored:Stored,values:Record<string,string>,language:"en"|"fr"):DocumentDraft|null{
 const changed=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==(stored.values[k]??"")));
 if(!Object.keys(changed).length&&language===stored.language)return null;
 return {itemVersion:stored.itemVersion,values:changed,...(language===stored.language?{}:{language})};
}
/** Keeps the typed words of one document, or forgets them when they are again what is stored. */
export function keepDraft(drafts:DocumentDrafts|undefined,stored:Stored,values:Record<string,string>,language:"en"|"fr"){
 const draft=draftOf(stored,values,language);
 if(draft)drafts?.set(stored.itemId,draft);else drafts?.delete(stored.itemId);
}
/** The stored document with the person's words in it. */
export const withDraft=(stored:Stored,draft:DocumentDraft)=>({values:{...stored.values,...draft.values},language:draft.language??stored.language});
/**
 * What to do with kept words when the document opens again. "back": the document is the one they were typed in, they return at once. "ask": it was
 * saved in the meantime, the person decides. "none": nothing is kept, or the document already holds these words (a save whose answer was lost).
 */
export function draftOnOpen(drafts:DocumentDrafts|undefined,stored:Stored):"none"|"back"|"ask"{
 const draft=drafts?.get(stored.itemId);
 if(!draft)return "none";
 const next=withDraft(stored,draft);
 if(!draftOf(stored,next.values,next.language)){drafts?.delete(stored.itemId);return "none";}
 return draft.itemVersion===stored.itemVersion?"back":"ask";
}
/** After a save: forgets the words that were sent, not words typed since. */
export function draftSaved(drafts:DocumentDrafts|undefined,itemId:string,sent:DocumentDraft|undefined){
 if(drafts?.get(itemId)===sent)drafts?.delete(itemId);
}
export const DRAFT_WORDS={
 en:{back:"The words you had not saved are back. Save them to keep them.",
  ask:"This document was saved again after you typed. Your words that are not saved are not shown below.",putBack:"Put my words back",leaveOut:"Leave them out"},
 fr:{back:"Votre saisie non enregistrée est revenue. Enregistrez-la pour la garder.",
  ask:"Ce document a été enregistré de nouveau après votre saisie. Votre saisie non enregistrée n’est pas affichée ci-dessous.",putBack:"Remettre ma saisie",leaveOut:"Ne pas la reprendre"},
};
