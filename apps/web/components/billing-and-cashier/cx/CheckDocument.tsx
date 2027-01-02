"use client";
/**
 * Check a document, as drawn (PAGES["Check a document"] + EXTRA): "Is this receipt or invoice real?" with the number (or the verification
 * code), the drawn result (Genuine receipt / Genuine invoice / Not found, with Patient, Amount and State), "Use camera or QR picture", the
 * public /verify note and "Recent documents". The answer is the billing service's own check: the receipt or invoice number printed on the
 * paper, or the number of the stored copy. Receipts and invoices are numbered separately, so when one number names both, both are offered.
 */
import {useState} from "react";
import jsQR from "jsqr";
import {Camera,CircleCheck,QrCode,ShieldCheck,TriangleAlert} from "./icons";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {call} from "../../../lib/billing-and-cashier/client";
import {isCounterSale,patientRefOf,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {useBilling,useBillingFlow} from "../ui";
import {normalizeVerify,parseQrPayload} from "../VerifyPanel";
import {Actions,Badge,Btn,Card,Form,Head,KV,Note,Page,Row,useToast} from "./Kit";
import type {Act} from "./Kit";
import {listOf,str,useFmt,useGet} from "./data";
import {useW} from "./words";
import {receiptNo} from "../../../lib/billing-and-cashier/totals";

type V=NonNullable<ReturnType<typeof normalizeVerify>>;
const RESULT:Record<string,string>={VALID:"Genuine",GENUINE:"Genuine",FOUND:"Genuine",SIGNATURE_MISMATCH:"Signature does not match",NOT_FOUND:"Not found",REVOKED:"Cancelled",SUPERSEDED:"Cancelled"};
const resultOf=(x:V)=>RESULT[str(x.status)]??"Not found";
/** The drawn result by kind of document: a receipt (payment, part payment or deposit), an invoice, or any other paper. */
const KIND:Record<string,string>={P11:"Genuine receipt","DOC-M19-05":"Genuine receipt","DOC-M19-10":"Genuine receipt",P10:"Genuine invoice"};
const NAME:Record<string,string>={P11:"Receipt",P10:"Invoice","DOC-M19-10":"Deposit receipt"};
/** Where the receipt or invoice stands now, in the drawn state words. */
const STANDS:Record<string,string>={PAID:"Paid",REFUND_REQUESTED:"Refund requested",REFUND_APPROVED:"Refund approved",REFUNDED:"Refunded",ISSUED:"Issued",SETTLED:"Settled",DISPUTED:"Disputed",CANCELLED:"Cancelled"};
/** A paper without a number of its own is known by a long reference: its first 8 signs, as printed on the paper. */
const shortRef=(n:unknown)=>/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(str(n))?str(n).slice(0,8).toUpperCase():str(n);
/** The number as the paper itself carries it: RC-10, DEP-4, or the plain number of an invoice or another paper. */
const numberOf=(x:V)=>{const code=str(x.docCode);return code==="P11"||code==="DOC-M19-05"?receiptNo(x.docNumber):code==="DOC-M19-10"?receiptNo(x.docNumber,true):shortRef(x.docNumber);};
export function CheckDocument(){
 const w=useW();const {lang}=useBilling();const f=useFmt();const flow=useBillingFlow();const toast=useToast();
 const [found,setFound]=useState<V|"none"|null>(null);const [open,setOpen]=useState<string|null>(null);
 const recent=useGet<{recent?:unknown[]}>("verify",undefined,[found]);
 const check=async(doc:string,sig="")=>{const r=await call<Record<string,unknown>>("GET","verify",{query:{doc:doc.trim().toUpperCase(),sig:sig.trim().toUpperCase()||undefined}});
  if(!r.ok){if(r.kind==="notfound"||r.code==="invalid_document_number"){setFound("none");return "";}if(r.code==="invalid_signature")return w("Signature does not match");return w("The billing service is not answering");}const v=normalizeVerify(r.data as never);setFound(v&&v.found?v:"none");return "";};
 const chk={title:w("Is this receipt or invoice real?"),ok:w("Check"),icon:<ShieldCheck aria-hidden="true"/>,fields:[{k:"no",label:w("Number on the document, or scan its QR code"),type:"text" as const,def:flow.carry.docNumber}],
  run:async(v:Record<string,string>)=>{const e=await check(v.no,v.no===flow.carry.docNumber?flow.carry.signature??"":"");return e||"keep";}}; // the carried code belongs to the carried document only
 const qr:Act={id:"qr",label:w("Use camera or QR picture"),icon:<Camera aria-hidden="true"/>,form:{title:w("Scan or upload the QR code"),ok:w("Check"),icon:<QrCode aria-hidden="true"/>,
  fields:[{k:"f",label:w("Picture of the QR code"),type:"file",optional:true,onFile:file=>{qrDoc=null;void readQr(file).then(p=>{if(!p)toast.fail(w("No QR code was found in the picture"));else{qrDoc=p;toast.show(w("QR code read"));}});}},
   {k:"code",label:w("Or type the verification code"),type:"text",optional:true}],
  run:async v=>{if(!v.f&&!v.code)return w("Add a picture or a code");if(v.f){if(!qrDoc)return w("No QR code was found in the picture");const e=await check(qrDoc.doc,qrDoc.sig||v.code);return e||"";}
   const typed=(document.getElementById("f_no") as HTMLInputElement|null)?.value??"";if(!typed)return w("Fill in:")+" "+w("Number on the document, or scan its QR code");const e=await check(typed,v.code);return e||"";}}};
 const st=found&&found!=="none"?resultOf(found):"";const hit=found&&found!=="none"?found:null;
 // The paper of a counter sale names a customer: no patient is ever looked up for it.
 const sale=isCounterSale(hit);const ref=patientRefOf(hit);
 const names=usePatientNames([ref]);
 const patient=sale?saleCustomer(hit,lang):hit?.patientName||(ref?names(ref):"—");
 const copy=(x:V)=>x.copyNo===undefined?"":x.duplicate||Number(x.copyNo)>1?w("Copy")+" "+x.copyNo:w("Original");
 const rec=listOf((recent.data as {recent?:unknown[]}|undefined)?.recent).map(x=>normalizeVerify(x as never)).filter((x):x is V=>x!==null);
 return <Page>
  <Head icon={<QrCode/>} title={w("Check a document")} sub={w("For anyone who is shown a receipt: security, ward, laboratory")}/>
  <Card narrow>
   <Form d={chk} onCancel={()=>setFound(null)} onDone={()=>{}}/>
   {found==="none"&&<><Note tone="urg" icon={<TriangleAlert aria-hidden="true"/>}><b>{w("Not found")}</b></Note><KV rows={[[w("Patient"),"—"],[w("Amount"),"—"],[w("State"),w("Do not accept")]]}/></>}
   {hit&&<><Note tone={st==="Genuine"?"ok":"urg"} icon={st==="Genuine"?<CircleCheck aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}><b>{w(st==="Genuine"?KIND[str(hit.docCode)]??st:st)}</b></Note>
    <KV rows={[[w("Document"),[numberOf(hit),copy(hit)].filter(Boolean).join(" · ")],[w(sale?"Counter sale":"Patient"),patient],[w("Amount"),hit.amountMinor===undefined?"—":f.money(hit.amountMinor,hit.currency)],
     [w("State"),st!=="Genuine"?w("Do not accept"):hit.recordState?w(STANDS[hit.recordState]??hit.recordState):"—"]]}/>
    {!!hit.alternatives?.length&&<Row><small>{w("Also found with this number")}</small>{hit.alternatives.map(a=><Btn key={str(a.lookup)} icon={<ShieldCheck aria-hidden="true"/>}
     label={w(NAME[str(a.docCode)]??"Document")+" "+str(a.documentNumber)} onClick={()=>void check(str(a.lookup)).then(e=>{if(e)toast.fail(e);})}/>)}</Row>}</>}
  </Card>
  <Card narrow><Actions items={[qr]} open={open} setOpen={setOpen} onDone={toast.show}/><Note>{w("The same check is open to the public without signing in, at /verify, in English and French.")}</Note></Card>
  <Card title={w("Recent documents")}>
   {rec.length?<table className="list-rows cx-tb"><caption className="sr">{w("Recent documents")}</caption><thead><tr><th scope="col">{w("Document")}</th><th scope="col">{w("Result")}</th><th scope="col">{w("Copy")}</th><th scope="col">{w("Fingerprint (SHA-256)")}</th></tr></thead>
    <tbody>{rec.map(x=>{const known=resultOf(x);const s=known==="Genuine"&&(x.recordState==="DISPUTED"||x.recordState==="CANCELLED")?STANDS[x.recordState]:known;const h=str(x.sha256);
     return <tr key={str(x.documentId)||str(x.docNumber)+str(x.copyNo)}><td data-l={w("Document")}>{NAME[str(x.docCode)]?w(NAME[str(x.docCode)])+" ":""}{numberOf(x)}<small>{f.day(x.issuedAt)}</small></td>
     <td data-l={w("Result")}>{s==="Disputed"||s==="Cancelled"?<Badge s={s}/>:<><Badge s={s==="Genuine"?"Active":"Rejected"}/> {w(s)}</>}</td><td data-l={w("Copy")}>{copy(x)||"—"}</td><td data-l={w("Fingerprint (SHA-256)")}>{h?h.slice(0,4)+"…"+h.slice(-4):"—"}</td></tr>;})}</tbody></table>
    :<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}
  </Card>
  {toast.node}
 </Page>;
}
let qrDoc:{doc:string;sig:string}|null=null;
async function readQr(file:File){
 const url=URL.createObjectURL(file);
 try{const img=new Image();await new Promise<void>((ok,no)=>{img.onload=()=>ok();img.onerror=()=>no(new Error("img"));img.src=url;});
  const cv=document.createElement("canvas");cv.width=img.naturalWidth||img.width;cv.height=img.naturalHeight||img.height;const ctx=cv.getContext("2d");if(!ctx)return null;
  ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,cv.width,cv.height);const q=jsQR(d.data,d.width,d.height);if(!q?.data)return null;const p=parseQrPayload(q.data);return p.doc?p:null;}
 catch{return null;}finally{URL.revokeObjectURL(url);}
}
