/**
 * The bed boards of several wards, read a few at a time instead of one after another (tester's T32, 22 December: ward manager and midwife
 * lists stood empty for seconds). The answers keep the order of the wards. A board that could not be read is null, never an empty ward.
 */
export type BoardAnswer<B>={ok:true;data:{beds?:B[]}|null}|{ok:false};
export const BOARDS_AT_ONCE=6;
export async function readBoards<B>(wardIds:readonly string[],read:(wardId:string)=>Promise<BoardAnswer<B>>,atOnce=BOARDS_AT_ONCE):Promise<(B[]|null)[]>{
 const out:(B[]|null)[]=wardIds.map(()=>null);
 let next=0;
 const worker=async()=>{
  while(next<wardIds.length){
   const i=next++;
   const r=await read(wardIds[i]).catch(()=>({ok:false as const}));
   out[i]=r.ok&&Array.isArray(r.data?.beds)?r.data.beds:null;
  }
 };
 await Promise.all(Array.from({length:Math.min(atOnce,wardIds.length)},worker));
 return out;
}
