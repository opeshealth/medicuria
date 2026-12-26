/**
 * The time of the last dose given for each prescription, read from the patient's medicine chart (GET mar/{patient}). Held, refused and omitted doses do
 * not count, and a dose without its time is not shown as given. Null when the answer is not the chart of this patient.
 */
export function lastDoseGiven(body:unknown,patientId:string):Record<string,string>|null{
 const chart=body as {patientId?:unknown;doses?:unknown}|null;
 if(!chart||typeof chart!=="object"||String(chart.patientId??"").toLowerCase()!==patientId.toLowerCase()||!Array.isArray(chart.doses))return null;
 const last:Record<string,string>={};
 for(const d of chart.doses as {orderId?:unknown;status?:unknown;record?:{occurredAt?:unknown}|null}[]){
  const at=d?.record?.occurredAt;
  if(d?.status!=="ADMINISTERED"||typeof d.orderId!=="string"||typeof at!=="string"||Number.isNaN(Date.parse(at)))continue;
  const order=d.orderId.toLowerCase();
  if(!last[order]||Date.parse(at)>Date.parse(last[order]))last[order]=at;
 }
 return last;
}
