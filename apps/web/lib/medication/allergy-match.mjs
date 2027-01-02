/**
 * The medicine of a prescription compared with the recorded allergies by name and family (medication service, `allergyMatches` on the order detail).
 * The service compares; this file only says it in words. No match is never shown as "safe": names can hide an ingredient.
 */
const FAMILY={BETA_LACTAM:["penicillins and related antibiotics","pénicillines et antibiotiques proches"],SULFONAMIDE:["sulfonamides","sulfamides"],NSAID:["anti-inflammatory medicines and aspirin","anti-inflammatoires et aspirine"],
 OPIOID:["opioids","opioïdes"],QUINOLONE:["quinolones","quinolones"],MACROLIDE:["macrolides","macrolides"],TETRACYCLINE:["tetracyclines","tétracyclines"],AMINOGLYCOSIDE:["aminoglycosides","aminosides"],
 NITROIMIDAZOLE:["metronidazole and related medicines","métronidazole et médicaments proches"],LOCAL_ANAESTHETIC:["local anaesthetics","anesthésiques locaux"],QUININE:["quinine and related medicines","quinine et médicaments proches"],ARTEMISININ:["artemisinins","artémisinines"]};
export const REASON_MAX=300;
/** One line for each matching allergy, or an empty list. */
export function matchLines(matches,fr){
 return (Array.isArray(matches)?matches:[]).filter(m=>m&&typeof m.substance==="string").map(m=>{
  const family=FAMILY[m.family]?.[fr?1:0];
  return m.substance+" · "+(m.kind==="SAME_FAMILY"?(fr?"même famille":"same family")+(family?(fr?" : ":": ")+family:""):(fr?"même médicament":"same medicine"));
 });
}
/**
 * The allergies written in free words that the comparison did not recognise. Nothing was found for them, which is not the same as checked: the form says so
 * beside each one and the prescriber compares it.
 */
export function notChecked(allergies,matches){
 const found=new Set((Array.isArray(matches)?matches:[]).map(m=>m?.allergyId));
 return (Array.isArray(allergies)?allergies:[]).filter(a=>a&&a.coded===false&&!found.has(a.allergyId));
}
export const notCheckedWords=fr=>fr?"Écrite en mots libres : non vérifiée automatiquement. Comparez-la vous-même avec le médicament.":"Written in free words: not checked automatically. Compare it with the medicine yourself.";
export const matchReasonReady=reason=>{const n=String(reason??"").trim().length;return n>=2&&n<=REASON_MAX;};
