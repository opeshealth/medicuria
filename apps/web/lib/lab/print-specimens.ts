/**
 * Specimen and patient sections shared by the bound laboratory printables P03 (specimen collection label) and P04 (laboratory result report).
 * Values come only from the laboratory order read (its specimens) and the patient registry read. A value the service does not return
 * (anatomical site, transport conditions) is stated as missing; it is never filled in.
 */
import type {Cell,Gap,Json,Locale} from "../print-bound/bindings";

export const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
export const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Json;
export const list=(v:unknown)=>(Array.isArray(v)?v:[]) as Json[];
export const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export type Optional={body:unknown}|{gap:Gap};
export const LAB="/api/lab/proxy/",PATIENT="/api/registry/proxy/read/";

/** A stored instant with its zone always stated. */
export function stamp(value:unknown,zone="UTC"):string{
 const d=new Date(s(value));if(!s(value)||!Number.isFinite(d.getTime()))return "";
 return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d)+" "+zone;
}
export const cell=(v:unknown,gap:Gap="notRecorded"):Cell=>s(v)?{value:s(v)}:{gap};
/** The hospital patient number the registry gave with the name. */
const numberOf=(o:Optional|undefined):Cell=>o&&"body" in o?cell(obj(o.body).patientNumber):{gap:o?o.gap:"noSource"};

const STATUS:Record<Locale,Record<string,string>>={
 en:{AWAITING_COLLECTION:"Awaiting collection",COLLECTED:"Collected",RECEIVED:"Received",REJECTED:"Rejected",reason:"reason"},
 fr:{AWAITING_COLLECTION:"En attente de prélèvement",COLLECTED:"Prélevé",RECEIVED:"Reçu",REJECTED:"Refusé",reason:"motif"},
};

/** The specimens of the order that carry an accession number, in the order the service returns them. */
export const labelledSpecimens=(order:Json)=>list(order.specimens).filter(x=>s(x.accessionNo));

/** One line per specimen, labelled by accession when the order has more than one; missing when no specimen has the value. */
export function perSpecimen(specimens:Json[],value:(x:Json)=>string,gap:Gap="notRecorded"):Cell{
 const lines=specimens.map(x=>[s(x.accessionNo),value(x)] as const).filter(([,v])=>v);
 return lines.length?{value:specimens.length>1?lines.map(([a,v])=>a+": "+v).join("; "):lines[0][1]}:{gap};
}

/** The collector as the registered practitioner name the server returns (collectedByName); never a staff id. */
export const collector=(x:Json)=>s(x.collectedByName);

/** Fields specimen_1..7 of the catalogue specimen group. */
export function specimenFields(order:Json,locale:Locale,zone="UTC"):Record<string,Cell>{
 const w=STATUS[locale],sp=labelledSpecimens(order);
 return {
  specimen_1:perSpecimen(sp,x=>s(x.accessionNo)),
  specimen_2:perSpecimen(sp,x=>s(x.specimenTypeCode)),
  specimen_3:perSpecimen(sp,x=>stamp(x.collectedAt,zone)),
  specimen_4:perSpecimen(sp,collector),
  specimen_5:perSpecimen(sp,x=>s(x.containerCode)),
  specimen_6:perSpecimen(sp,x=>stamp(x.receivedAt,zone)),
  specimen_7:perSpecimen(sp,x=>s(x.status)?(w[s(x.status)]??s(x.status))+(s(x.rejectReasonCode)?" ("+w.reason+" "+s(x.rejectReasonCode)+")":""):""),
 };
}

/** Fields patient_1..5 from the order and the registry read; the second identifier needs a hospital policy. */
export function patientFields(order:Json,patient:Optional|undefined):Record<string,Cell>{
 const f:Record<string,Cell>={patient_2:numberOf(patient),patient_3:{gap:"policy"}};
 if(patient&&"body" in patient){const b=obj(patient.body);f.patient_1=cell(b.legalName);f.patient_4=cell(b.dateOfBirth);f.patient_5=cell(b.identityStatus);}
 else for(const k of ["patient_1","patient_4","patient_5"])f[k]={gap:patient?patient.gap:"noSource"};
 return f;
}

/** A secondary read: its absence is named in the fields, it never refuses the document. */
export async function maybe(read:(url:string)=>Promise<{status:number;body:unknown}>,url:string):Promise<Optional>{
 try{const r=await read(url);return r.status===200?{body:r.body}:{gap:r.status===401||r.status===403?"refused":r.status===404?"notRecorded":"sourceDown"};}
 catch{return {gap:"sourceDown"};}
}
