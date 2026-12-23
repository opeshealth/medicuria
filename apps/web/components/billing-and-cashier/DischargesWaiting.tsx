"use client";
/** Patients whose bed waits for the cashier, for the people who may let one leave without paying (M19 setting discharge_release_jobs: the hospital
 *  director and the finance manager at installation). The service says who may; nothing is drawn for anybody else, or when nobody waits. The debt
 *  stays owed, and the reason, the person and the time are kept. Below: patients who left without telling anyone and still owe. */
import {useCallback,useEffect,useState} from "react";
import {BedMark} from "../ui/BedMark";
import {DoorOpen} from "lucide-react";
import {call} from "../../lib/billing-and-cashier/client";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {translate} from "../../lib/billing-and-cashier/i18n";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {billingStateWords,dischargeStatus} from "../../lib/beds/discharge-payment.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showDate} from "../../lib/facility-profile";
import {Field} from "../dashboards/kit/Form";
import {DetailPanel} from "../ui/DetailPanel";

type Item={encounterRef:string;patientRef:string;patientName:string|null;wardCode:string;wardName:string;bedCode:string;dischargeSignedAt:string|null;leftAt?:string|null;state:string;cleared?:boolean;owedMinor:number|null;currency:string|null};
/** `digitsOf`: the decimals of a currency; a currency the page does not know is shown without its amount. */
export function DischargesWaiting({lang,digitsOf,onReleased}:{lang:"en"|"fr";digitsOf:(currency:string)=>number|undefined;onReleased?:()=>void}){
 const fr=lang==="fr";
 const [items,setItems]=useState<Item[]>([]),[left,setLeft]=useState<Item[]>([]),[chosen,setChosen]=useState<Item|null>(null),[why,setWhy]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const load=useCallback(async()=>{
  const r=await call<{mayRelease?:boolean;items?:Item[];left?:Item[]}>("GET","discharges/waiting");
  // A failed read keeps the list already shown; a refusal shows nothing.
  const may=r.ok&&r.data.mayRelease===true;
  if(r.ok){setItems(may&&Array.isArray(r.data.items)?r.data.items:[]);setLeft(may&&Array.isArray(r.data.left)?r.data.left:[]);}else if(r.status===401||r.status===403){setItems([]);setLeft([]);}
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy&&!chosen);
 const name=(x:Item)=>x.patientName||(fr?"Patient sans nom enregistré":"Patient without a recorded name");
 const owed=(x:Item)=>{const d=x.currency?digitsOf(x.currency):undefined;return x.owedMinor===null||!x.currency||typeof d!=="number"?"—":formatMinor(x.owedMinor,d,x.currency,lang);};
 const words=(x:Item)=>dischargeStatus({dischargeCleared:x.cleared===true,dischargeState:x.state,dischargeSignedAt:x.dischargeSignedAt},lang)?.text??"";
 const reason=why.replace(/\s+/g," ").trim();
 const release=async()=>{
  if(!chosen||busy||reason.length<3)return;
  setBusy(true);setError("");
  const r=await call("POST",`discharges/${chosen.encounterRef}/release`,{body:{patientRef:chosen.patientRef,reason}});
  setBusy(false);
  if(!r.ok&&r.code!=="discharge_already_cleared"){setError(translate(lang,"code."+r.code));return;}
  setDone(r.ok?(fr?"Sortie accordée. Le service peut libérer le lit ; la somme reste due.":"Released. The ward can free the bed; the money stays owed."):(fr?"Ce patient n’attend plus : son compte est réglé.":"This patient no longer waits: the bill is settled."));
  setChosen(null);setWhy("");announceQueueChanged();onReleased?.();await load();
 };
 const gone=left.length>0&&<section className="cx-card" aria-labelledby="left-without-paying" data-left-without-paying="">
  <h2 id="left-without-paying">{fr?"Partis sans prévenir, somme toujours due":"Left without telling anyone, still owed"}</h2>
  <table className="list-rows"><caption className="visually-hidden">{fr?"Partis sans prévenir, somme toujours due":"Left without telling anyone, still owed"}</caption>
   <thead><tr><th scope="col">Patient</th><th scope="col">{fr?"Service et lit":"Ward and bed"}</th><th scope="col">{fr?"Départ noté le":"Departure recorded"}</th><th scope="col">{fr?"État":"State"}</th><th scope="col">{fr?"Reste à payer":"Outstanding"}</th></tr></thead>
   <tbody>{left.map(x=><tr key={x.encounterRef}><td data-label="Patient" data-primary="">{name(x)}</td><td data-label={fr?"Service et lit":"Ward and bed"}>{x.bedCode?<BedMark/>:null}{[x.wardCode,x.bedCode].filter(Boolean).join(" · ")||"—"}</td>
    <td data-label={fr?"Départ noté le":"Departure recorded"} className="tnum">{x.leftAt?showDate(x.leftAt,lang):"—"}</td><td data-label={fr?"État":"State"}>{billingStateWords(x.state,lang)}</td><td data-label={fr?"Reste à payer":"Outstanding"} className="tnum">{owed(x)}</td></tr>)}</tbody></table>
 </section>;
 if(!items.length&&!done)return gone||null;
 return <><section className="cx-card" aria-labelledby="discharges-waiting" data-discharges-waiting="">
  <h2 id="discharges-waiting">{fr?"Sorties en attente de paiement":"Discharges waiting for payment"}</h2>
  {done&&<p className="cx-note ok" role="status">{done}</p>}
  {items.length>0&&<table className="list-rows"><caption className="visually-hidden">{fr?"Sorties en attente de paiement":"Discharges waiting for payment"}</caption>
   <thead><tr><th scope="col">{fr?"Patient":"Patient"}</th><th scope="col">{fr?"Service et lit":"Ward and bed"}</th><th scope="col">{fr?"État":"State"}</th><th scope="col">{fr?"Reste à payer":"Outstanding"}</th><th scope="col">{fr?"Action":"Action"}</th></tr></thead>
   <tbody>{items.map(x=><tr key={x.encounterRef}><td data-label={fr?"Patient":"Patient"} data-primary="">{name(x)}</td><td data-label={fr?"Service et lit":"Ward and bed"}>{x.bedCode?<BedMark/>:null}{[x.wardCode,x.bedCode].filter(Boolean).join(" · ")||"—"}</td>
    <td data-label={fr?"État":"State"}>{words(x)}</td><td data-label={fr?"Reste à payer":"Outstanding"} className="tnum">{owed(x)}</td>
    <td data-action="">{x.cleared!==true&&<button type="button" className="button-secondary" aria-haspopup="dialog" aria-label={(fr?"Laisser sortir sans paiement : ":"Release without payment: ")+name(x)} onClick={()=>{setChosen(x);setWhy("");setError("");setDone("");}}><DoorOpen aria-hidden="true"/>{fr?"Laisser sortir sans paiement":"Release without payment"}</button>}</td></tr>)}</tbody></table>}
  <DetailPanel open={!!chosen} onClose={()=>setChosen(null)} title={fr?"Laisser sortir sans paiement":"Release without payment"} closeLabel={fr?"Fermer":"Close"}>
   {chosen&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void release();}}>
    <p><strong>{name(chosen)}</strong> · {chosen.bedCode?<BedMark/>:null}{[chosen.wardCode,chosen.bedCode].filter(Boolean).join(" · ")} · {words(chosen)}</p>
    <p>{fr?"Le patient peut quitter l’hôpital. La somme reste due sur son compte. Votre nom et le motif sont conservés.":"The patient may leave the hospital. The money stays owed on the account. Your name and the reason are kept."}</p>
    <Field label={fr?"Motif":"Reason"} lang={lang} required><textarea id="dw-why" rows={3} maxLength={500} value={why} onChange={e=>setWhy(e.target.value)}/></Field>
    {error&&<p role="alert">{error}</p>}
    <div className="cx-row"><button className="button" type="submit" disabled={busy||reason.length<3}><DoorOpen aria-hidden="true"/>{fr?"Laisser sortir":"Release"}</button></div>
   </form>}
  </DetailPanel>
 </section>{gone}</>;
}
