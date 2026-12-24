/**
 * Receive a delivery in one go (22 December 2026): register the batch when it is new, then propose the receipt. Two commands of the pharmacy
 * service, in this order; the receipt still waits for a second person. When the receipt fails after the batch was saved, the batch id is given
 * back, so the next press sends the receipt only and never registers the batch twice.
 */
/** MM/YYYY as printed on the box: the last day of that month, as the service stores it. "" when it is not a month. */
export function lastDayOf(text){
 const m=/^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(String(text??"").trim());
 return m?new Date(Date.UTC(+m[2],+m[1],0)).toISOString().slice(0,10):"";
}
/** The code of a storage place written by a person: "Réserve n° 2" gives RESERVE_N_2. */
export function placeCode(text){
 return String(text??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9.-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40);
}
/** The fields still to fill, in the order of the form; empty when the delivery can be sent. */
export function missingOf(f){
 const out=[];
 if(!f.productCode)out.push("medicine");
 if(!f.batchId){if(!String(f.batchNo??"").trim())out.push("batchNo");if(!lastDayOf(f.expiry))out.push("expiry");if(!String(f.unit??"").trim())out.push("unit");}
 if(!/^[0-9]{1,14}$/.test(String(f.quantity??""))||Number(f.quantity)<=0)out.push("quantity");
 if(!placeCode(f.place))out.push("place");
 if(!String(f.source??"").trim())out.push("source");
 if(!f.reasonCode)out.push("reason");
 return out;
}
/** post: (route, body) => {ok, error, data}. */
export async function receiveInOne(post,f){
 let batchId=f.batchId||"";
 if(!batchId){
  const made=await post("batches",{productCode:f.productCode,batchNo:f.batchNo.trim(),expiryDate:lastDayOf(f.expiry),unit:f.unit.trim()});
  if(!made.ok)return {done:false,batchId:"",stoppedAt:"batch",error:made.error};
  batchId=String(made.data?.batchId??"").toLowerCase();
  if(!batchId)return {done:false,batchId:"",stoppedAt:"batch",error:"pharmacy_protocol_error"};
 }
 const sent=await post("movements",{movementType:"RECEIPT",batchId,locationCode:placeCode(f.place),quantity:String(f.quantity),sourceRef:f.source.trim(),reasonCode:f.reasonCode});
 return sent.ok?{done:true,batchId}:{done:false,batchId,stoppedAt:"receipt",error:sent.error};
}
