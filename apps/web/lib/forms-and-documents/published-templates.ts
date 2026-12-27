/**
 * The kinds of document this hospital can issue: its published templates, by name. The service lists templates and written documents together, newest
 * first, so every page is read: with the first page only, a template disappeared from the form once enough documents had been written.
 */
export type RecordItem={id:string;recordType:string;status:string;fields:Record<string,unknown>};
const PAGES=20,SIZE=100;
/** Reads one address; null when it was refused or failed. */
type Read=(path:string)=>Promise<unknown>;
/** Templates and keeping rules in use; null when the first page could not be read. */
export async function recordItems(read:Read):Promise<RecordItem[]|null>{
 const all=new Map<string,RecordItem>();
 for(let page=0;page<PAGES;page++){
  const list=await read("M31/items?limit="+SIZE+(page?"&offset="+page*SIZE:""));
  if(!Array.isArray(list))return page?[...all.values()]:null;
  const before=all.size;
  for(const x of list as RecordItem[])if(typeof x?.id==="string"&&!all.has(x.id))all.set(x.id,x);
  // A service that does not know pages yet answers the same lines again.
  if(list.length<SIZE||all.size===before)break;
 }
 return [...all.values()];
}
export const inUse=(items:readonly RecordItem[],type:string)=>items.filter(i=>i.recordType===type&&i.status==="PUBLISHED");
/** A template is named in both languages, "Medical report / Rapport médical": the reader's half. */
export function templateName(title:string,lang:"en"|"fr"):string{const [en,fr]=title.split(" / ").map(x=>x.trim());return lang==="fr"&&fr?fr:en||title;}
/** The template a name stands for: its whole title or either half. */
export function sameTemplate(title:string,name:string):boolean{
 const plain=(v:string)=>v.trim().toLowerCase(),want=plain(name);
 return !!want&&[title,...title.split(" / ")].some(x=>plain(x)===want);
}
