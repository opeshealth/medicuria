/**
 * Words of the diet, kitchen and equipment registers in both languages. The services keep codes; staff read words, French ones on a French page.
 */
import {enumLabel} from "../nutrition/i18n.ts";
import {bi,lg} from "../../components/support-clinics/register/text.ts";

const plain=(code:string)=>code.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
/** Codes of the equipment contract (medicuria-m23-maintenance-v1.yaml) in French; the English words are the code itself, written plainly. */
const EQUIPMENT_FR:Record<string,string>={
 OUT_OF_SERVICE_HOLD:"Mis hors service",SAFETY_RECALL:"Rappel de sécurité",
 SUSPECTED_FAULT:"Panne suspectée",FAILED_SAFETY_TEST:"Essai de sécurité échoué",INTERNAL_SAFETY_CONCERN:"Doute sur la sécurité, signalé en interne",
 MANUFACTURER_RECALL:"Rappel du fabricant",REGULATOR_NOTICE:"Avis de l'autorité",
 SUPPLIER_REPORT:"Rapport du fournisseur",ENGINEER_CERTIFICATE:"Certificat d'ingénieur",MANUFACTURER_BULLETIN:"Bulletin du fabricant",
 SCRAP:"Mise au rebut",RECYCLE:"Recyclage",DONATE:"Don",RETURN_TO_SUPPLIER:"Retour au fournisseur",TRANSFER:"Transfert",
};
/**
 * What the register says about a piece of equipment. A safety hold does not change the equipment's own state, so the open holds are read beside it:
 * equipment marked unsafe is never shown as accepted. Retired equipment stays retired.
 */
export const equipmentState=(state:string,id:string,unsafe:ReadonlySet<string>):string=>(state==="OK"||state==="PENDING")&&unsafe.has(id)?"ALERT":state;
/** One code of a group ("diet", "texture", "meal", "severity", "incidentType", "identity", "equipment") as [English, French]. */
export function pairOf(group:string,code:string):readonly [string,string]{
 const en=plain(code);
 if(group==="equipment")return [en,EQUIPMENT_FR[code]??en];
 const fr=enumLabel("fr",group,code);
 return [en,fr===code?en:fr];
}
/** The same, as one stored value that the register splits by language. Nothing for a missing code. */
export const said=(group:string,code:string|null|undefined):string=>{if(!code)return "";const [en,fr]=pairOf(group,code);return en===fr?en:bi(en,fr);};
/** Several values, each in one or both languages, joined in each language. A plain join would mix the two. */
export function joined(parts:readonly string[],sep=", "):string{
 const has=parts.filter(Boolean),en=has.map(x=>lg(x,"en")).join(sep),fr=has.map(x=>lg(x,"fr")).join(sep);
 return en===fr?en:bi(en,fr);
}

/**
 * How many meals to cook. The service counts the same meals three times over: by diet with texture, by diet ("DIET:") and in all ("TOTAL").
 * Only the total is the number of portions; adding everything up would send three trays for each patient.
 */
export function portionCount(portions:Record<string,number>|null|undefined):number{
 const p=portions??{};
 if(p.TOTAL!==undefined)return Number(p.TOTAL)||0;
 return Object.entries(p).filter(([k])=>k.startsWith("DIET:")).reduce((n,[,v])=>n+(Number(v)||0),0);
}
/** The diets other than the regular one, with their number of portions. */
export const specialDiets=(portions:Record<string,number>|null|undefined):string=>
 joined(Object.entries(portions??{}).filter(([k])=>k.startsWith("DIET:")&&k!=="DIET:REGULAR").map(([k,n])=>joined([said("diet",k.slice(5)),String(n)]," ")));

/** The fault of a work order as it was reported. When the work is finished the service keeps the findings in the description, and the fault stays in the title. */
export function faultOf(title:string,description:string,asset:string,finished:boolean):string{
 const told=asset&&title.startsWith(asset+": ")?title.slice(asset.length+2):title;
 return finished?told||description:description||told;
}
