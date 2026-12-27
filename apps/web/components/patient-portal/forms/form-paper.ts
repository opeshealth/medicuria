/** A public blank form (DOC-M18-*) as a paper: the form's own sections, with lines, boxes and tables to fill in by hand. It holds no patient data. */
import {escapeText as esc} from "../../print/print-text";
import type {PrintDoc,Section} from "../../print/print-doc";
import type {M18DocId} from "../../../lib/patient-portal/documents";
import {BLANK_FORMS,type Block} from "./blank-forms";
import {FRAME_TEXT,SIGN,type FormLocale} from "./form-words";

const CSS=".mp-form{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px;padding-bottom:10px}.mp-form>.w{grid-column:1/-1}.mp-form .l{display:block;font-weight:600;font-size:var(--small)}.mp-form i{display:block;height:24px;border-bottom:1px solid var(--print-muted)}"
 +".mp-form ul{display:flex;flex-wrap:wrap;gap:6px 20px;list-style:none;padding-top:4px}.mp-form li::before{content:\"\";display:inline-block;width:13px;height:13px;border:1px solid var(--print-ink);margin-right:7px;vertical-align:-2px}"
 +".mp-form table{width:100%;border-collapse:collapse;margin-top:4px}.mp-form :is(th,td){border:1px solid var(--print-muted);padding:4px 6px;text-align:left;font-size:var(--small)}.mp-form td{height:26px}.mp-form .s{display:grid;margin-top:4px;grid-auto-flow:column;grid-auto-columns:1fr;gap:18px}";
const line=(label:string,lines=1,wide=false)=>'<div'+(wide?' class="w"':"")+'><span class="l">'+esc(label)+"</span>"+"<i></i>".repeat(lines)+"</div>";
function block(b:Block,l:FormLocale):string{
 switch(b.kind){
  case "line":return line(b.label[l],b.lines,b.wide);
  case "ticks":return '<div class="w"><span class="l">'+esc(b.label[l])+"</span><ul>"+b.options.map(o=>"<li>"+esc(o[l])+"</li>").join("")+"</ul></div>";
  case "table":return '<div class="w"><span class="l">'+esc(b.caption[l])+"</span><table><thead><tr>"+b.columns.map(c=>"<th>"+esc(c[l])+"</th>").join("")+"</tr></thead><tbody>"+("<tr>"+"<td></td>".repeat(b.columns.length)+"</tr>").repeat(b.rows??4)+"</tbody></table></div>";
  case "signature":return '<div class="w"><span class="l">'+esc(b.who[l])+'</span><div class="s">'+[...(b.name?[SIGN[l].name]:[]),SIGN[l].signature,SIGN[l].date].map(x=>line(x)).join("")+"</div></div>";
  case "note":return '<p class="w">'+esc(b.text[l])+"</p>";
 }
}
export function formPaper({docId,locale,title,version}:{docId:M18DocId;locale:FormLocale;title:string;version:string}):PrintDoc{
 const form=BLANK_FORMS[docId],t=FRAME_TEXT[locale];
 return {kind:"document",title,number:docId,meta:[[t.version,version]],status:t.blank,business:true,record:"none",file:docId,
  sections:[{type:"text",text:form.subtitle[locale]},...form.sections.map((s):Section=>({type:"drawing",title:s.title[locale],css:CSS,html:'<div class="mp-form">'+s.blocks.map(b=>block(b,locale)).join("")+"</div>"}))]};
}
