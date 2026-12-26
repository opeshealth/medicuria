/**
 * Which bookable rooms do an examination. The hospital approves for each room the examinations it does, as {scanner kind: {coding system: [codes]}};
 * the service refuses any other pair, so such a room is not offered. Pure, tested in tests/imaging_booking_and_names.test.mjs.
 */
export type RoomConfig={configKey:string;status:string;content?:unknown};
export function roomsFor(items:readonly RoomConfig[],modality:string,system:string|undefined,code:string):Set<string>{
 const out=new Set<string>();
 for(const x of items){
  if(x.status!=="ACTIVE"||!system)continue;
  const codes=((x.content as Record<string,Record<string,unknown>>|undefined)?.[modality])?.[system];
  if(Array.isArray(codes)&&codes.includes(code))out.add(x.configKey.toLowerCase());
 }
 return out;
}
