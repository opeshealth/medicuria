/** Text made safe for markup, and the words the engine writes itself. */
import type {PaperLang,Say} from "./print-doc.ts";
import {words} from "./print-doc.ts";
import {meaningOf,type Tone} from "./print-colours.ts";

export const escapeText=(v:string)=>v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
/** Markup of a value with its meaning: a box in the colour of the meaning, or a red figure. The styles are the engine's. */
export const marked=(html:string,tone?:Tone,negative=false)=>tone?`<span class="mp-tone mp-is-${meaningOf(tone)}">${html}</span>`:negative?`<span class="mp-neg">${html}</span>`:html;
const W={
 number:{en:"No.",fr:"N°"},date:{en:"Date",fr:"Date"},period:{en:"Period",fr:"Période"},filters:{en:"Filters",fr:"Filtres"},none:{en:"Nothing recorded.",fr:"Rien d’enregistré."},
 scan:{en:"Scan to verify",fr:"Scannez pour vérifier"},code:{en:"Verification code",fr:"Code de vérification"},confidential:{en:"Confidential: protected medical information.",fr:"Confidentiel : informations médicales protégées."},
 printed:{en:"Printed",fr:"Imprimé le"},printedBy:{en:"Printed by",fr:"Imprimé par"},copy:{en:"Copy",fr:"Exemplaire"},page:{en:"Page",fr:"Page"},
 prepared:{en:"Prepared by",fr:"Établi par"},stamp:{en:"Signature and stamp",fr:"Signature et cachet"},hint:{en:"Name, signature, date",fr:"Nom, signature, date"},
} satisfies Record<string,Say>;
/** One of the engine's own words. */
export const own=(k:keyof typeof W,lang:PaperLang)=>words(W[k],lang," · ");
