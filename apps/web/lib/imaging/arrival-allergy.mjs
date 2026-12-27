/**
 * An allergy the patient tells at the scan goes to the allergy record (M07), because the prescriber and the medicine checks read that record and not the
 * imaging answers. It is saved as unconfirmed, as the ward does; a clinician assesses it afterwards.
 */
const KNOWN={contrast:/contrast/i,latex:/latex/i};
const WORD={contrast:["Contrast medium","Produit de contraste"],latex:["Latex","Latex"]},MEDICINE=["Medicine (name not given)","Médicament (nom non précisé)"];
/** What the answers name: the substances to save, and those only a person can add because nobody wrote which medicine it is. known: the words of the allergy record. */
export function toldAllergies(a,medicines,known,lang){
 const i=lang==="fr"?1:0,has=String(known??"").toLowerCase(),save=[],ask=[];
 for(const k of ["contrast","latex"])if(a[k]==="Yes"&&!KNOWN[k].test(has))save.push(WORD[k][i]);
 if(a.drugs==="Yes"){
  const names=[...new Set(String(medicines??"").split(/[,;\n]+/).map(x=>x.trim().slice(0,200)).filter(Boolean))];
  if(!names.length)ask.push(MEDICINE[i]);
  const listed=has.split(/[,;]+/).map(x=>x.replace("(!)","").trim()).filter(Boolean);
  save.push(...names.filter(n=>!listed.includes(n.toLowerCase())));
 }
 return {save,ask};
}
/** Saves each substance on its own and returns those that are NOT on the record afterwards. After a lost or 5xx reply the same command is sent once more. */
export async function saveToldAllergies({patientId,substances,newId,call}){
 const missing=[];
 for(const text of substances){
  const body={commandId:newId(),type:"allergy",verificationStatus:"unconfirmed",sourceType:"PATIENT",substance:{text}};let saved=false;
  for(let i=0;i<2&&!saved;i++){
   try{const r=await call("POST","record/"+patientId.toLowerCase(),{body});saved=r.ok||r.error==="duplicate_active_entry";if(!saved&&r.status>0&&r.status<500)break;}catch{/* no reply: once more */}
  }
  if(!saved)missing.push(text);
 }
 return missing;
}
