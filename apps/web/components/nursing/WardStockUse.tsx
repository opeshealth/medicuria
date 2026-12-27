"use client";
/**
 * After a dose was given from the ward's own stock: the nurse says from which place and how many boxes, tablets or bottles, and the pharmacy's stock
 * goes down by that. It is asked after the dose is recorded, so it never delays the dose. One line for each dose; a controlled medicine goes through
 * the pharmacy, with its witness.
 */
import {useEffect,useId,useRef,useState} from "react";
import {PackageMinus} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {bff} from "../../lib/clinical-bff";
import {askClearNumber} from "../../lib/clear-number";
import {intentIds} from "../../lib/uuid";
import {refusedMessage} from "../../lib/clinical/server-message";
import css from "./nurse-medication-round.module.css";

type Place={locationCode:string;available:string};
type Stock={unit:string|null;controlled:boolean;places:Place[]};
const T={
 en:{title:"Taken from the ward stock",place:"Place",choose:"Choose…",qty:"Quantity taken",save:"Record what was taken",saved:"Recorded. The stock of this place went down.",already:"What was taken for this dose is already recorded.",
  none:"The pharmacy shows no stock of this medicine in a ward place: tell the pharmacy what you used.",controlled:"Controlled medicine: ask the pharmacy to record what was taken, with a witness.",failed:"The ward stock could not be read. Tell the pharmacy what you used.",
  need:"Choose the place and write how many.",left:"left",lost:"No answer from the service. Press the button again.",refused:"Not recorded: ",short:"Not enough left in that place according to the stock. Check the place, or tell the pharmacy."},
 fr:{title:"Pris dans le stock du service",place:"Emplacement",choose:"Choisir…",qty:"Quantité prise",save:"Noter ce qui a été pris",saved:"Enregistré. Le stock de cet emplacement a diminué.",already:"Ce qui a été pris pour cette dose est déjà enregistré.",
  none:"La pharmacie n’a aucun stock de ce médicament dans un emplacement du service : dites à la pharmacie ce que vous avez utilisé.",controlled:"Stupéfiant : demandez à la pharmacie de noter ce qui a été pris, avec un témoin.",failed:"Le stock du service n’a pas pu être lu. Dites à la pharmacie ce que vous avez utilisé.",
  need:"Choisissez l’emplacement et écrivez la quantité.",left:"restant",lost:"Le service n’a pas répondu. Appuyez de nouveau sur le bouton.",refused:"Non enregistré : ",short:"D’après le stock, il n’en reste pas assez à cet emplacement. Vérifiez l’emplacement ou prévenez la pharmacie."},
} as const;
/** Takes the medicine of one dose from the ward stock. A controlled medicine is left to the pharmacy. */
export function WardStockUse({doseId,orderId,lang}:{doseId:string;orderId:string;lang:"en"|"fr"}){
 const t=T[lang],id=useId(),ids=useRef(intentIds()).current;
 const [stock,setStock]=useState<Stock|null|"failed">(null),[place,setPlace]=useState(""),[qty,setQty]=useState(""),[msg,setMsg]=useState(""),[err,setErr]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;setStock(null);
  void bff<Stock>("pharmacy","GET","orders/"+orderId.toLowerCase()+"/ward-stock").then(r=>{if(live)setStock(r.ok&&Array.isArray(r.data?.places)?r.data:"failed");});
  return()=>{live=false;};
 },[orderId]);
 const save=async()=>{
  const unclear=askClearNumber(qty,lang==="fr");if(unclear){setErr(unclear);return;}
  const quantity=qty.trim().replace(",",".");
  if(!place||!/^\d{1,6}(\.\d{1,4})?$/.test(quantity)||!(Number(quantity)>0)){setErr(t.need);return;}
  if(busy)return;
  setBusy(true);setErr("");
  // One key per answer: pressing again after a lost reply never lowers the stock twice.
  const intent=doseId+"|"+place+"|"+quantity;
  const r=await bff("pharmacy","POST","ward-stock-uses",{body:{doseRef:doseId.toLowerCase(),orderRef:orderId.toLowerCase(),locationCode:place,quantity},idempotencyKey:ids.id(intent)});
  ids.settle(intent,r.status);setBusy(false);
  if(r.ok)setMsg(t.saved);
  else if(r.error==="already_recorded")setMsg(t.already);
  else setErr(r.status===0||r.status>=500?t.lost:r.error==="no_eligible_stock"?t.short:refusedMessage(t.refused,r.error,lang));
 };
 if(stock===null)return null;
 const words=msg||(stock==="failed"?t.failed:stock.controlled?t.controlled:!stock.places.length?t.none:"");
 return <div role="group" aria-label={t.title} data-ward-stock-use="">
  <p className={css.line}><b>{t.title}</b></p>
  {words||stock==="failed"?<p className={css.line} role="status">{words}</p>:<>
   <div className={css.row}>
    <div className={css.field}><label className={css.label} htmlFor={id+"-p"}><WordIcon words={t.place}/>{t.place}</label><select className={css.in} id={id+"-p"} value={place} onChange={e=>{setPlace(e.target.value);setErr("");}}><option value="">{t.choose}</option>
     {stock.places.map(p=><option key={p.locationCode} value={p.locationCode}>{p.locationCode.replace(/_/g," ")} · {Number(p.available)} {t.left}</option>)}</select></div>
    <div className={css.field}><label className={css.label} htmlFor={id+"-q"}><WordIcon words={t.qty}/>{t.qty}{stock.unit?` (${stock.unit.toLowerCase()})`:""}</label><input className={css.in} id={id+"-q"} inputMode="decimal" autoComplete="off" maxLength={11} value={qty} aria-invalid={err?true:undefined} aria-describedby={err?id+"-e":undefined} onChange={e=>{setQty(e.target.value);setErr("");}}/></div>
    <button type="button" className={"button-secondary "+css.btn} disabled={busy} onClick={()=>void save()}><PackageMinus aria-hidden="true"/>{t.save}</button>
   </div>
   {err&&<p id={id+"-e"} role="alert">{err}</p>}</>}
 </div>;
}
