"use client";
/**
 * Stock requests, exactly as drawn (2-doctor.html, item under Help, the department request page, 13 Dec 2026): the head "Stock requests" with
 * "<department> / doctor · requests sent to the stock office", Back to my workspace, New request, the ten state chips with their counts, the
 * search and the list.
 *
 * Department stock requests are not recorded on the server yet (no request record or stock office queue the doctor may use): the chips, the
 * list says it is not connected; New request opens the drawn form, whose Submit and Save draft say nothing was saved.
 */
import {useState} from "react";
import {ArrowLeft,Package,Plus} from "lucide-react";
import {Btn,Head,Page,cx,useLang,type Lang} from "./Kit";
import {StockRequestForm} from "../../../shared-drawn/StockRequestForm";

const STATES={en:["All","Draft","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"],fr:["Toutes","Brouillon","Envoyée","Approuvée","En préparation","Délivrée","Délivrée en partie","Reçue","Refusée","Annulée"]};
const TEXT={
 en:{title:"Stock requests",line:"Doctor · requests sent to the stock office",back:"Back to my workspace",add:"New request",states:"Status",search:"Search number, item or reason",
  none:"Not connected yet: department stock requests are not recorded on the server, so there is no list and no request to send."},
 fr:{title:"Demandes de stock",line:"Médecin · demandes envoyées au magasin",back:"Retour à mon espace",add:"Nouvelle demande",states:"État",search:"Rechercher un numéro, un article ou un motif",
  none:"Pas encore relié : les demandes de stock du service ne sont pas enregistrées sur le serveur ; il n’y a ni liste ni demande à envoyer."},
} as const;

export function DoctorStockRequests({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [state,setState]=useState(0),[form,setForm]=useState(false);
 if(form)return <Page data-drawn-doctor="stock-request-form"><StockRequestForm lang={lang} dept={lang==="fr"?"Consultations / médecin":"Outpatients / doctor"} onBack={()=>setForm(false)}/></Page>;
 return <Page data-drawn-doctor="stock-requests">
  <Head icon={Package} title={t.title} line={t.line} id="sr-title" actions={<><Btn icon={ArrowLeft} href="/workforce">{t.back}</Btn><Btn primary icon={Plus} onClick={()=>setForm(true)}>{t.add}</Btn></>}/>
  <div className={cx.tabs} role="group" aria-label={t.states}>{STATES[lang].map((w,i)=><button key={w} type="button" className={cx.tab} aria-pressed={i===state} onClick={()=>setState(i)}>{w} <b aria-hidden="true">—</b></button>)}</div>
  <input className={cx.in} type="search" aria-label={t.search} placeholder={t.search} aria-describedby="sr-why"/>
  <div className={cx.gap10}/>
  <div className={cx.card}><p className={cx.empty} id="sr-why">{t.none}</p></div>
  <div className={cx.end}/>
 </Page>;
}
export default DoctorStockRequests;
