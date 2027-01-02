/**
 * Why a laboratory result was not compared with a critical limit, in words. Such a result raises no critical alert, so the person who validates it and
 * the doctor who reads it are told. The laboratory service decides (criticalCheck, criticalCheckReason); nothing is judged here.
 */
const WORDS={
 WORD_RESULT:{warn:true,en:()=>"Not evaluated: a result in words raises no critical alert by itself. Read it yourself.",fr:()=>"Non évalué : un résultat en mots ne déclenche pas d’alerte critique de lui-même. Lisez-le vous-même."},
 OTHER_UNIT:{warn:true,en:u=>"Not evaluated: the critical limit is in another unit"+(u?" than "+u:"")+", so no critical alert was raised.",fr:u=>"Non évalué : la limite critique est dans une autre unité"+(u?" que "+u:"")+", donc aucune alerte critique."},
 NO_LIMIT:{warn:false,en:()=>"Not evaluated: no critical limit is set for this test.",fr:()=>"Non évalué : aucune limite critique n’est définie pour cet examen."},
};
/** Whether the laboratory may still mark this result critical: it has a value, is current, and no alert was raised for it. */
export const canMarkCritical=row=>!!row&&row.valueKind!=="NOT_PERFORMED"&&(row.status==="ENTERED"||row.status==="VERIFIED")&&row.criticalCheck!=="MARKED"&&!String(row.interpretation??"").startsWith("CRITICAL");
/** What the laboratory must do itself, because nobody else is warned. */
const JUDGE={en:" Judge the value and phone the doctor yourself.",fr:" Jugez la valeur et téléphonez vous-même au médecin."};
/** laboratory: said to the person who validates or releases, with what they must do. @returns {{words:string,warn:boolean}|null} null when the result was checked, or when the test was not done. */
export function criticalGap(row,lang,laboratory=false){
 if(!row||row.valueKind==="NOT_PERFORMED")return null;
 if(row.criticalCheck==="MARKED")return {words:lang==="fr"?"Marqué critique par le laboratoire. Le médecin est prévenu.":"Marked critical by the laboratory. The doctor is told.",warn:true};
 let why=row.criticalCheck==="NOT_EVALUATED"?row.criticalCheckReason:null;
 // An older service does not send the check: its NOT_EVALUATED still means that nothing was compared.
 if(row.criticalCheck===undefined&&row.interpretation==="NOT_EVALUATED")why=row.valueKind==="TEXT"?"WORD_RESULT":"NO_LIMIT";
 if(!why)return null;
 const w=WORDS[why]??WORDS.NO_LIMIT,l=lang==="fr"?"fr":"en";
 return {words:w[l](typeof row.unit==="string"?row.unit:"")+(laboratory&&w!==WORDS.WORD_RESULT?JUDGE[l]:""),warn:laboratory||w.warn};
}
