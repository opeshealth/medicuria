/**
 * Finding a job in the list under /login by an everyday word. No list lives here: the page hands over only the jobs it already shows, so
 * this file tells nothing where the list is not offered.
 */
/** Words that carry no meaning in a job title. Typed alone they still count, so "de" goes on to find "dentiste". */
const SMALL=new Set(["the","of","and","a","an","le","la","les","l","de","du","des","d","et","en","un","une"]);
/** Plain lower-case words: "Sage-femme" and "sage femme" are the same, "pédiatre" and "pediatre" too. */
export function searchWords(text){
 return String(text??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replaceAll("œ","oe").replaceAll("æ","ae").split(/[^a-z0-9]+/).filter(Boolean);
}
/** Every word typed must begin a word of the job: its names, its department and its second names. An empty search finds everything. */
export function matchesJob(query,text){
 const typed=searchWords(query),meaning=typed.filter(w=>!SMALL.has(w)),asked=meaning.length?meaning:typed;
 if(!asked.length)return true;
 const known=searchWords(text);
 return asked.every(word=>known.some(k=>k.startsWith(word)));
}
