/**
 * Drafts and steps of the hospital structure (facility, locations, services, configuration changes) in the operations service. "Approve" is a check
 * and then a publication, both by one person who did not write the draft; the service refuses the author.
 */
import {opsCreate,opsTransition} from "./operations-calls";
import {s,versions,why5,type ActResult,type R,type Wire} from "./shared";

type Known={status:string;recordType:string;fields?:R};
const known=new Map<string,Known>();
const keys=new Set<string>();

/** Keeps what the last read said of a record: its steps name that state and that version. The structure list has no fields, so it leaves those of the full record. */
export function remember(id:string,x:Known&{version:number;key?:string}){
 known.set(id,{status:x.status,recordType:x.recordType,fields:x.fields??known.get(id)?.fields});versions.set("o:"+id,x.version);if(x.key)keys.add(x.key);
}
export const fieldsOf=(id:string)=>known.get(id)?.fields;

/** What a person typed, on one line and without the empty answers: the service refuses a line break and an empty value. */
export const filled=(fields:R):R=>Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,typeof v==="string"?v.replace(/[\r\n\t]+/g," ").trim():v]).filter(([,v])=>v!==""&&v!=null));
/** A code from a name, for a record whose form asks for no code: "Bloc opératoire" gives "bloc-operatoire". */
export const codeFrom=(name:unknown)=>s(name).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80);
/** The refusal of a code before it is sent, or null. */
export const badCode=(code:string)=>!/^[a-zA-Z0-9_.:-]{1,80}$/.test(code)?"code":keys.has(code)?"code_used":null;

export const draft=(recordType:"CONFIGURATION"|"SERVICE",fields:R):Promise<ActResult>=>{const f=filled(fields);return opsCreate("M29",recordType,f,"new|"+recordType+"|"+JSON.stringify(f));};

const step=async(row:Parameters<Wire["run"]>[0],action:string,to:string,fields:R={}):Promise<ActResult>=>{
 const r=await opsTransition("M29",row,action,fields),x=known.get(row.key);
 // Kept at once: when the second half of an approval fails, trying again goes on from here and does not check twice.
 if(r.ok&&x)known.set(row.key,{...x,status:to});
 return r;
};
export const approve:Wire={run:async row=>{
 const x=known.get(row.key);if(!x)return {ok:false,code:"not_found"};
 const service=x.recordType==="SERVICE",p=service?"SERVICE_":"",a=service?"_SERVICE":"";
 if(x.status===p+"DRAFT"){const r=await step(row,"REVIEW"+a,p+"REVIEWED");if(!r.ok)return r;}
 return step(row,"PUBLISH"+a,p+"PUBLISHED");}};
export const close:Wire={check:why5,run:async(row,v)=>{
 const service=known.get(row.key)?.recordType==="SERVICE";
 return step(row,service?"DEPRECATE_SERVICE":"SUPERSEDE",service?"SERVICE_RETIRED":"SUPERSEDED",filled({retiredReason:s(v.why)}));}};
export const reopen:Wire={noReason:true,run:async row=>step(row,"ROLLBACK","PUBLISHED")};
