/**
 * The paper of a printed register ("Print list" of drawings 16 to 20) and of a record, under the universal letterhead and footer
 * (0-letterhead.html, components/print/letterhead-model.ts). Plain HTML for a print frame; every value is escaped and a value that was not
 * recorded says so in words. The sheet is marked as a working copy: it is not a signed or released document.
 */
import {letterheadHtml,type LetterheadModel} from "../print/letterhead-model";
import {W,type Lang} from "./support-text";

export type PaperSection={heading:string;rows:[string,string|null|undefined][]};
export type PaperTable={columns:string[];rows:(string|null|undefined)[][]};
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
const filled=(v:string|null|undefined)=>v!==null&&v!==undefined&&String(v).trim()!=="";

export function paperHtml(x:{lang:Lang;title:string;hospital:LetterheadModel;printedAt:string;sections?:PaperSection[];table?:PaperTable;warning?:string|null;landscape?:boolean}):string{
 const w=W[x.lang],lh=letterheadHtml(x.hospital,x.landscape?"a4-landscape":"a4",x.lang);
 const value=(v:string|null|undefined)=>filled(v)?"<strong>"+esc(String(v))+"</strong>":"<em>["+esc(w.missing)+"]</em>";
 const sections=(x.sections??[]).map(s=>"<section><h2>"+esc(s.heading)+"</h2><table>"+s.rows.map(([k,v])=>"<tr><th scope=\"row\">"+esc(k)+"</th><td>"+value(v)+"</td></tr>").join("")+"</table></section>").join("");
 const table=x.table?"<table class=\"reg\"><thead><tr>"+x.table.columns.map(c=>"<th scope=\"col\">"+esc(c)+"</th>").join("")+"</tr></thead><tbody>"+
  x.table.rows.map(r=>"<tr>"+r.map(c=>"<td>"+(filled(c)?esc(String(c)):"<em>["+esc(w.missing)+"]</em>")+"</td>").join("")+"</tr>").join("")+"</tbody></table>":"";
 return "<!DOCTYPE html><html lang=\""+x.lang+"\"><head><meta charset=\"utf-8\"><title>"+esc(x.title)+"</title><style>"+
  "@page{size:A4 "+(x.landscape?"landscape":"portrait")+";margin:14mm}body{font:12px/1.45 system-ui,sans-serif;color:#000;background:#fff;margin:0}"+
  ".mark{border:1px solid #000;padding:4px 8px;font-weight:700;margin:0 0 12px}h2{font-size:14px;margin:16px 0 6px}"+
  "table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:4px 6px;text-align:left;vertical-align:top}td{white-space:pre-line}th[scope=row]{width:40%;font-weight:600}"+
  ".warn{border:2px solid #000;padding:6px 8px;font-weight:700}section,tr{break-inside:avoid}"+lh.css+
  "</style></head><body class=\"mc-lh-paper\">"+lh.watermark+lh.head+"<p class=\"mark\">"+esc(w.workingCopy)+"</p>"+lh.title(x.title)+
  (x.warning?"<p class=\"warn\" role=\"alert\">"+esc(x.warning)+"</p>":"")+sections+table+lh.foot({printedAt:x.printedAt})+"</body></html>";
}

/**
 * How the paper lies in its frame on the screen: its margins are print margins (@page), so without this the content touched the edges of the window
 * and a phone squeezed the page. The page keeps its real width (A4, or A4 landscape) with the same margins, and is made smaller as a whole when the
 * frame is narrower. Screen rules only: what is printed does not change.
 */
const SCREEN_PAGE="<style data-screen-page=\"\">@media screen{html{background:#E9EEF3}body{--sheet:794px;box-sizing:border-box;width:var(--sheet);min-height:1123px;margin:12px auto!important;padding:14mm;border:1px solid #CBD2D5;background:#fff;zoom:min(1,tan(atan2(100vw - 28px,var(--sheet))))}"+
 "body:has(>.mc-lh-a4-landscape){--sheet:1123px;min-height:794px}}</style>";
export const onScreenPaper=(html:string):string=>html.includes("</head>")?html.replace("</head>",()=>SCREEN_PAGE+"</head>"):html;

/** The on-screen reading of the same content: sections of label and value, or one table. Letterhead, marks and footer are left out. */
export function screenSections(x:{sections?:PaperSection[];table?:PaperTable}):PaperSection[]{
 if(!x.table)return x.sections??[];
 // A report has both: its sections first, then the rows of its table.
 const cols=x.table.columns;
 return [...(x.sections??[]),...x.table.rows.map((r,i)=>({heading:String(r[0]??i+1),rows:cols.slice(1).map((c,j)=>[c,r[j+1]] as [string,string|null|undefined])}))];
}
