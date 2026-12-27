"use client";
/** The bed cannot be freed yet: the discharge waits for the cashier, or billing does not answer. The medical discharge is already signed. The ward
 *  goes on only with a recorded reason: an urgent transfer never waits, and neither does the ward when billing is silent. At night, in the hours the hospital chose, it may let an unpaid patient leave. */
import {useState} from "react";
import Link from "next/link";
import {AlertTriangle,LogOut,Moon,RefreshCw,Wallet} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {withoutPayment,type DischargeWaitCode,type WithoutPayment} from "../../lib/beds/discharge-payment.mjs";
import {Field} from "../dashboards/kit/Form";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";

/** `transfer`: the outcome is "Sent to another hospital", so the urgent transfer may be written here. Every other departure waits. */
export function PaymentWait({lang,code,busy,patientId,transfer=false,onRetry,onGoOn}:{lang:"en"|"fr";code:DischargeWaitCode;busy:boolean;patientId?:string|null;transfer?:boolean;onRetry?:()=>void;onGoOn:(ground:WithoutPayment)=>void}){
 const billingOn=useModuleOn("M19"),fr=lang==="fr",silent=code==="billing_not_answering";
 const [why,setWhy]=useState("");
 // At night nobody who may release a patient is there. Billing checks the hospital's hours, so this never opens the bed by day.
 const [night,setNight]=useState(""),nightGround=withoutPayment("NIGHT_RELEASE",night);
 const ground=withoutPayment(silent?"BILLING_SILENT":"URGENT_TRANSFER",why);
 return <div className={"cx-note "+(silent?"warn":"urg")+" "+bb.clearanceAlert} role="alert" data-payment-wait={code}>
  <strong><AlertTriangle size={16} aria-hidden="true"/> {silent?(fr?"La facturation ne répond pas":"Billing is not answering"):(fr?"En attente de la caisse":"Waiting for the cashier")}</strong>
  <span>{silent?(fr?"La sortie est signée. On ne sait pas si le patient a payé. Réessayez, ou écrivez pourquoi le lit est libéré maintenant.":"The discharge is signed. Nobody can tell whether the patient has paid. Try again, or write why the bed is freed now.")
   :(fr?("La sortie est signée. Le lit sera libéré quand le patient aura payé à la caisse, ou quand la direction aura accordé la sortie. Un transfert urgent n’attend pas : "+(transfer?"écrivez le motif.":"notez « Transféré vers un autre hôpital » dans le dossier du patient.")):("The discharge is signed. The bed can be freed once the patient has paid at the cashier, or once hospital management has released them. An urgent transfer does not wait: "+(transfer?"write the reason.":"record “Sent to another hospital” in the patient’s record.")))}</span>
  {(silent||transfer)&&<Field label={silent?(fr?"Motif pour continuer sans la caisse":"Reason to go on without the cashier"):(fr?"Transfert urgent : motif":"Urgent transfer: reason")} lang={lang}><input id="pw-why" maxLength={500} autoComplete="off" value={why} onChange={e=>setWhy(e.target.value)}/></Field>}
  {!silent&&!transfer&&<Field label={fr?"La nuit, caisse fermée : motif de la sortie sans paiement (la somme reste due)":"At night, cashier closed: reason to leave unpaid (the debt stays owed)"} lang={lang}><input id="pw-night" maxLength={500} autoComplete="off" value={night} onChange={e=>setNight(e.target.value)}/></Field>}
  <div className="cx-row">
   {onRetry&&<button type="button" className={act.secondary+" button"} disabled={busy} onClick={onRetry}><RefreshCw aria-hidden="true"/>{fr?"Vérifier de nouveau":"Check again"}</button>}
   {(silent||transfer)&&<button type="button" className={act.secondary+" button"} disabled={busy||!ground} onClick={()=>{if(ground)onGoOn(ground);}}><LogOut aria-hidden="true"/>{silent?(fr?"Libérer le lit":"Free the bed"):(fr?"Transfert urgent : libérer le lit":"Urgent transfer: free the bed")}</button>}
   {!silent&&!transfer&&<button type="button" className={act.secondary+" button"} disabled={busy||!nightGround} onClick={()=>{if(nightGround)onGoOn(nightGround);}}><Moon aria-hidden="true"/>{fr?"Sortie de nuit : libérer le lit":"Night release: free the bed"}</button>}
   {patientId&&billingOn&&<Link className="button-secondary b" href={screenPath("M19-S01")+"?tab=folios&patientId="+patientId.toLowerCase()}><Wallet size={14} aria-hidden="true"/>{fr?"Ouvrir le folio patient":"Open patient folio"}</Link>}
  </div>
 </div>;
}
