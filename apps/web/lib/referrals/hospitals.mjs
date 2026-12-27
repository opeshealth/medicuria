/** The hospitals patients are referred to (referrals-core V568): what the service answers, how one is named, and what a new entry needs. */
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const text=v=>typeof v==="string"?v:"";
/** The list as read, or null when the answer is not a list. An entry that cannot be read is left out. */
export function parseHospitals(body){
 if(!Array.isArray(body))return null;
 return body.flatMap(h=>{
  const id=text(h?.hospitalId).toLowerCase(),name=text(h?.name).trim();
  return ID.test(id)&&name?[{id,name,town:text(h.town),phone:text(h.phone),active:h.active!==false,version:Number.isSafeInteger(h.version)?h.version:1,
   // Only a clear yes counts: otherwise nobody would telephone a hospital that receives nothing.
   onMedicuria:h.onMedicuria===true}]:[];
 });
}
/** "Name, Town": what is shown and printed. The telephone number is added only where the reader chooses or calls. */
export const hospitalName=h=>h.town?h.name+", "+h.town:h.name;
/** The name of a recorded receiving hospital; an identifier the list does not know stays as recorded, so nothing is hidden. */
export function hospitalNameOf(hospitals,recorded){
 const key=text(recorded).toLowerCase(),found=(hospitals??[]).find(h=>h.id===key);
 return found?hospitalName(found):text(recorded);
}
/** What to send for a new or changed entry, or null when the name is missing or the telephone number holds letters. */
export function hospitalBody(form){
 const tidy=v=>text(v).trim().replace(/\s+/g," "),name=tidy(form.name),town=tidy(form.town),phone=tidy(form.phone);
 return name.length>=2&&name.length<=160&&town.length<=80&&phone.length<=40&&/^[0-9+() ./-]*$/.test(phone)&&!/[<>]/.test(name+town)?{name,town,phone}:null;
}
