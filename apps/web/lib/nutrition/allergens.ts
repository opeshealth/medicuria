/**
 * The allergies a diet order has to respect, as the nutrition service holds them, and their names in words. An allergy list that was not read, was
 * withdrawn or was never recorded is "unknown". It is never shown, and never sent, as "no allergy".
 */
export type Recorded={state:"listed";codes:string[];at:string|null}|{state:"none";at:string|null}|{state:"unknown"}
 /** Allergies the kitchen has no code for, in the words of the record; version: the one a person confirms. */
 |{state:"words";words:string[];version:number;at:string|null};
type InWords={allergyWords?:unknown;allergyWordsVersion?:unknown;sourceVersion?:unknown;verifiedAt?:unknown};
/** The allergies in words of a worklist line or of a patient's detail; null when there are none or they cannot be confirmed. */
function inWords(data:object):Recorded|null{
 const nested=(data as {allergiesInWords?:unknown}).allergiesInWords;
 const x=(Array.isArray(nested)?nested[0]:data) as InWords|undefined,version=Number(x?.allergyWordsVersion??x?.sourceVersion);
 const words=Array.isArray(x?.allergyWords)?x.allergyWords.filter((w):w is string=>typeof w==="string"&&!!w.trim()):[];
 return words.length&&version>=1?{state:"words",words,version,at:typeof x?.verifiedAt==="string"?x.verifiedAt:null}:null;
}
type Snapshot={allergenCodes?:unknown;noKnownAllergies?:unknown;allergyVerifiedAt?:unknown;verifiedAt?:unknown};

/** Reads a line of the worklist (the codes on the line itself) or the patient's detail (one entry under "allergies"). */
export function recordedAllergies(data:unknown):Recorded{
 if(!data||typeof data!=="object")return {state:"unknown"};
 const said=inWords(data);
 if(said)return said;
 const nested=(data as {allergies?:unknown}).allergies;
 const x=(Array.isArray(nested)?nested[0]:data) as Snapshot|undefined;
 if(!x||!Array.isArray(x.allergenCodes))return {state:"unknown"};
 const codes=x.allergenCodes.filter((c):c is string=>typeof c==="string"&&!!c),when=x.allergyVerifiedAt??x.verifiedAt,at=typeof when==="string"?when:null;
 if(codes.length)return {state:"listed",codes,at};
 return x.noKnownAllergies===true?{state:"none",at}:{state:"unknown"};
}

/** The usual food allergens by code. Another code is written out in plain letters. */
const NAMES:Record<string,readonly [string,string]>={
 PEANUT:["Peanut","Arachide"],PEANUTS:["Peanut","Arachide"],TREE_NUT:["Tree nuts","Fruits à coque"],TREE_NUTS:["Tree nuts","Fruits à coque"],NUTS:["Nuts","Fruits à coque"],
 MILK:["Milk","Lait"],LACTOSE:["Lactose","Lactose"],EGG:["Egg","Œuf"],EGGS:["Egg","Œuf"],FISH:["Fish","Poisson"],SHELLFISH:["Shellfish","Fruits de mer"],
 CRUSTACEAN:["Crustaceans","Crustacés"],CRUSTACEANS:["Crustaceans","Crustacés"],MOLLUSC:["Molluscs","Mollusques"],SOY:["Soya","Soja"],SOYA:["Soya","Soja"],
 WHEAT:["Wheat","Blé"],GLUTEN:["Gluten","Gluten"],SESAME:["Sesame","Sésame"],MUSTARD:["Mustard","Moutarde"],CELERY:["Celery","Céleri"],LUPIN:["Lupin","Lupin"],
 SULPHITE:["Sulphites","Sulfites"],SULPHITES:["Sulphites","Sulfites"],
};
export const allergenKnown=(code:string):boolean=>Object.hasOwn(NAMES,code);
export function allergenName(code:string,lang:"en"|"fr"):string{
 const n=NAMES[code];
 return n?n[lang==="fr"?1:0]:code.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
}
export const allergenNames=(codes:readonly string[],lang:"en"|"fr"):string=>[...new Set(codes.map(c=>allergenName(c,lang)))].join(", ");

