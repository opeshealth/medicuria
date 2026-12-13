/**
 * Blood bank printables (W5-08): the crossmatch verification worksheet, the issue slip and the suspected transfusion reaction report of the blood
 * bank catalogue (templates HT-BLO-005, HT-BLO-006 and HT-BLO-008), filled from the live record of one unit. The sheet is printed on its own, so
 * the workspace around it is never printed. Every value comes from the blood bank service; a value that is not recorded says so in words and is
 * never left blank or invented. The sheet is marked as a working copy: it is not a signed or released document.
 */
import {letterheadHtml,type LetterheadModel} from "../../components/print/letterhead-model.ts";
export type SlipLang="en"|"fr";
export type SlipKind="CROSSMATCH"|"ISSUE"|"REACTION";
export const SLIP_TEMPLATE:Record<SlipKind,string>={CROSSMATCH:"HT-BLO-005",ISSUE:"HT-BLO-006",REACTION:"HT-BLO-008"};
export type SlipValue=string|null|undefined;
export type SlipSection={heading:string;rows:[string,SlipValue][]};
/** hospital: the universal letterhead (components/print/letterhead.ts), read from the hospital settings. */
export type SlipInput={kind:SlipKind;lang:SlipLang;title:string;hospital:LetterheadModel;sections:SlipSection[];printedAt:string;warning?:string|null};
const WORDS={
 en:{mark:"WORKING COPY - NOT A SIGNED OR RELEASED DOCUMENT",missing:"Not recorded",printed:"Printed",form:"Form"},
 fr:{mark:"COPIE DE TRAVAIL - DOCUMENT NI SIGNÉ NI DÉLIVRÉ",missing:"Non renseigné",printed:"Imprimé le",form:"Formulaire"},
} as const;
export function escapeHtml(v:string):string{
 return v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
}
/** The complete printable document as one HTML string, under the universal letterhead and footer. Flat, A4 portrait. */
export function slipHtml(x:SlipInput):string{
 const w=WORDS[x.lang],e=escapeHtml,lh=letterheadHtml(x.hospital,"a4",x.lang);
 const value=(v:SlipValue)=>v!==null&&v!==undefined&&String(v).trim()!==""?"<strong>"+e(String(v))+"</strong>":"<em>["+e(w.missing)+"]</em>";
 const sections=x.sections.map(s=>"<section><h2>"+e(s.heading)+"</h2><table>"+s.rows.map(([k,v])=>"<tr><th scope=\"row\">"+e(k)+"</th><td>"+value(v)+"</td></tr>").join("")+"</table></section>").join("");
 return "<!DOCTYPE html><html lang=\""+x.lang+"\"><head><meta charset=\"utf-8\"><title>"+e(x.title)+"</title><style>"+
  "@page{size:A4 portrait;margin:14mm}body{font:12px/1.45 system-ui,sans-serif;color:#000;background:#fff;margin:0}"+
  ".form{margin:0 0 8px;text-align:right}.mark{border:1px solid #000;padding:4px 8px;font-weight:700;margin:0 0 12px}h2{font-size:14px;margin:16px 0 6px}"+
  "table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:4px 6px;text-align:left;vertical-align:top}th{width:40%;font-weight:600}"+
  ".warn{border:2px solid #000;padding:6px 8px;font-weight:700}section,tr{break-inside:avoid}"+lh.css+
  "</style></head><body class=\"mc-lh-paper\">"+lh.watermark+lh.head+"<p class=\"form\">"+e(w.form)+" "+e(SLIP_TEMPLATE[x.kind])+" · "+e(w.printed)+" "+e(x.printedAt)+"</p>"+
  "<p class=\"mark\">"+e(w.mark)+"</p>"+lh.title(x.title)+(x.warning?"<p class=\"warn\" role=\"alert\">"+e(x.warning)+"</p>":"")+sections+
  lh.foot({printedAt:x.printedAt})+"</body></html>";
}
