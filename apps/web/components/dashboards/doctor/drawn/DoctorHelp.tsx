"use client";
/**
 * Help, exactly as drawn (2-doctor.html, the side menu's Help, 13 Dec 2026): Back, the head "Help" with "How to do common tasks", the card
 * "How to" (five wide buttons, each opening its steps), and "Still stuck?" with the support line, "Describe the problem" and Send to support.
 *
 * The steps are the drawing's own help texts (HELP in 2-doctor.html), in English and French. The support line is a hospital setting not yet held by the facility profile: "—" with the
 * reason. Sending to support has no service: drawn, disabled, with the reason.
 */
import {useState} from "react";
import {ArrowLeft,CircleHelp,LifeBuoy,Send,ListChecks} from "lucide-react";
import {useRouter} from "next/navigation";
import {Acts,Btn,Card,Drawer,Field,Head,Page,cx,useLang,type Lang} from "./Kit";
import {useFacilityProfile} from "../../../../lib/facility-profile";

const TEXT={
 en:{back:"Back",title:"Help",line:"How to do common tasks",how:"How to",stuck:"Still stuck?",describe:"Describe the problem",send:"Send to support",
  noLine:"No support line is set in the hospital profile yet.",noSend:"Not connected yet: sending to support has no service.",
  items:[["Attend the next patient",["Open My work.","Press Attend next patient.","Check the allergy banner before prescribing."]],
   ["Order a laboratory test",["Open the patient.","Choose Order lab, search and tick the tests.","Send. Results arrive in Results inbox."]],
   ["Acknowledge a critical result",["Open Notifications.","Press Acknowledge now.","Choose what you did."]],
   ["Hand over at the end of a shift",["Open Handover.","Write each patient.","Send and check it is accepted."]],
   ["Work without a connection",["Click the server status at the top.","Keep writing; items are queued.","Send urgent orders on paper."]]] as const},
 fr:{back:"Retour",title:"Aide",line:"Comment faire les tâches courantes",how:"Comment faire",stuck:"Toujours bloqué ?",describe:"Décrivez le problème",send:"Envoyer au support",
  noLine:"Aucune ligne de support n’est encore saisie dans le profil de l’hôpital.",noSend:"Pas encore relié : l’envoi au support n’a pas de service.",
  items:[["Recevoir le patient suivant",["Ouvrez Mon travail.","Appuyez sur Recevoir le patient suivant.","Vérifiez le bandeau d’allergies avant de prescrire."]],
   ["Demander un examen de laboratoire",["Ouvrez le patient.","Choisissez Demander un examen, cherchez et cochez les examens.","Envoyez. Les résultats arrivent dans Résultats reçus."]],
   ["Accuser réception d’un résultat critique",["Ouvrez Notifications.","Appuyez sur Acquitter maintenant.","Choisissez ce que vous avez fait."]],
   ["Transmettre en fin de garde",["Ouvrez Transmissions.","Rédigez chaque patient.","Envoyez et vérifiez qu’elle est acceptée."]],
   ["Travailler sans connexion",["Cliquez sur l’état du serveur en haut.","Continuez d’écrire ; les éléments sont mis en attente.","Envoyez les demandes urgentes sur papier."]]] as const},
} as const;

export function DoctorHelp({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const phone=useFacilityProfile().values.phone;
 const router=useRouter();
 const [open,setOpen]=useState<number|null>(null);
 const item=open===null?null:t.items[open];
 return <Page data-drawn-doctor="help">
  <Head icon={CircleHelp} title={t.title} line={t.line} id="hp-title" back={<Btn icon={ArrowLeft} onClick={()=>router.back()}>{t.back}</Btn>}/>
  {/* 19 Dec measured: the drawing's help column is 735px of 1128 (65%), cards stacked; the list had gap10's height:10px, so its rows overlapped "Still stuck?". */}
  <div className={cx.helpCol}>
  <Card icon={ListChecks} title={t.how} id="hp-how"><div className={cx.helpList}>{t.items.map(([label],i)=><Btn key={label} wide icon={CircleHelp} onClick={()=>setOpen(i)}>{label}</Btn>)}</div></Card>
  <div className={cx.gap10}/>
  <Card icon={LifeBuoy} title={t.stuck} id="hp-stuck">
   {phone?<p className={cx.g}><a href={"tel:"+phone.replace(/\s+/g,"")}>{phone}</a></p>:<p className={cx.g}><span aria-hidden="true">—</span><span className={cx.why}>{t.noLine}</span></p>}
   <Field id="hp-desc" label={t.describe}><textarea id="hp-desc" className={cx.in}/></Field>
   <Acts><Btn primary icon={Send} why={t.noSend}>{t.send}</Btn></Acts>
  </Card>
  </div>
  <div className={cx.end}/>
  {item&&<Drawer title={item[0]} onClose={()=>setOpen(null)} lang={lang} width={560}><ol className={cx.lines}>{item[1].map((step,i)=><li key={step} className={cx.line}><b>{i+1}</b><span>{step}</span></li>)}</ol></Drawer>}
 </Page>;
}
export default DoctorHelp;
