/** What a safety check found, in words, for the question "why prescribe it anyway". The service decides; this only reads and words it. */
const UNCODED="UNCODED_ALLERGY_NOT_EVALUATED";
/** The findings of the newest assessment that ask for a reason: not a note, and not a check that could not be made (that one has its own tick). */
export function stopFindings(detail){
 const list=Array.isArray(detail?.assessments)?detail.assessments[0]?.findings:null;
 return (Array.isArray(list)?list:[]).filter(f=>f&&typeof f.code==="string"&&f.severity!=="INFO"&&f.severity!=="INDETERMINATE").map(f=>({code:f.code,severity:String(f.severity??"")}));
}
/** One line for each finding. An allergy written in words is named with every recorded allergy, because the system cannot tell which one matters. */
export function stopLines(findings,allergies,fr,word){
 const lines=[...new Set((findings??[]).map(f=>f.code))].map(code=>code!==UNCODED?word(code)
  :(fr?"Une allergie est écrite en toutes lettres : le système ne peut pas la comparer à ce médicament. Comparez vous-même.":"An allergy is written in words: the system cannot compare it with this medicine. Compare it yourself.")
   +(allergies?.length?(fr?" Allergies enregistrées : ":" Recorded allergies: ")+allergies.join(", ")+".":""));
 return lines.length?lines:[fr?"Une règle de sécurité de l’hôpital a arrêté cette prescription.":"A safety rule of the hospital stopped this prescription."];
}
