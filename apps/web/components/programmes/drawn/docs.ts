import type {PreviewContent} from "../../drawn-support/DualPreview";
import type {Screen} from "../../../lib/programmes/drawn/spec.generated.ts";
import type {Item} from "../../../lib/programmes/drawn/connectors.ts";
import {fieldLabel,pick,showValue,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {stateLabel} from "../../../lib/programmes/drawn/connectors.ts";
import {W} from "../../../lib/programmes/drawn/words";

/** The register of one drawn page ("Print list" and the Reports "Register"): the same columns and rows the page shows, nothing added. */
export function registerDoc(s:Screen,rows:Item[],lang:Lang):PreviewContent{
 const w=W[lang],cols=s.f.slice(0,3);
 return {title:pick(s.n,lang),landscape:true,table:{columns:["N°",...cols.map(c=>fieldLabel(c,lang)),w.state],
  rows:rows.map(r=>[r.ref||r.id,...cols.map(c=>showValue(c,r.v[c.k],lang,w)),stateLabel(r.st,lang).text])}};
}
/**
 * One record as a sheet: every drawn field and its state, then the history (only what the service returned; none when no service gives it)
 * and the two signature lines the drawing prints (regDoc): prepared by and checked by, a line to sign on paper.
 * An empty value shows as the em dash (logic.showValue); it prints as a missing mark, not as text.
 */
export function recordDoc(s:Screen,r:Item,lang:Lang,history?:{at:string;what:string;note?:string}[]|null):PreviewContent{
 const w=W[lang];
 // Typed loosely so the history and signature sections can follow the details section.
 const sections:{heading:string;rows:[string,string|null][]}[]=[
  {heading:w.details,rows:[[w.state,stateLabel(r.st,lang).text] as [string,string|null],...s.f.map(f=>[fieldLabel(f,lang),showValue(f,r.v[f.k],lang,w)==="—"?null:showValue(f,r.v[f.k],lang,w)] as [string,string|null])]}];
 if(history&&history.length)sections.push({heading:w.history,rows:history.map(h=>[h.at,h.what+(h.note?" · "+h.note:"")] as [string,string|null])});
 // Signature lines as drawn: French first with the English under it, whatever the screen language.
 sections.push({heading:"Signatures",rows:[["Établi par · Prepared by","______________________"],["Vérifié par · Checked by","______________________"]]});
 return {title:pick(s.n,lang)+" - "+(r.ref||r.id),sections};
}
