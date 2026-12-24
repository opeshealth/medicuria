/**
 * A list the service gives in pages, read to its end: page after page until one comes back short. `keyOf` names a row, so an older service that
 * does not know `offset` and answers the first page again is noticed: the list then ends there instead of repeating for ever.
 */
export const PAGE_ROWS=200;
export async function allPages<T>(read:(offset:number,limit:number)=>Promise<T[]>,keyOf:(row:T)=>string,size=PAGE_ROWS):Promise<T[]>{
 const rows:T[]=[],seen=new Set<string>();
 for(let offset=0;;offset+=size){
  const page=await read(offset,size);
  const fresh=page.filter(r=>!seen.has(keyOf(r)));
  for(const r of fresh)seen.add(keyOf(r));
  rows.push(...fresh);
  if(page.length<size||!fresh.length)return rows;
 }
}
