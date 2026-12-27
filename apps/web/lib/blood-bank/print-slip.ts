/**
 * Blood bank printables (W5-08): the crossmatch verification worksheet, the issue slip and the suspected transfusion reaction report of the blood
 * bank catalogue (templates HT-BLO-005, HT-BLO-006 and HT-BLO-008), filled from the live record of one unit, for the one print preview
 * (components/print). Every value comes from the blood bank service; a value that is not recorded says so in words and is never left blank or
 * invented. The sheet is marked as a working copy: it is not a signed or released document.
 */
import type {PrintDoc} from "../../components/print/print-doc.ts";
export type SlipLang="en"|"fr";
export type SlipKind="CROSSMATCH"|"ISSUE"|"REACTION";
export const SLIP_TEMPLATE:Record<SlipKind,string>={CROSSMATCH:"HT-BLO-005",ISSUE:"HT-BLO-006",REACTION:"HT-BLO-008"};
export type SlipValue=string|null|undefined;
export type SlipSection={heading:string;rows:[string,SlipValue][]};
export type SlipInput={kind:SlipKind;lang:SlipLang;title:string;sections:SlipSection[];warning?:string|null};
const WORDS={
 en:{mark:"WORKING COPY - NOT A SIGNED OR RELEASED DOCUMENT",missing:"[Not recorded]",form:"Form"},
 fr:{mark:"COPIE DE TRAVAIL - DOCUMENT NI SIGNÉ NI DÉLIVRÉ",missing:"[Non renseigné]",form:"Formulaire"},
} as const;
/** The complete paper of one slip. */
export function slipDoc(x:SlipInput):PrintDoc{
 const w=WORDS[x.lang];
 return {kind:"document",title:x.title,meta:[[w.form,SLIP_TEMPLATE[x.kind]]],status:w.mark,warnings:x.warning?[{text:x.warning,tone:"critical"}]:undefined,
  sections:x.sections.map(s=>({type:"facts",title:s.heading,rows:s.rows.map(([k,v])=>[k,v?.trim()?v:w.missing])})),
  record:{kind:"REGISTER_PRINT",title:x.title}};
}
