/**
 * Whether the link that brings the prescriptions to the pharmacy works, from the answer of GET order-deliveries. An empty queue means "nothing to do" only
 * when it does: "never" (nothing was ever fetched), "failed" (the last check failed), "still" (the last check is longer ago than the hospital's limit).
 */
export function linkState(answer,now){
 const last=Date.parse(answer?.lastCheckedAt??"");
 if(Number.isNaN(last))return "never";
 if(answer.checkError)return "failed";
 return now-last>answer.lateAfterMinutes*60000?"still":"working";
}
