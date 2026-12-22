"use client";
/**
 * Help, exactly as drawn (2-doctor.html, the side menu's Help, 13 Dec 2026): Back, the head "Help" with "How to do common tasks", the card
 * "How to" (five wide buttons, each opening its steps), and "Still stuck?" with the support line, "Describe the problem" and Send to support.
 *
 * The steps are the drawing's own help texts (HELP in 2-doctor.html), in English and French. The support line is a hospital setting not yet held by the facility profile: "—" with the
 * reason. Send to support files a support request (POST /api/reliability/proxy/support-requests, reliability V609, m40:support_request held by
 * every job): it lands in the IT incidents queue. One idempotency key per distinct text, so a retry after a lost reply files one request.
 */
import {useRef,useState} from "react";
import {usePathname} from "next/navigation";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {ArrowLeft,CircleHelp,LifeBuoy,Send,ListChecks} from "lucide-react";
import {useRouter} from "next/navigation";
import {Acts,Btn,Card,Drawer,Field,Head,Page,cx,useLang,type Lang} from "./Kit";
import {useFacilityProfile} from "../../../../lib/facility-profile";

const TEXT={
 en:{back:"Back",title:"Help",line:"How to do common tasks",how:"How to",stuck:"Still stuck?",describe:"Describe the problem",send:"Send to support",
  itLine:"IT support:",noLine:"No support line is set in the hospital profile yet.",noSend:"Describe the problem in at least 5 characters.",sent:"Sent to IT support as request {n}. IT will contact you.",sendFailed:"Your request could not be sent. Try again, or call the support line.",sendDenied:"You are not allowed to send support requests here.",
  items:[["Consult the next patient",["Open My work.","Press Consult next patient.","Check the allergy banner before prescribing."]],
   ["Order a laboratory test",["Open the patient.","Choose Order lab, search and tick the tests.","Send. Results arrive in Results inbox."]],
   ["Acknowledge a critical result",["Open Notifications.","Press Acknowledge now.","Choose what you did."]],
   ["Hand over at the end of a shift",["Open Handover.","Write each patient.","Send and check it is accepted."]],
   ["Work without a connection",["Click the server status at the top.","Keep writing; items are queued.","Send urgent orders on paper."]]] as const},
 fr:{back:"Retour",title:"Aide",line:"Comment faire les tâches courantes",how:"Comment faire",stuck:"Toujours bloqué ?",describe:"Décrivez le problème",send:"Envoyer au support",
  itLine:"Support informatique :",noLine:"Aucune ligne de support n’est encore saisie dans le profil de l’hôpital.",noSend:"Décrivez le problème en au moins 5 caractères.",sent:"Envoyé au support informatique sous le numéro {n}. L’informatique vous contactera.",sendFailed:"Votre demande n’a pas pu être envoyée. Réessayez ou appelez la ligne de support.",sendDenied:"Vous n’êtes pas autorisé à envoyer des demandes au support ici.",
  items:[["Consulter le patient suivant",["Ouvrez Mon travail.","Appuyez sur Consulter le patient suivant.","Vérifiez le bandeau d’allergies avant de prescrire."]],
   ["Demander un examen de laboratoire",["Ouvrez le patient.","Choisissez Demander un examen, cherchez et cochez les examens.","Envoyez. Les résultats arrivent dans Résultats reçus."]],
   ["Accuser réception d’un résultat critique",["Ouvrez Notifications.","Appuyez sur Acquitter maintenant.","Choisissez ce que vous avez fait."]],
   ["Transmettre en fin de garde",["Ouvrez Relève.","Rédigez chaque patient.","Envoyez et vérifiez qu’elle est acceptée."]],
   ["Travailler sans connexion",["Cliquez sur l’état du serveur en haut.","Continuez d’écrire ; les éléments sont mis en attente.","Envoyez les demandes urgentes sur papier."]]] as const},
} as const;

export function DoctorHelp({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const phone=useFacilityProfile().values.phone;
 const router=useRouter();
 const [open,setOpen]=useState<number|null>(null);
 const path=usePathname();
 const [desc,setDesc]=useState(""),[busy,setBusy]=useState(false),[result,setResult]=useState<{ok:boolean;text:string}|null>(null);
 const key=useRef({text:"",id:""});
 const send=async()=>{
  const text=desc.trim();
  if(text.length<5||busy)return;
  if(key.current.text!==text)key.current={text,id:crypto.randomUUID()};
  setBusy(true);setResult(null);
  try{
   const page=path&&/^\/[A-Za-z0-9/_.-]{0,199}$/.test(path)?path:null;
   const r=await fetch("/api/reliability/proxy/support-requests",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":key.current.id,...csrfHeader()},body:JSON.stringify({description:text,page})});
   const b=await r.json().catch(()=>null) as {number?:unknown}|null;
   if(r.status===200||r.status===201){setResult({ok:true,text:t.sent.replace("{n}",String(b?.number??""))});setDesc("");key.current={text:"",id:""};}
   else setResult({ok:false,text:r.status===403?t.sendDenied:t.sendFailed});
  }catch{setResult({ok:false,text:t.sendFailed});}
  finally{setBusy(false);}
 };
 const item=open===null?null:t.items[open];
 return <Page data-drawn-doctor="help">
  <Head icon={CircleHelp} title={t.title} line={t.line} id="hp-title" back={<Btn icon={ArrowLeft} onClick={()=>router.back()}>{t.back}</Btn>}/>
  {/* 19 Dec measured: the drawing's help column is 735px of 1128 (65%), cards stacked; the list had gap10's height:10px, so its rows overlapped "Still stuck?". */}
  <div className={cx.helpCol}>
  <Card icon={ListChecks} title={t.how} id="hp-how"><div className={cx.helpList}>{t.items.map(([label],i)=><Btn key={label} wide icon={CircleHelp} onClick={()=>setOpen(i)}>{label}</Btn>)}</div></Card>
  <div className={cx.gap10}/>
  <Card icon={LifeBuoy} title={t.stuck} id="hp-stuck">
   {phone?<p>{t.itLine} <a href={"tel:"+phone.replace(/\s+/g,"")}>{phone}</a></p>:<p className={cx.note}>{t.noLine}</p>}
   <Field id="hp-desc" label={t.describe}><textarea id="hp-desc" className={cx.in} maxLength={500} value={desc} onChange={e=>setDesc(e.target.value)}/></Field>
   {result&&<p role={result.ok?"status":"alert"}>{result.text}</p>}
   <Acts><Btn primary icon={Send} busy={busy} why={desc.trim().length<5?t.noSend:null} onClick={()=>void send()}>{t.send}</Btn></Acts>
   {desc.trim().length<5&&<p className={cx.note} aria-hidden="true">{t.noSend}</p>}
  </Card>
  </div>
  <div className={cx.end}/>
  {item&&<Drawer title={item[0]} onClose={()=>setOpen(null)} lang={lang} width={560}><ol className={cx.lines}>{item[1].map((step,i)=><li key={step} className={cx.line}><b>{i+1}</b><span>{step}</span></li>)}</ol></Drawer>}
 </Page>;
}
export default DoctorHelp;
