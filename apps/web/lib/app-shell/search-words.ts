/**
 * The words typed in the top bar search, on their way to the page that searches them. They can be a patient's name or phone number, so they are
 * never part of an address (browser history, server log): the address carries a random number, and the words stay in the memory of this browser tab.
 * Back and forward find them again; after a reload the number means nothing and the page opens unfiltered. Forgotten when the session ends.
 */
const held=new Map<string,string>();
const MOST=20;
export function keepSearchWords(words:string):string{
 const id=Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>b.toString(16).padStart(2,"0")).join("");
 held.set(id,words);
 while(held.size>MOST)held.delete(held.keys().next().value!);
 return id;
}
export const searchWords=(id:string|null|undefined):string=>id?held.get(id)??"":"";
export function forgetSearchWords():void{held.clear();}
/** The address of a page opened on a search: the page itself when nothing was typed. */
export function searchAddress(page:string,words:string):string{
 const typed=words.trim();
 return typed?page+(page.includes("?")?"&":"?")+"search="+keepSearchWords(typed):page;
}
