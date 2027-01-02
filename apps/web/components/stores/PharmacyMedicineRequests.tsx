"use client";
/**
 * The pharmacy's Procurement page (5-pharmacy.html): "Request from stores" for one medicine and a quantity, then the requests by state:
 * Waiting for stores, Approved, Received. The stores answer on their request queue (MedicineRequests). When the medicine arrives the
 * pharmacy confirms the quantity here and records the batch under Inventory, as drawn. The numbers and rules are the server's.
 * Drawn with the pharmacy's own page kit; rendered by PharmacyDrawnPages inside its frame.
 */
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {AlertTriangle,FilePlus,Info,PackageCheck,Printer,Send,ShoppingCart,Truck} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {PHARMACY_UNIT,createMedicineRequest,failure,getRequestUnits,listMedicineRequests,medicineUnits,newCommandId,receiveMedicineRequest,retryable,type MedicineRequest,type RequestUnit} from "../../lib/stock-requests/api";
import {refusalText} from "../../lib/stock-requests/labels";
import {registeredFor,type Move} from "../../lib/stock-requests/registered";
import {B,Bar,Field,List,Note,Ok,Tag,useDrawer,useIo,useRead,useSay,type Lang} from "../pharmacy/drawn/kit";
import {useClock,useMedicineNames} from "../pharmacy/drawn/data";
import {printStockList} from "../stock-office/StockHeadActions";
import {RAISES,useStockRights} from "../stock-office/stock-who-may";

const STATE:Record<MedicineRequest["status"],{key:string;tone:string;en:string;fr:string}>={
 WAITING:{key:"WAITING",tone:"Waiting",en:"Waiting for stores",fr:"En attente du magasin"},APPROVED:{key:"APPROVED",tone:"Approved",en:"Approved",fr:"Approuvé"},
 REJECTED:{key:"REJECTED",tone:"Rejected",en:"Refused",fr:"Refusé"},RECEIVED:{key:"RECEIVED",tone:"Received",en:"Received",fr:"Reçu"}};
/** The reason an action failed, in words. */
const why=(e:unknown,lang:Lang)=>{const f=failure(e);return f.kind==="denied"
 ?(lang==="fr"?"Votre poste ne permet pas de demander des médicaments au magasin.":"Your job cannot request medicines from the stores."):refusalText(lang,f.code);};
/** Sends one intent: the same command id is kept while no answer came, so a retry never makes a second request. */
function useSend(done:()=>void){
 const {lang}=useSay();const id=useRef("");const [busy,setBusy]=useState(false),[err,setErr]=useState("");
 const send=async(act:(commandId:string)=>Promise<unknown>)=>{
  if(!id.current)id.current=newCommandId();
  setBusy(true);setErr("");
  try{await act(id.current);id.current="";done();}
  catch(e){if(!retryable(failure(e)))id.current="";setErr(why(e,lang));}
  finally{setBusy(false);}
 };
 return {send,busy,err,setErr};
}

/**
 * The department the medicine is asked for: the person's own units that the hospital allows (M22 medicine_request_units). One unit is used
 * without asking; with several the person chooses. When none is known the pharmacy's is sent and the service decides.
 */
export function useAskingUnit():{unitCode:string;field:ReactNode}{
 const {lang,say}=useSay();const [units,setUnits]=useState<RequestUnit[]>([]),[picked,setPicked]=useState("");
 useEffect(()=>{let live=true;getRequestUnits().then(u=>{if(live)setUnits(medicineUnits(u));},()=>{/* the service decides on the request */});return()=>{live=false;};},[]);
 const unitCode=picked||(units.find(u=>u.unitCode===PHARMACY_UNIT)??units[0])?.unitCode||PHARMACY_UNIT;
 return {unitCode,field:units.length>1?<Field label={say("Department","Service")}><select value={unitCode} onChange={e=>setPicked(e.target.value)}>{units.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}</select></Field>:null};
}

