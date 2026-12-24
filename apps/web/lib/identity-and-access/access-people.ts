/** The staff of the hospital by name, for the access pages. Without the right or the service the list is empty and the caller's own words stand. */
export async function readPeople(fetcher:typeof fetch=fetch):Promise<ReadonlyMap<string,string>>{
 try{
  const r=await fetcher("/api/identity-and-access/workforce/people",{cache:"no-store"});
  if(!r.ok)return new Map();
  const body=await r.json() as {people?:{person_id:string;name:string}[]};
  return new Map((body.people??[]).map(p=>[p.person_id.toLowerCase(),p.name] as const));
 }catch{return new Map();}
}
