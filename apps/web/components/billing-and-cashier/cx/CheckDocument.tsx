"use client";
/**
 * Check a document, as drawn (PAGES["Check a document"] + EXTRA): "Is this receipt or invoice real?" with the number (or the verification
 * code), the drawn result (Genuine / Not found), "Use camera or QR picture", the public /verify note and "Recent documents". The answer is
 * the billing service's own check of its stored, numbered copies.
 */
import {useState} from "react";
import jsQR from "jsqr";
import {Camera,CircleCheck,QrCode,ShieldCheck,TriangleAlert} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBillingFlow} from "../ui";
import {normalizeVerify,parseQrPayload} from "../VerifyPanel";
import {Actions,Badge,Card,Form,Head,KV,Note,Page,useToast} from "./Kit";
import type {Act} from "./Kit";
import {listOf,str,useFmt,useGet} from "./data";
import {useW} from "./words";

type V=ReturnType<typeof normalizeVerify>;
const RESULT:Record<string,string>={VALID:"Genuine",GENUINE:"Genuine",SIGNATURE_MISMATCH:"Signature does not match",NOT_FOUND:"Not found",REVOKED:"Cancelled",SUPERSEDED:"Cancelled"};
export function CheckDocument(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const toast=useToast();
 const [found,setFound]=useState<V|"none"|null>(null);const [open,setOpen]=useState<string|null>(null);
 const recent=useGet<{recent?:unknown[]}>("verify",undefined,[found]);
 const check=async(doc:string,sig="")=>{const r=await call<Record<string,unknown>>("GET","verify",{query:{doc:doc.trim().toUpperCase(),sig:sig.trim().toUpperCase()||undefined}});
  if(!r.ok){if(r.kind==="notfound"){setFound("none");return "";}return w("The billing service is not answering");}const v=normalizeVerify(r.data as never);setFound(v&&v.found?v:"none");return "";};
 const chk={title:w("Is this receipt or invoice real?"),ok:w("Check"),icon:<ShieldCheck aria-hidden="true"/>,fields:[{k:"no",label:w("Number on the document, or scan its QR code"),type:"text" as const,def:flow.carry.docNumber}],
  run:async(v:Record<string,string>)=>{const e=await check(v.no,flow.carry.signature??"");return e||"keep";}};
 const qr:Act={id:"qr",label:w("Use camera or QR picture"),icon:<Camera aria-hidden="true"/>,form:{title:w("Scan or upload the QR code"),ok:w("Check"),icon:<QrCode aria-hidden="true"/>,
  fields:[{k:"f",label:w("Picture of the QR code"),type:"file",optional:true,onFile:file=>void readQr(file).then(p=>{if(!p)toast.show(w("No QR code was found in the picture"));else{qrDoc=p;toast.show(w("QR code read"));}})},
   {k:"code",label:w("Or type the verification code"),type:"text",optional:true}],
  run:async v=>{if(!v.f&&!v.code)return w("Add a picture or a code");if(qrDoc){const e=await check(qrDoc.doc,qrDoc.sig);return e||"";}
   const typed=(document.getElementById("f_no") as HTMLInputElement|null)?.value??"";if(!typed)return w("Fill in:")+" "+w("Number on the document, or scan its QR code");const e=await check(typed,v.code);return e||"";}}};
 const st=found&&found!=="none"?RESULT[str(found.status)]??"Genuine":"";
 const rec=listOf((recent.data as {recent?:unknown[]}|undefined)?.recent).map(x=>normalizeVerify(x as never)).filter(Boolean);
 return <Page>
  <Head icon={<QrCode/>} title={w("Check a document")} sub={w("For anyone who is shown a receipt: security, ward, laboratory")}/>
  <Card narrow>
   <Form d={chk} onCancel={()=>setFound(null)} onDone={()=>{}}/>
   {found==="none"&&<><Note tone="urg" icon={<TriangleAlert aria-hidden="true"/>}><b>{w("Not found")}</b></Note><KV rows={[[w("Patient"),"—"],[w("Amount"),"—"],[w("State"),w("Do not accept")]]}/></>}
   {found&&found!=="none"&&<><Note tone={st==="Genuine"?"ok":"urg"} icon={st==="Genuine"?<CircleCheck aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}><b>{w(st)}</b></Note>
    <KV rows={[[w("Document"),str(found.docNumber)],[w("Patient"),"—"],[w("Amount"),"—"],[w("State"),found.duplicate?w("Copy")+" "+(found.copyNo??""):w("Original")]]}/></>}
  </Card>
  <Card narrow><Actions items={[qr]} open={open} setOpen={setOpen} onDone={toast.show}/><Note>{w("The same check is open to the public without signing in, at /verify, in English and French.")}</Note></Card>
  <Card title={w("Recent documents")}>
   {rec.length?<table className="list-rows cx-tb"><caption className="sr">{w("Recent documents")}</caption><thead><tr><th scope="col">{w("Document")}</th><th scope="col">{w("Result")}</th><th scope="col">{w("Copy")}</th><th scope="col">{w("Fingerprint (SHA-256)")}</th></tr></thead>
    <tbody>{rec.map(x=>{const s=RESULT[str(x!.status)]??"Genuine";const h=str(x!.sha256);return <tr key={str(x!.docNumber)+str(x!.copyNo)}><td data-l={w("Document")}>{str(x!.docNumber)}<small>{f.day(x!.issuedAt)}</small></td>
     <td data-l={w("Result")}><Badge s={s==="Genuine"?"Active":"Rejected"}/> {w(s)}</td><td data-l={w("Copy")}>{x!.duplicate?w("Copy")+" "+(x!.copyNo??""):w("Original")}</td><td data-l={w("Fingerprint (SHA-256)")}>{h?h.slice(0,4)+"…"+h.slice(-4):"—"}</td></tr>;})}</tbody></table>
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