/** The pharmacy asks for a medicine, also one that is not yet in the list. */
function RequestForm({done}:{done:()=>void}){
 const {lang,say}=useSay();const med=useMedicineNames(lang);const {send,busy,err,setErr}=useSend(done);
 const [name,setName]=useState(""),[quantity,setQuantity]=useState("");const asking=useAskingUnit();
 const submit=()=>{
  const text=name.trim(),n=Number(quantity);
  if(text.length<2||!Number.isSafeInteger(n)||n<1)return setErr(say("Give the medicine and a whole quantity above 0.","Indiquez le médicament et une quantité entière supérieure à 0."));
  // The code goes along when the name is one of the hospital's medicines; a name typed by hand is sent as it is.
  const known=med.list.find(m=>m.name.toLowerCase()===text.toLowerCase());
  void send(commandId=>createMedicineRequest({unitCode:asking.unitCode,medicineCode:known?known.code.toUpperCase():null,medicineName:known?.name??text,quantity:n,unit:null,commandId}));
 };
 return <>{asking.field}<Field label={say("Medicine","Médicament")}><input value={name} list="ph-request-medicines" maxLength={240} onChange={e=>setName(e.target.value)}/></Field>
  <datalist id="ph-request-medicines">{[...new Set(med.list.map(m=>m.name))].map(n=><option key={n} value={n}/>)}</datalist>
  <Field label={say("Quantity","Quantité")}><input type="number" min={1} value={quantity} onChange={e=>setQuantity(e.target.value)}/></Field>
  <Note icon={Info}>{say("The stores approve and deliver. The pharmacy records the delivery under Inventory.","Le magasin approuve et livre. La pharmacie enregistre la livraison dans l’inventaire.")}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={submit}>{say("Send to stores","Envoyer au magasin")}</Ok></>;
}
/** The pharmacy confirms how much arrived. */
function ReceiveForm({r,next,done}:{r:MedicineRequest;/** The batch form opens by itself after this one. */next:boolean;done:(received:number)=>void}){
 const {say}=useSay();const got=useRef(0),{send,busy,err,setErr}=useSend(()=>done(got.current));
 const [quantity,setQuantity]=useState(String(r.quantity)),[note,setNote]=useState("");
 const submit=()=>{
  const n=Number(quantity);
  if(quantity.trim()===""||!Number.isSafeInteger(n)||n<0||n>r.quantity)return setErr(say(`Give a quantity from 0 to ${r.quantity}.`,`Indiquez une quantité de 0 à ${r.quantity}.`));
  if(n<r.quantity&&note.trim().length<5)return setErr(say("Less arrived than was requested: say why (at least 5 letters).","Il est arrivé moins que demandé : dites pourquoi (au moins 5 lettres)."));
  got.current=n;
  void send(commandId=>receiveMedicineRequest(r.requestNo,{quantityReceived:n,note:note.trim()||null,expectedVersion:r.version,commandId}));
 };
 return <><p><b>{r.medicineName}</b> · {r.requestNo}</p>
  <Field label={say("Quantity received","Quantité reçue")}><input type="number" min={0} max={r.quantity} value={quantity} onChange={e=>setQuantity(e.target.value)}/></Field>
  <Field label={say("Note","Note")}><textarea rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></Field>
  <Note icon={Info}>{next?say("Next, the batch and the expiry are recorded for the pharmacy’s stock.","Ensuite, le lot et la péremption sont enregistrés pour le stock de la pharmacie."):say(`Then record the batch under Inventory, Receive delivery, with ${r.requestNo} as the source.`,`Enregistrez ensuite le lot dans Inventaire, Recevoir une livraison, avec ${r.requestNo} comme source.`)}</Note>
  <Ok err={err} icon={PackageCheck} off={busy&&say("Working…","En cours…")} onClick={submit}>{say("Confirm receipt","Confirmer la réception")}</Ok></>;
}

