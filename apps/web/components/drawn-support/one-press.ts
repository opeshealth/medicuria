/**
 * One press opens the form (owner, 24 Dec): a button that names a step leads to the form of THAT record, never to a list or a page where the same button
 * must be pressed again. The address carries it: ?record=<the record>&do=next opens the first step this person may take on it, ?do=new opens the form
 * for a new record. The page reads "do" once and takes it out of the address, so a refresh does not open the form a second time.
 * Nothing is ever saved by an address: it only opens a form, and a step that asks nothing waits for the person's own press.
 */
export const NEXT="next",NEW="new";

/** The address of a page with a record and the form to open there. A page address may already carry a question ("?role=kitchen"). */
export function pressHref(page:string,record?:string|null,press:string=record?NEXT:NEW):string{
 const at=page.indexOf("?"),query=new URLSearchParams(at<0?"":page.slice(at+1));
 if(record)query.set("record",record);
 query.set("do",press);
 return (at<0?page:page.slice(0,at))+"?"+query;
}
/** The form for a new record about one item: a tray for this meal, a treatment plan for this case. The page fills that item in; the person checks and saves. */
export const pressFor=(page:string,about:string):string=>pressHref(page,null,NEW)+"&for="+encodeURIComponent(about);
/** The same address once the form is open. */
export function pressDone(address:string):string{
 const url=new URL(address,"http://page");
 url.searchParams.delete("do");url.searchParams.delete("for");
 return url.pathname+url.search+url.hash;
}
/** The home lists name a record "form-<id>", "check-<id>" and so on, to keep the kinds apart; the register knows it by the id alone. */
export const recordOfItem=(key:string):string=>key.replace(/^(?:assign-|start-|form-|check-|cost-|in-)+/,"");

/** A step whose own press is the whole of it: listed by the register as quick, and with nothing to fill in, no reason and no second person. */
export function isQuick(step:{id:string;reason:boolean;confirm:boolean;second:boolean},quick:readonly string[]|undefined,asks:boolean):boolean{
 return !!quick?.includes(step.id)&&!step.reason&&!step.confirm&&!step.second&&!asks;
}
/** What may be written into a field without the person: an empty one, or one that still holds what was written for them before. Their own words stay. */
export const mayFill=(now:string,given:string|undefined):boolean=>!now.trim()||(given!==undefined&&now===given);
