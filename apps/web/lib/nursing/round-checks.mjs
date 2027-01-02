// The six bedside checks of a ward round. true: done; false: not done; null: nobody was asked (V1701). A note, or a round made by measuring vital signs,
// asks for none of them and sends NOT_ASKED. Types are in round-checks.d.mts.
export const NOT_ASKED=Object.freeze({checkPain:null,checkPosition:null,checkToileting:null,checkPossessions:null,checkIvSite:null,checkSkinFalls:null});
/** The checks of a recorded round in a few words: how many were done of those asked, and how many were not asked. */
export function checksWords(checks,lang){
 const all=Object.values(checks??{}),asked=all.filter(v=>typeof v==="boolean"),open=all.length-asked.length,no=lang==="fr"?"Non demandé":"Not asked";
 if(!asked.length)return no;
 return asked.filter(Boolean).length+"/"+asked.length+(open?" · "+open+" "+no.toLowerCase():"");
}
