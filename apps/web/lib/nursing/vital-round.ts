import {bff} from "../clinical-bff";
/**
 * Vital signs were measured at the bed: a round of the ward is recorded with their warning score, so the bed board shows the score and does not call
 * the round overdue. score: null when a value is missing or the score does not apply (a child, pregnancy); it is never guessed.
 * intent: one id for one saved set, so a retry records no second round. false: not recorded; the readings themselves are saved.
 */
export async function recordVitalRound(encounterId:string,score:{total:number;response:string}|null,intent:string,lang:"en"|"fr"):Promise<boolean>{
 const place=await bff<{wardId?:string;bedId?:string}>("beds","GET","placement/"+encounterId.toLowerCase());
 if(!place.ok)return place.status===404; // no bed: there is no round to record
 const {wardId,bedId}=place.data??{};
 if(!wardId||!bedId)return false;
 const r=await bff("beds","POST","rounds/"+wardId,{idempotencyKey:intent,body:{commandId:intent,bedId,encounterId:encounterId.toLowerCase(),roundType:"NURSING_HOURLY",
  checkPain:false,checkPosition:false,checkToileting:false,checkPossessions:false,checkIvSite:false,checkSkinFalls:false,painScore:null,
  news2Score:score?score.total:null,escalationNeeded:score?.response==="urgent"||score?.response==="emergency",note:lang==="fr"?"Constantes mesurées":"Vital signs measured"}});
 return r.ok;
}
export const ROUND_NOT_NOTED={en:"The readings are saved. The round could not be noted on the bed board: refresh the board, then record the round there.",
 fr:"Les mesures sont enregistrées. Le tour n’a pas pu être noté au tableau des lits : actualisez le tableau, puis notez le tour."} as const;