/** Words a person typed, separated by commas or lines, as the codes the service keeps. A name in either language gives its code ("lait" is MILK). */
export function codesOfWords(text:string):string[]{
 const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/œ/gi,"oe").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
 return [...new Set(text.split(/[,;\n]+/).map(plain).filter(Boolean).map(p=>p==="NOIX"?"NUTS":NAMES[p]?p:Object.keys(NAMES).find(k=>NAMES[k].some(n=>plain(n)===p))??p))];
}
/** What the order leaves out: every recorded allergy, always, and what the dietitian added. */
export const excludedOf=(r:Recorded,extra:readonly string[]):string[]=>[...new Set([...(r.state==="listed"?r.codes:[]),...extra])];

export type AllergyWords={notes:string[];warn?:string};
/** What the form says about the allergies of the chosen patient. */
export function allergyWords(r:Recorded|null,lang:"en"|"fr",day:(iso:string)=>string):AllergyWords{
 const fr=lang==="fr";
 if(!r)return {notes:[],warn:fr?"Les allergies n'ont pas pu être lues. Cela ne veut pas dire que le patient n'en a pas. Vérifiez son dossier avant de prescrire."
  :"The allergies could not be read. This does not mean the patient has none. Check the patient's record before you prescribe."};
 if(r.state==="unknown")return {notes:[],warn:fr?"Les allergies de ce patient ne sont pas vérifiées. Le régime peut être écrit, mais il ne sera approuvé qu'une fois les allergies vérifiées dans le dossier."
  :"The allergies of this patient are not verified. The diet can be written, but it is approved only once the allergies are verified in the patient's record."};
 const when=r.at?(fr?" (vérifié le ":" (verified ")+day(r.at)+")":"";
 // Words are shown as an alarm: the system compares nothing here, the person does.
 if(r.state==="words")return {notes:[],warn:fr?"Allergies du patient, à comparer par vous-même : "+r.words.join(", ")+when+". Le système ne peut pas les vérifier dans le régime. En approuvant, vous confirmez que le régime les respecte."
  :"Allergies of the patient, for you to compare: "+r.words.join(", ")+when+". The system cannot check them in the diet. By approving, you confirm that the diet respects them."};
 if(r.state==="none")return {notes:[(fr?"Aucune allergie connue":"No known allergies")+when+"."]};
 return {notes:[(fr?"Allergies enregistrées, toujours exclues du régime : ":"Recorded allergies, always left out of the diet: ")+allergenNames(r.codes,lang)+when+"."]};
}
/** The refusal of the clinical check, naming what is missing. Null: another refusal. */
export function allergyRefusal(code:string,details:readonly string[],lang:"en"|"fr"):string|null{
 const fr=lang==="fr";
 if(code==="allergen_not_excluded"&&details.length)return fr
  ?"Refusé : le patient est allergique et le régime n'exclut pas : "+allergenNames(details,lang)+". Modifiez le régime ou annulez-le et écrivez-en un nouveau."
  :"Refused: the patient is allergic and the diet does not leave out: "+allergenNames(details,lang)+". Change the diet, or cancel it and write a new one.";
 if(code==="allergy_words_confirmation_required")return fr
  ?"Pas encore approuvé : lisez les allergies du patient ("+details.join(", ")+"), puis rouvrez l'approbation et confirmez.":"Not approved yet: read the allergies of the patient ("+details.join(", ")+"), then open the approval again and confirm.";
 // A replacement food is compared by code only: allergies written in words cannot be checked against it.
 if(code==="substitution_allergen_conflict"&&details.includes("ALLERGY_UNKNOWN"))return fr
  ?"Refusé : les allergies du patient ne sont pas vérifiées, ou elles sont seulement écrites en mots. Un aliment de remplacement demande des allergies choisies dans la liste.":"Refused: the allergies of the patient are not verified, or they are only written in words. A replacement food needs allergies chosen from the list.";
 if(code==="allergy_reconciliation_required"&&details.includes("ALLERGY_UNKNOWN"))return fr
  ?"Refusé : les allergies du patient ne sont pas vérifiées. Vérifiez-les dans son dossier, puis approuvez.":"Refused: the allergies of the patient are not verified. Verify them in the patient's record, then approve.";
 if(code==="allergy_reconciliation_required"&&details.includes("ALLERGY_OUTDATED"))return fr
  ?"Refusé : les allergies du patient ont été vérifiées il y a trop longtemps. Confirmez-les dans son dossier, puis approuvez.":"Refused: the allergies of the patient were verified too long ago. Confirm them in the patient's record, then approve.";
 return null;
}
