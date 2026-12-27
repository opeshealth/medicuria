/** What a queue ticket says on paper, the same for the reception desk and for the patient who scanned the point: the very large number, the service, then
 * where to go. Never the patient's name. */
import {escapeText} from "../print/print-text";
import type {Cell,Section} from "../print/print-doc";

const CSS=".mp-ticket{text-align:center;padding:2px 0 10px}.mp-ticket b{display:block;font-size:54px;line-height:1.15;font-weight:700;color:var(--navy)}.mp-ticket span{display:block;font-weight:600;font-size:13px}";
export const ticketSections=(yours:string,number:string,service:string,facts:[string,Cell][],keep:string):Section[]=>[
 {type:"drawing",title:yours,html:'<div class="mp-ticket"><b>'+escapeText(number)+"</b><span>"+escapeText(service)+"</span></div>",css:CSS},
 {type:"facts",rows:facts},{type:"text",text:keep}];
