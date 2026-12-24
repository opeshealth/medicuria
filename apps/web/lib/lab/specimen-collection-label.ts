/**
 * Catalogue printable P03 "Specimen collection label" bound to one laboratory order. Same contract as lib/print-bound/bindings.ts: values only
 * from the laboratory order read and the patient registry read; a field without a value says why; release is never decided here.
 * The document is refused when the order is not found, refused or unavailable, and when the order has no specimen with an accession number
 * (there is nothing to label). The barcode label for the tube is printed at collection (components/lab/specimen-label.ts); this form is the
 * catalogue record of what the order's specimens carry.
 */
import type {Cell,Loaded,Locale,Presented,Read} from "../print-bound/bindings";
import {LAB,PATIENT,cell,collector,labelledSpecimens,list,maybe,obj,patientFields,perSpecimen,s,specimenFields,stamp,uuidRe,type Optional} from "./print-specimens.ts";

export async function loadP03(reference:string|null,read:Read):Promise<Loaded>{
 if(!reference||!uuidRe.test(reference))return {reason:"badRef"};
 const ref=reference.toLowerCase();
 try{
  const order=await read(LAB+"orders/"+ref);
  if(order.status!==200){const b=obj(order.body);return {reason:order.status===401?"signin":order.status===403?"forbidden":order.status===404?"notFound":s(b.code||b.error)==="module_not_authorized"?"dark":"unavailable"};}
  if(s(obj(order.body).orderId).toLowerCase()!==ref)return {reason:"unavailable"};
  if(!labelledSpecimens(obj(order.body)).length)return {reason:"notFound"};
  const patientId=s(obj(order.body).patientId);
  const patient:Optional=uuidRe.test(patientId)?await maybe(read,PATIENT+patientId.toLowerCase()):{gap:"noSource"};
  return {records:{order:order.body,patient}};
 }catch{return {reason:"unavailable"};}
}

const WORDS:Record<Locale,Record<string,string>>={
 en:{order:"Laboratory order",verified:"identifiers verified",ROUTINE:"Routine",URGENT:"Urgent",ASAP:"As soon as possible",STAT:"Immediate"},
 fr:{order:"Demande de laboratoire",verified:"identifiants vérifiés",ROUTINE:"Normale",URGENT:"Urgente",ASAP:"Dès que possible",STAT:"Immédiate"},
};

export function presentP03(records:Record<string,unknown>,locale:Locale,zone="UTC"):Presented{
 const w=WORDS[locale],order=obj(records.order),sp=labelledSpecimens(order),patient=records.patient as Optional|undefined;
 const fields:Record<string,Cell>={...patientFields(order,patient),...specimenFields(order,locale,zone)},facts:[string,Cell][]=[];
 // Laboratory order group: the requested test codes, the specimens, the collector and the collection constraints the requester wrote.
 fields.labOrder_1=cell(list(order.tests).map(s).filter(Boolean).join("\n"));
 fields.labOrder_2=perSpecimen(sp,x=>[s(x.accessionNo),s(x.specimenTypeCode),stamp(x.collectedAt,zone)].filter(Boolean).join(" / "));
 const who=perSpecimen(sp,collector);
 fields.labOrder_3=s(order.collectionConstraints)?{value:("value" in who?who.value+" / ":"")+s(order.collectionConstraints)}:who;
 fields.labOrder_4=cell(w[s(order.priority)]??s(order.priority));
 fields.labOrder_5={gap:"noSource"};
 fields.labOrder_6=who;
 // Label group: what the order and its specimens carry. The print time, barcode payload and printer profile belong to the issued
 // label, which this preview is not, so they stay missing.
 const name=patient&&"body" in patient?s(obj(patient.body).legalName):"";
 fields.label_1=name?{value:[name,fields.patient_2&&"value" in fields.patient_2?fields.patient_2.value:""].filter(Boolean).join(" / ")}:{gap:patient&&!("body" in patient)?patient.gap:"notRecorded"};
 fields.label_2=perSpecimen(sp,x=>s(x.accessionNo));
 fields.label_3={gap:"notIssued"};
 fields.label_4={gap:"noSource"};
 fields.label_5={gap:"noSource"};
 fields.label_6=perSpecimen(sp,x=>{const ids=list(x.identifiersVerified).map(s).filter(Boolean);return ids.length?w.verified+": "+ids.join(", "):"";});
 for(const n of [1,2,3,4,5])fields["document_"+n]={gap:"notIssued"};
 fields.document_6={value:w.order+" "+s(order.orderId)};
 facts.push([w.order,cell(order.orderId)]);
 return {fields,facts,texts:[]};
}
