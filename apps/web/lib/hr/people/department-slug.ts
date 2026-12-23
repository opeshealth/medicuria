/**
 * The readable word of a department in an address: "Laboratoire médical" gives "laboratoire-medical". Never its internal number.
 * It comes from the name the hospital typed, so it is the same in English and in French. Two departments with one name also carry their code.
 */
const slug=(text:string):string=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
export function departmentSlugs(list:readonly {code:string;name:string}[]):Map<string,string>{
 const times=new Map<string,number>();
 for(const d of list){const s=slug(d.name);times.set(s,(times.get(s)??0)+1);}
 return new Map(list.map(d=>{const s=slug(d.name);return [d.code,s&&s!=="all"&&times.get(s)===1?s:[s,slug(d.code)].filter(Boolean).join("-")];}));
}
