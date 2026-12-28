"use client";
/**
 * "Signature & stamp" — the doctor's own digital signing keys (M31 native signing): GET /api/v1/operations/M31/signer-credentials lists the
 * caller's keys (an officer with m31:approve also sees others; only "mine" are shown here), POST asks for a new key (one commandId per intent,
 * kept for a retry after a lost reply). A second person (the signing officer) approves the key; nobody approves their own. The doctor job holds
 * m31:sign through clinician. The signature and stamp images for printed documents still have no service and stay said as such.
 */
import {useEffect,useRef,useState} from "react";
import {FileSignature,KeyRound} from "lucide-react";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {mayBeSaved} from "../../../../lib/answer-lost";
import {showTime} from "../../../../lib/facility-profile";
import {Btn,Pill,Table,cx,type Lang,type Tone} from "./Kit";

const URL="/api/operations/proxy/M31/signer-credentials";
type Key={credentialId:string;mine:boolean;status:string;requestedAt:string|null;validUntil:string|null};
const TEXT={
 en:{title:"Signing keys",ask:"Ask for a signing key",asking:"Sending…",asked:"Key requested. The signing officer approves it before you can sign.",failed:"Not sent: ",
  reading:"Reading your signing keys…",unread:"Your signing keys could not be read. This does not mean you have none.",denied:"Your account cannot hold a signing key.",
  notSet:"Digital signing is not set up in this hospital yet.",requested:"Requested",valid:"Valid until",state:"Status",
  states:{PENDING:"Waiting for approval",ACTIVE:"Active",EXPIRED:"Expired",REVOKED:"Revoked",REJECTED:"Refused",REPLACED:"Replaced"} as Record<string,string>},
 fr:{title:"Clés de signature",ask:"Demander une clé de signature",asking:"Envoi…",asked:"Clé demandée. Le responsable des signatures l’approuve avant que vous puissiez signer.",failed:"Non envoyée : ",
  reading:"Lecture de vos clés de signature…",unread:"Vos clés de signature n’ont pas pu être lues. Cela ne veut pas dire que vous n’en avez aucune.",denied:"Votre compte ne peut pas détenir de clé de signature.",
  notSet:"La signature numérique n’est pas encore configurée dans cet hôpital.",requested:"Demandée le",valid:"Valable jusqu’au",state:"État",
  states:{PENDING:"En attente d’approbation",ACTIVE:"Active",EXPIRED:"Expirée",REVOKED:"Révoquée",REJECTED:"Refusée",REPLACED:"Remplacée"} as Record<string,string>},
} as const;
const tone=(s:string):Tone=>s==="ACTIVE"?"ok":s==="PENDING"?"warn":"grey";

export function parseKeys(body:unknown):{configured:boolean;keys:Key[]}|null{
 if(!body||typeof body!=="object")return null;
 const b=body as {configured?:unknown;credentials?:unknown};
 if(!Array.isArray(b.credentials))return null;
 const str=(v:unknown)=>typeof v==="string"&&v?v:null;
 return {configured:b.configured===true,keys:(b.credentials.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[])
  .map(x=>({credentialId:String(x.credentialId??""),mine:x.mine===true,status:String(x.status??"").toUpperCase(),requestedAt:str(x.requestedAt),validUntil:str(x.validUntil)}))
  .filter(k=>k.credentialId&&k.mine)};
}

export function SignerKeys({lang}:{lang:Lang}){
 const t=TEXT[lang];
 const [tick,setTick]=useState(0);
 const [read,setRead]=useState<{phase:"reading"|"ready"|"denied"|"failed";configured:boolean;keys:Key[]}>({phase:"reading",configured:false,keys:[]});
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const intent=useRef<string|null>(null);
 useEffect(()=>{const c=new AbortController();
  void fetch(URL,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:c.signal}).then(async r=>{
   if(c.signal.aborted)return;
   if(r.status===401||r.status===403){setRead({phase:"denied",configured:false,keys:[]});return;}
   const v=r.ok?parseKeys(await r.json().catch(()=>null)):null;
   setRead(v?{phase:"ready",...v}:{phase:"failed",configured:false,keys:[]});
  },()=>{if(!c.signal.aborted)setRead({phase:"failed",configured:false,keys:[]});});
  return()=>c.abort();},[tick]);
 const ask=async()=>{if(busy)return;intent.current??=uuidV4();setBusy(true);setMsg(null);
  try{const r=await fetch(URL,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},credentials:"same-origin",body:JSON.stringify({commandId:intent.current})});
   if(r.ok){intent.current=null;setMsg({ok:true,text:t.asked});setTick(n=>n+1);}
   else{const b=await r.json().catch(()=>null) as {code?:string;error?:string}|null;if(r.status<500&&r.status!==401)intent.current=null;setMsg({ok:false,text:mayBeSaved({status:r.status,code:b?.code??b?.error??""})?answerLostText(lang):t.failed+(b?.code??b?.error??String(r.status))});}
  }catch{setMsg({ok:false,text:answerLostText(lang)});}finally{setBusy(false);}};
 const pending=read.keys.some(k=>k.status==="PENDING"),active=read.keys.some(k=>k.status==="ACTIVE");
 return <div data-signer-keys="" data-phase={read.phase}>
  <h3 className={cx.chartTitle}><KeyRound className={cx.i} aria-hidden="true"/>{t.title}</h3>
  {read.phase==="reading"?<p className={cx.empty} role="status">{t.reading}</p>
   :read.phase==="denied"?<p className={cx.empty}>{t.denied}</p>
   :read.phase==="failed"?<p className={cx.empty}>{t.unread}</p>
   :<>
    {!read.configured&&<p className={cx.empty}>{t.notSet}</p>}
    <Table lang={lang} caption={t.title} empty={!read.keys.length} cols={[{icon:FileSignature,label:t.state},{icon:FileSignature,label:t.requested},{icon:FileSignature,label:t.valid}]}>
     {read.keys.map(k=><tr key={k.credentialId}><td><Pill tone={tone(k.status)}>{t.states[k.status]??k.status}</Pill></td><td>{k.requestedAt?showTime(k.requestedAt):"—"}</td><td>{k.validUntil?showTime(k.validUntil):"—"}</td></tr>)}
    </Table>
    {read.configured&&!pending&&!active&&<Btn primary icon={KeyRound} busy={busy} onClick={()=>void ask()}>{busy?t.asking:t.ask}</Btn>}
   </>}
  {msg&&<p role={msg.ok?"status":"alert"} className={cx.why}>{msg.text}</p>}
 </div>;
}
export default SignerKeys;
