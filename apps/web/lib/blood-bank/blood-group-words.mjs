/**
 * The words for a patient's blood group, the same on the doctor's card, the nurse's record and in maternity. Only the blood bank's verified grouping is
 * a fact; a group a woman told the midwife is shown as told, never as checked.
 */
const W={
 none:["Not typed","Non déterminé"],conflict:["Results disagree: ask the laboratory","Résultats discordants : voir le laboratoire"],
 beyond:["Not among the latest results: ask the blood bank","Pas dans les derniers résultats : demander à la banque de sang"],
 loading:["Reading…","Lecture…"],unread:["Not read","Non lu"],
 verified:["verified by the blood bank","vérifié par la banque de sang"],told:["as told, not checked","déclaré, non vérifié"],
 differs:["Told as {g}: the two differ, ask the blood bank","Déclaré {g} : les deux diffèrent, demander à la banque de sang"],
};
const at=(k,lang)=>W[k][lang==="fr"?1:0];
/** One read of the blood bank in words: the group, or why there is none to show. warn: the reader must do something about it. */
export function groupWords(read,lang){
 if(read?.phase!=="ready")return {text:at(read?.phase==="loading"?"loading":"unread",lang),warn:false};
 const g=read.value;
 return g.kind==="typed"?{text:g.group,warn:false}:{text:at(g.kind,lang),warn:true};
}
/** The group of a woman in maternity: the verified one first, then what she told; warn when the two differ. empty: the words when neither is there. */
export function toldGroupWords(told,read,lang,empty){
 const said=typeof told==="string"&&told.trim()?told.trim():null,g=read?.phase==="ready"?read.value:null,asTold=said?said+" ("+at("told",lang)+")":"";
 if(g?.kind==="typed"){
  const differs=said!==null&&said.toUpperCase()!==g.group.toUpperCase();
  return {text:g.group+" ("+at("verified",lang)+")"+(differs?". "+at("differs",lang).replace("{g}",said):""),warn:differs};
 }
 if(g?.kind==="conflict")return {text:[at("conflict",lang),asTold].filter(Boolean).join(" · "),warn:true};
 return {text:asTold||empty,warn:false};
}
export const TOLD_LABEL=[W.told[0],W.told[1]];
