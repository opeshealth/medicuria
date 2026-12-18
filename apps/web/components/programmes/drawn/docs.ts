import type {PreviewContent} from "../../drawn-support/DualPreview";
import type {Screen} from "../../../lib/programmes/drawn/spec.generated.ts";
import type {Item} from "../../../lib/programmes/drawn/connectors.ts";
import {fieldLabel,pick,showValue,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {stateLabel} from "../../../lib/programmes/drawn/connectors.ts";
import {W} from "../../../lib/programmes/drawn/words";

/** The register of one drawn page ("Print list" and the Reports "Register"): the same columns and rows the page shows, nothing added. */
export function registerDoc(s:Screen,rows:Item[],lang:Lang):PreviewContent{
 const w=W[lang],cols=s.f.slice(0,3);
 return {title:pick(s.n,lang),landscape:true,table:{columns:[w.what,...cols.map(c=>fieldLabel(c,lang)),w.state],
  rows:rows.map(r=>[r.ref||r.id,...cols.map(c=>showValue(c,r.v[c.k],lang,w)),stateLabel(r.st,lang).text])}};
}
/** One record as a sheet: every drawn field, and its state. The history is only what the service returned. */
export function recordDoc(s:Screen,r:Item,lang:Lang):PreviewContent{
 const w=W[lang];
 return {title:pick(s.n,lang)+" - "+(r.ref||r.id),sections:[
  {heading:w.details,rows:[[w.state,stateLabel(r.st,lang).text],...s.f.map(f=>[fieldLabel(f,lang),showValue(f,r.v[f.k],lang,w)==="-"?null:showValue(f,r.v[f.k],lang,w)] as [string,string|null])]}]};
}