/** The pharmacy's own requests, and whether what was received is already in its stock. */
export function PharmacyMedicineRequests({batchForm}:{/** The pharmacy's own "Receive delivery" form for a received request; absent when this job records no stock. */batchForm?:(r:MedicineRequest,done:()=>void)=>ReactNode}={}){
 const {lang,say}=useSay();const {toast}=useIo();const {date}=useClock();const drawer=useDrawer();const [readAgain,setReadAgain]=useState(0),moves=useRead<Move[]>("movements",readAgain);
 const [rows,setRows]=useState<MedicineRequest[]|null>(null),[fail,setFail]=useState("");
 const load=useCallback(()=>{void listMedicineRequests("mine").then(r=>{setRows(r);setFail("");},e=>{setRows([]);setFail(why(e,lang));});},[lang]);
 useEffect(load,[load]);
 // The stores answer from their own page: read again every 30 seconds while this one is visible.
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return()=>clearInterval(id);},[load]);
 // Who may also write a purchase requisition (the pharmacy technician) goes to its own drawn page from here.
 const rights=useStockRights([RAISES]),buys=rights.phase!=="loading"&&rights.can(RAISES)!==false;
 const ok=(message:string)=>()=>{drawer.close();toast(message);load();};
 // Receipt confirmed: the batch form of the same delivery opens at once, already naming the medicine, the quantity and the request.
 const record=(r:MedicineRequest)=>{if(batchForm)drawer.open({title:<>{say("Record the batch","Enregistrer le lot")} · {r.medicineName}</>,body:batchForm(r,()=>{setReadAgain(n=>n+1);ok(say("Delivery recorded, waiting for a second person","Livraison enregistrée, en attente d’une seconde personne"))();})});};
 const received=(r:MedicineRequest)=>(quantity:number)=>{
  if(!batchForm||quantity<1)return ok(say("Receipt confirmed. Record the batch under Inventory","Réception confirmée. Enregistrez le lot dans l’inventaire"))();
  toast(say("Receipt confirmed. Now the batch","Réception confirmée. Maintenant le lot"));load();record({...r,status:"RECEIVED",quantityReceived:quantity});
 };
 // Nothing of this delivery is in the pharmacy's stock yet: only then the form is offered, so a delivery is not recorded twice.
 const missing=(r:MedicineRequest)=>{if(!Array.isArray(moves))return false;const x=registeredFor(r.requestNo,moves);return x.approved+x.waiting===0;};
 // The delivery and the inventory are two records: a received request shows both quantities, so a difference is seen here.
 const inInventory=(r:MedicineRequest)=>{if(r.status!=="RECEIVED"||!r.quantityReceived||!Array.isArray(moves))return null;
  const x=registeredFor(r.requestNo,moves),got=r.quantityReceived;
  if(x.approved===got)return <><br/><small>{say(`${got} recorded in Inventory`,`${got} enregistrés dans l’inventaire`)}</small></>;
  if(x.approved+x.waiting===got)return <><br/><small>{say("Recorded in Inventory, waiting for approval","Enregistré dans l’inventaire, en attente d’approbation")}</small></>;
  return <><br/><Tag tone="Waiting" text={x.approved+x.waiting===0?say(`Not found in Inventory with source ${r.requestNo}`,`Introuvable dans l’inventaire avec la source ${r.requestNo}`)
   :say(`Difference: ${got} received, ${x.approved+x.waiting} in Inventory`,`Écart : ${got} reçus, ${x.approved+x.waiting} dans l’inventaire`)}/></>;};
 const stateText=(r:MedicineRequest)=>say(STATE[r.status].en,STATE[r.status].fr);
 return <><Bar><B icon={ShoppingCart} primary onClick={()=>drawer.open({title:say("Request from stores","Demander au magasin"),body:<RequestForm done={ok(say("Request sent to the stores","Demande envoyée au magasin"))}/>})}>{say("Request from stores","Demander au magasin")}</B>
   {buys&&<B icon={FilePlus} href="/workforce/procurement/purchase-requisitions">{say("Purchase requisitions","Demandes d’achat")}</B>}
   {/* Every request read, whatever is filtered on the page. */}
   {!!rows?.length&&<B icon={Printer} onClick={()=>printStockList({title:say("Medicine requests to the stores","Demandes de médicaments au magasin"),lang,cols:[say("Request","Demande"),say("Medicine","Médicament"),say("Requested","Demandé"),say("Received","Reçu"),say("State","État")],
    rows:rows.map(r=>[<span key="r"><b>{r.requestNo}</b><small>{date(r.requestedAt)}</small></span>,r.medicineName,r.quantity,r.quantityReceived??"—",<span key="s">{stateText(r)}{r.status==="REJECTED"&&r.decisionNote&&<small>{r.decisionNote}</small>}</span>])})}>{say("Print list","Imprimer la liste")}</B>}</Bar>
  {fail&&<Note tone="warn" icon={AlertTriangle}>{fail}</Note>}
  <List rows={rows} keyOf={r=>r.requestNo} label={say("Procurement","Achats")} search={r=>r.requestNo+" "+r.medicineName} chips={Object.values(STATE).map(x=>({key:x.key,text:say(x.en,x.fr)}))} chipOf={r=>r.status}
   empty={say("Nothing matches.","Rien ne correspond.")} cols={[
    {head:say("Request","Demande"),cell:r=><>{r.requestNo}<br/><small>{date(r.requestedAt)}</small></>,sort:r=>r.requestNo},
    {head:say("Medicine","Médicament"),cell:r=>r.medicineName,sort:r=>r.medicineName},
    {head:say("Quantity","Quantité"),cell:r=>r.quantityReceived!==null&&r.quantityReceived<r.quantity?say(`${r.quantityReceived} of ${r.quantity}`,`${r.quantityReceived} sur ${r.quantity}`):String(r.quantity)},
    {head:say("State","État"),cell:r=><><Tag tone={STATE[r.status].tone} text={stateText(r)}/>{r.status==="REJECTED"&&r.decisionNote&&<><br/><small>{r.decisionNote}</small></>}{inInventory(r)}</>,sort:stateText},
    {head:"",cell:r=>r.status==="APPROVED"?<B icon={PackageCheck} onClick={()=>drawer.open({title:say("Confirm receipt","Confirmer la réception"),body:<ReceiveForm r={r} next={Boolean(batchForm)} done={received(r)}/>})}>{say("Confirm receipt","Confirmer la réception")}</B>
     :r.status==="RECEIVED"&&r.quantityReceived?batchForm&&missing(r)?<B icon={Truck} primary onClick={()=>record(r)}>{say("Record the batch","Enregistrer le lot")}</B>:<B icon={Truck} href={screenPath("M22-S01")}>{say("Open Inventory","Ouvrir l’inventaire")}</B>:null}]}/>
  {drawer.node}</>;
}
