/** Reads every page of a list. The HR service gives at most 100 rows a page, so one read shows only the first 100 people of a larger hospital. */
import type {Page,Result} from "./client";

export const PAGE_SIZE=100;
/** All rows, or the failure of the page that failed: a part of a list is never given as the whole. A person seen twice (the list moved) is kept once. */
export async function allPages<T extends {id:string}>(read:(page:number,size:number)=>Promise<Result<Page<T>>>):Promise<Result<T[]>>{
 const rows=new Map<string,T>();
 for(let page=0;;page++){
  const r=await read(page,PAGE_SIZE);
  if(!r.ok)return r;
  for(const x of r.data.items)rows.set(x.id,x);
  if(!r.data.items.length||(page+1)*PAGE_SIZE>=r.data.total)return {ok:true,status:r.status,data:[...rows.values()]};
 }
}
