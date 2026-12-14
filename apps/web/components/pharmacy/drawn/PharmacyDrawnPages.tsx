"use client";
/**
 * The pharmacist's pages, exactly as the owner's drawing draws them (5-pharmacy.html, <pha_pages.js> PG[...]): one .page with its h2 and the
 * drawn bars, tabs, lists, sections and drawers, in the drawing's order and words (English and French). This is the only UI on these routes
 * for the pharmacist: the older pharmacy screens are not rendered under, beside or behind them (they stay in the code for other roles).
 * Reads and commands are the pharmacy service's own (/api/pharmacy/proxy). A drawn part with no service yet stays in its drawn place,
 * disabled, with the reason read out by screen readers. Nothing here is sample data.
 */
import Link from "next/link";
import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import type {PharmacyFocus} from "./route";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {AlertTriangle,ArrowLeftRight,Barcode,BookOpen,CalendarClock,Check,CheckCheck,CircleCheck,ClipboardCheck,Download,Eye,FileText,FolderOpen,Info,Lock,MoreHorizontal,Pill,Play,Plus,Printer,RefreshCw,Send,ShoppingCart,SlidersHorizontal,Trash2,Truck,Undo2} from "lucide-react";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {stateLabel,serverMessage} from "../../../lib/clinical/server-message";
import {batchHref,medicineHref,prescriptionHref,stockViewHref} from "../detail-links";
import {B,Bar,Card,Field,Lead,Line,List,Note,Ok,PharmacyFrame,Table2,Tabs,Tag,Todo,css,isId,rowsOf,s,useDrawer,useIo,useRead,useSay,NOT_YET,type Col,type Row} from "./kit";
import {actWord,daysTo,nameOf,priorityOf,since,sortedWaiting,stageOf,statusOf,stockState,useClock,useMedicineNames,word} from "./data";
import {DispenseDrawer,codesOf,drawerTitle} from "./dispense";
import {DocPreview} from "./prints";
import {DOCLIST,type DocData,type DocId} from "./prints-data";
import {usePrintLetterhead} from "../../print/Letterhead";
import {medicationCall} from "../../../lib/medication/client";
import {failure,listRequests,type StockRequestSummary} from "../../../lib/stock-requests/api";

export type PharmacyPage="queue"|"dispensing"|"patients"|"druginfo"|"inventory"|"procurement"|"reports"|"review"|"counselling"|"interactions"|"stock"|"returns"|"users"|"settings";
export const PHARMACY_PAGE_TITLE:Record<PharmacyPage,[string,string]>={queue:["Prescription Queue","File des ordonnances"],dispensing:["Dispensing","Dispensation"],patients:["Patient Medications","Médicaments du patient"],
 druginfo:["Drug Information","Informations sur les médicaments"],inventory:["Inventory","Inventaire"],procurement:["Procurement","Achats"],reports:["Reports","Rapports"],review:["Medication Review","Revue des traitements"],
 counselling:["Counselling","Conseil au patient"],interactions:["Drug Interactions","Interactions médicamenteuses"],stock:["Stock & Expiry","Stock et péremption"],returns:["Returns & Waste","Retours et déchets"],users:["Users & Roles","Utilisateurs et rôles"],settings:["Settings","Paramètres"]};

/** The record the address points at (a prescription, a medicine, a batch, a stock view); the page that holds it opens it once. */
const FocusContext=createContext<PharmacyFocus>({});
const useFocus=()=>useContext(FocusContext);
/** Runs `act` once, the first time `ready` is true. */
function useOnce(ready:boolean,act:()=>void){const done=useRef(false);useEffect(()=>{if(ready&&!done.current){done.current=true;act();}});}
export function PharmacyDrawnPage({page,focus={}}:{page:PharmacyPage;focus?:PharmacyFocus}){
 const {say}=useSay();
 const P={queue:QueuePage,dispensing:DispensingPage,patients:PatientsPage,druginfo:DrugInfoPage,inventory:InventoryPage,procurement:ProcurementPage,reports:ReportsPage,review:ReviewPage,counselling:CounsellingPage,interactions:InteractionsPage,stock:StockPage,returns:ReturnsPage,users:UsersPage,settings:SettingsPage}[page];
 return <PharmacyFrame title={say(...PHARMACY_PAGE_TITLE[page])} page={page}><FocusContext.Provider value={focus}><P/></FocusContext.Provider></PharmacyFrame>;
}

/** The queue read shared by the queue, dispensing, patient and review pages, with names and the dispense drawer. */
function useQueue(){
 const {lang,say}=useSay();const {toast}=useIo();const [tick,setTick]=useState(0);
 const raw=useRead<Row[]>("queue",tick);const rows=rowsOf(raw);
 const names=usePatientNames(rows?.map(r=>s(r.patientRef))??[]);const med=useMedicineNames(lang);
 const drawer=useDrawer();
 const [labelFor,setLabelFor]=useState("");
 const disp=(r:Row)=>{
  const st=stageOf(r);
  if(st==="Handed over"&&isId(r.latestDispenseId)){setLabelFor(s(r.latestDispenseId));return;}
  if(st==="Exception"){location.assign(screenPath("M13-S02")+"?view=exceptions");return;}
  const who=nameOf(r,names);
  drawer.open({title:drawerTitle(st,who,say),body:<DispenseDrawer key={s(r.orderRef)+" "+s(r.latestDispenseId)} row={r} patient={who} med={med} onDone={m=>{drawer.close();toast(m);setTick(n=>n+1);}} onLabel={id=>setLabelFor(id)}/>});
 };
 return {raw,rows,names,med,disp,drawer,refresh:()=>setTick(n=>n+1),labelFor,setLabelFor};
}
const pid=(r:Row)=>s(r.orderRef).slice(0,8).toUpperCase();

function QueuePage(){
 const {say}=useSay();const q=useQueue();const {time}=useClock();
 const waiting=q.rows?sortedWaiting(q.rows.filter(r=>stageOf(r)!=="Handed over")):null;
 const next=waiting?.find(r=>!r.stopRequested&&stageOf(r)!=="Exception");
 const {order}=useFocus();
 useOnce(!!order&&!!q.rows,()=>{const r=q.rows?.find(x=>s(x.orderRef).toLowerCase()===order!.toLowerCase());if(r)q.disp(r);});
 return <>
  <Bar><B icon={Play} primary off={!next&&say("Nothing is waiting","Rien n’attend")} onClick={()=>next&&q.disp(next)}>{say("Take next prescription","Prendre l’ordonnance suivante")}</B><B icon={Barcode} off={say("The scanner is not connected in the app.","Le lecteur n’est pas connecté à l’application.")}>{say("Scan barcode","Scanner le code-barres")}</B></Bar>
  {q.raw==="failed"?<Note tone="danger" icon={AlertTriangle}>{say("The queue could not be read. This does not mean it is empty.","La file n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.")}</Note>
   :<QueueList rows={waiting} q={q} time={time}/>}
  {q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/>
 </>;
}
function QueueList({rows,q,time}:{rows:Row[]|null;q:ReturnType<typeof useQueue>;time:(v:unknown)=>string}){
 const {lang,say}=useSay();
 const cols:Col<Row>[]=[{head:say("Time","Heure"),cell:r=>time(since(r)),sort:r=>since(r)},{head:say("Patient","Patient"),cell:r=>nameOf(r,q.names),sort:r=>nameOf(r,q.names)},
  {head:say("Prescription","Ordonnance"),cell:r=><Link className={css.blue} href={prescriptionHref(r.orderRef)??"#"} style={{fontWeight:700}}>{q.med(r.productCode)} × {s(r.quantity)}</Link>,sort:r=>pid(r)},
  {head:say("Priority","Priorité"),cell:r=><Tag tone={priorityOf(r)} text={word(lang,priorityOf(r))}/>,sort:r=>priorityOf(r)},
  {head:say("Status","État"),cell:r=><Tag tone={statusOf(r)} text={word(lang,statusOf(r))}/>,sort:r=>statusOf(r)},
  {head:"",cell:r=><><B icon={Pill} primary onClick={()=>q.disp(r)}>{say(...actWord(r))}</B> <B icon={MoreHorizontal} onClick={()=>q.drawer.open({title:nameOf(r,q.names),body:<More r={r} q={q}/>})}>{say("More","Plus")}</B></>}];
 return <List rows={rows} per={12} keyOf={r=>s(r.orderRef)+s(r.productCode)} label={say("Prescription Queue","File des ordonnances")} search={r=>nameOf(r,q.names)+" "+q.med(r.productCode)}
  chips={[{key:"Urgent",text:say("Urgent","Urgent")},{key:"Normal",text:say("Normal","Normal")},{key:"Counselling",text:say("Counselling","Conseil"),off:say("Counselling is not flagged by the service yet.","Le conseil n’est pas encore signalé par le service.")}]} chipOf={priorityOf}
  empty={say("Nothing is waiting.","Rien n’attend.")} cols={cols} open={r=>location.assign(prescriptionHref(r.orderRef)??"#")}/>;
}
function More({r,q}:{r:Row;q:ReturnType<typeof useQueue>}){
 const {say}=useSay();const notYet=say(...NOT_YET);
 return <div className={css.bar}><B icon={Pill} primary onClick={()=>q.disp(r)}>{say(...actWord(r))}</B><B icon={FolderOpen} href={prescriptionHref(r.orderRef)}>{say("Show details","Voir le détail")}</B>
  <B icon={Info} off={notYet}>{say("Ask the doctor","Demander au médecin")}</B><B icon={Lock} off={notYet}>{say("Put on hold","Mettre en attente")}</B></div>;
}

/** The drawing's dispensing label preview, from the recorded dispense. */
function LabelPreview({id,onClose,med}:{id:string;onClose:()=>void;med:(c:unknown)=>string}){
 const {lang,say}=useSay();const d=useRead<Row>(id?"dispenses/"+id.toLowerCase():null);const {time,date}=useClock();
 const drawer=useDrawer();
 const head=usePrintLetterhead(lang);
 const x=d&&d!=="failed"?d:null;
 const names=usePatientNames(x?[s(x.patientRef)]:[]);
 const handedAt=s(x?.handedOverAt)||s((x?.handover as Row[]|undefined)?.[0]?.occurredAt);
 if(!id)return null;
 return <div role="dialog" aria-modal="true" aria-label={say("Dispensing label","Étiquette de dispensation")} className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={`${css.box} ${css.wide}`}><button type="button" className={css.b} style={{float:"right"}} onClick={onClose}>{say("Close","Fermer")}</button><h2>{say("Dispensing label","Étiquette de dispensation")}</h2>
   <div className={css.preview}><div className={`${css.paper} ${css.label} mc-lh-paper`} lang={lang}>
    <div className={css.lh}>{head.emblem&&<img src={head.emblem} alt="" style={{width:46,height:46,objectFit:"contain"}}/>}<div><b>{head.name??""}</b><br/>{say("Pharmacy","Pharmacie")}</div></div>
    <p><b>ÉTIQUETTE DE DISPENSATION</b><br/>Dispensing label</p>
    {x?<><p><b>{s(x.patientRef)?names(x.patientRef):"—"}</b></p><table className={css.tbl}><thead><tr><th>Médicament · Medicine</th><th>Qté</th><th>Lot</th><th>Exp.</th></tr></thead><tbody><tr><td>{med(x.productCode)}</td><td>{s(x.quantity)} {s(x.unit)}</td><td>{s(x.batchNo)||"—"}</td><td>{s(x.expiryDate)||"—"}</td></tr></tbody></table>
     <p>Délivré · Dispensed {date(handedAt)} {time(handedAt)} · Réf. {s(x.dispenseId).slice(0,8).toUpperCase()}</p><p>Données enregistrées uniquement · Recorded details only</p></>:<p role="status">{d==="failed"?say("The dispense could not be read.","La dispensation n’a pas pu être lue."):"…"}</p>}
   </div></div>
   <button type="button" className={`${css.b} ${css.p}`} style={{width:"100%",justifyContent:"center",marginTop:10}} disabled={!x} onClick={()=>window.print()}><Printer aria-hidden="true"/><span>{say("Print","Imprimer")}</span></button>
  </div>{drawer.node}</div>;
}
/** Today's facility date (YYYY-MM-DD) for document numbers and windows. */
const todayStr=()=>new Date().toISOString().slice(0,10);

// ---------------- Dispensing ----------------
const DTABS=["Given today","To verify","To prepare","Awaiting second check","Ready to hand over","Exceptions"] as const;
type DTab=typeof DTABS[number];
const DTAB_FR:Record<DTab,string>={"Given today":"Remis aujourd’hui","To verify":"À vérifier","To prepare":"À préparer","Awaiting second check":"En attente du second contrôle","Ready to hand over":"Prêt à remettre","Exceptions":"Exceptions"};
function DispensingPage(){
 const {lang,say}=useSay();const q=useQueue();const {time,isToday}=useClock();const {post,toast,busy}=useIo();
 const [tab,setTab]=useState<DTab>(()=>typeof location!=="undefined"&&new URLSearchParams(location.search).get("view")==="exceptions"?"Exceptions":"Given today");
 const [tick,setTick]=useState(0);
 const dispenses=rowsOf(useRead<Row[]>("dispenses",tick));const exceptions=rowsOf(useRead<Row[]>("exceptions",tick));
 const summary=useRead<Row>("reports/summary/1",tick);const [doc,setDoc]=useState<DocId|null>(null);
 const names=usePatientNames([...(dispenses??[]),...(exceptions??[])].map(r=>s(r.patientRef)));
 const given=dispenses?.filter(d=>["HANDED_OVER","RECONCILED"].includes(s(d.status))&&isToday(d.handedOverAt||d.updatedAt)).reverse()??null;
 const open=exceptions?.filter(e=>s(e.status)!=="RESOLVED")??null;
 const n=(t:DTab)=>t==="Exceptions"?open?.length??"—":t==="Given today"?given?.length??"—":q.rows?.filter(r=>stageOf(r)===t).length??"—";
 const st=(e:Row)=>({OPEN:"Open",PROPOSED:"Proposed",RESOLVED:"Resolved"} as Record<string,string>)[s(e.status)]??s(e.status);
 const body=tab==="Exceptions"?<List rows={exceptions} keyOf={e=>s(e.exceptionId)} label={say("Exceptions","Exceptions")} search={e=>names(e.patientRef)+s(e.kind)+s(e.evidence)} chips={[{key:"Open",text:say("Open","Ouverte")},{key:"Proposed",text:say("Proposed","Proposé")},{key:"Resolved",text:say("Resolved","Résolue")}]} chipOf={st}
   empty={say("Nothing matches.","Rien ne correspond.")} cols={[{head:say("Number","Numéro"),cell:e=>s(e.exceptionId).slice(0,8).toUpperCase(),sort:e=>s(e.exceptionId)},{head:say("Kind","Type"),cell:e=><Tag tone="Open" text={stateLabel(e.kind,lang)}/>,sort:e=>s(e.kind)},{head:say("Patient","Patient"),cell:e=>names(e.patientRef),sort:e=>names(e.patientRef)},
    {head:say("What happened","Ce qui s’est passé"),cell:e=>s(e.evidence)||stateLabel(e.kind,lang)},{head:say("State","État"),cell:e=><Tag tone={st(e)} text={word(lang,st(e))}/>,sort:st},
    {head:"",cell:e=>st(e)==="Resolved"?"—":st(e)==="Proposed"?<B icon={CheckCheck} primary off={busy&&say("Working…","En cours…")} onClick={()=>void post("exceptions/"+s(e.exceptionId).toLowerCase()+"/resolution",{}).then(r=>{toast(r.ok?say("Problem resolved","Problème résolu"):serverMessage(r.error,lang));setTick(x=>x+1);})}>{say("Confirm outcome","Confirmer le résultat")}</B>
     :<B icon={CheckCheck} primary onClick={()=>q.drawer.open({title:s(e.exceptionId).slice(0,8).toUpperCase()+" · "+stateLabel(e.kind,lang),body:<ProposeOutcome e={e} done={()=>{q.drawer.close();setTick(x=>x+1);}}/>})}>{say("Propose outcome","Proposer un résultat")}</B>}]}/>
  :tab==="Given today"?<><Lead>{say("Given today. To give a medicine, open it from the queue.","Remis aujourd’hui. Pour remettre un médicament, ouvrez-le depuis la file.")}</Lead>
   <List rows={given} per={10} keyOf={d=>s(d.dispenseId)} label={say("Given today","Remis aujourd’hui")} search={d=>names(d.patientRef)+q.med(d.productCode)} chips={[{key:"Handed over",text:say("Handed over","Remis")},{key:"Reconciled",text:say("Reconciled","Rapproché")}]} chipOf={d=>s(d.status)==="RECONCILED"?"Reconciled":"Handed over"}
    empty={say("Nothing matches.","Rien ne correspond.")} cols={[{head:say("Time","Heure"),cell:d=>time(d.handedOverAt),sort:d=>s(d.handedOverAt)},{head:say("Patient","Patient"),cell:d=>names(d.patientRef),sort:d=>names(d.patientRef)},{head:say("Medicine","Médicament"),cell:d=>`${q.med(d.productCode)} × ${s(d.quantity)}`,sort:d=>q.med(d.productCode)},{head:say("Given to","Remis à"),cell:d=>s(d.recipientRef)||"—"},
     {head:"",cell:d=><B icon={Printer} onClick={()=>q.setLabelFor(s(d.dispenseId))}>{say("Print label","Imprimer l’étiquette")}</B>}]}/></>
  :<QueueList rows={q.rows?sortedWaiting(q.rows.filter(r=>stageOf(r)===tab)):null} q={q} time={time}/>;
 return <>
  <Tabs label={say("Dispensing","Dispensation")} active={tab} onChange={setTab} tabs={DTABS.map(t=>({key:t,text:say(t,DTAB_FR[t]),count:n(t)}))}/>
  {body}
  <Bar><B icon={RefreshCw} onClick={()=>{q.refresh();setTick(x=>x+1);toast(say("Checked now","Contrôlé maintenant"));}}>{say("Check for overdue releases","Contrôler les libérations en retard")}</B><B icon={FileText} off={say(...NOT_YET)}>{say("Daily dispensing report","Rapport journalier de dispensation")}</B></Bar>
  {q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/>
 </>;
}
function ProposeOutcome({e,done}:{e:Row;done:()=>void}){
 const {lang,say}=useSay();const {post,toast,busy}=useIo();const [out,setOut]=useState(""),[ev,setEv]=useState(""),[err,setErr]=useState("");
 return <><p><b>{s(e.evidence)||stateLabel(e.kind,lang)}</b></p>
  <Field label={say("Outcome","Résultat")}><select value={out} onChange={x=>setOut(x.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{[["HANDED_OVER","Handed over","Remis"],["NOT_HANDED_OVER","Not handed over","Non remis"],["NO_STOCK_EFFECT","No effect on stock","Sans effet sur le stock"]].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("Evidence (3 to 1000 letters)","Preuve (3 à 1000 lettres)")}><textarea rows={3} value={ev} onChange={x=>setEv(x.target.value)}/></Field>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!out||ev.trim().length<3||ev.length>1000)return setErr(say("Choose the outcome and write the evidence.","Choisissez le résultat et écrivez la preuve."));
   void post("exceptions/"+s(e.exceptionId).toLowerCase()+"/proposal",{outcome:out,evidence:ev.trim()}).then(r=>{if(r.ok){toast(say("Proposed. A different person confirms","Proposé. Une autre personne confirme"));done();}else setErr(serverMessage(r.error,lang));});}}>{say("Submit","Envoyer")}</Ok></>;
}

// ---------------- Patient Medications ----------------
function PatientsPage(){
 const {say}=useSay();const q=useQueue();
 const people=useMemo(()=>{const m=new Map<string,Row[]>();for(const r of q.rows??[]){const k=s(r.patientRef);m.set(k,[...(m.get(k)??[]),r]);}return q.rows?[...m.values()]:null;},[q.rows]);
 return <List rows={people} per={12} keyOf={g=>s(g[0].patientRef)} label={say("Patient Medications","Médicaments du patient")} search={g=>nameOf(g[0],q.names)+g.map(r=>q.med(r.productCode)).join(" ")}
  chips={[{key:"Has allergy",text:say("Has allergy","A une allergie"),off:say("Allergy counts per patient are not read on this list yet.","Les allergies par patient ne sont pas encore lues sur cette liste.")},{key:"None known",text:say("None known","Aucune connue"),off:say(...NOT_YET)}]} chipOf={()=>[]}
  empty={say("Nothing matches.","Rien ne correspond.")} open={g=>location.assign(prescriptionHref(g[0].orderRef)??"#")}
  cols={[{head:say("Patient","Patient"),cell:g=>nameOf(g[0],q.names),sort:g=>nameOf(g[0],q.names)},{head:say("Current medicines","Médicaments en cours"),cell:g=>say(`${g.length} active`,`${g.length} en cours`),sort:g=>g.length},
   {head:say("Allergy","Allergie"),cell:g=><AllergyCell patient={s(g[0].patientRef)}/>},{head:"",cell:g=><B icon={FolderOpen} href={prescriptionHref(g[0].orderRef)}>{say("Open record","Ouvrir le dossier")}</B>}]}/>;
}
function AllergyCell({patient}:{patient:string}){const {lang,say}=useSay();const a=usePatientAllergyStatus(patient||null,lang);return <>{a.status==="present"?a.summary:a.status==="none"?say("None known","Aucune connue"):"—"}</>;}

// ---------------- Drug Information ----------------
function DrugInfoPage(){
 const {lang,say}=useSay();const med=useMedicineNames(lang);const drawer=useDrawer();const x=useStock();
 const show=(code:string)=>drawer.open({title:med(code),body:<MedicineDetail code={code} stock={x.stock}/>});
 const {medicine}=useFocus();
 useOnce(!!medicine&&med.list.length>0,()=>show(medicine!));
 return <><List rows={med.list.length?med.list:null} per={10} keyOf={m=>m.code} label={say("Drug Information","Informations sur les médicaments")} search={m=>m.name+" "+m.code} empty={say("Nothing matches.","Rien ne correspond.")} open={m=>show(m.code)}
  cols={[{head:say("Medicine","Médicament"),cell:m=><button type="button" className={css.blue} style={{fontWeight:700}} onClick={()=>show(m.code)}>{m.name}</button>,sort:m=>m.name},{head:say("Usual adult dose","Dose adulte habituelle"),cell:()=><span title={say(...NOT_YET)}>—</span>},{head:say("Caution","Précaution"),cell:()=><span title={say(...NOT_YET)}>—</span>}]}/>
  <p className={css.g} style={{marginTop:10}}>{say("Example text. The hospital's approved drug reference must supply it.","Texte d’exemple. La référence des médicaments approuvée par l’hôpital doit le fournir.")}</p>{drawer.node}</>;
}
/** One medicine: its code and the hospital's batches of it, read from the pharmacy service. Dose and caution text come from no service yet. */
function MedicineDetail({code,stock}:{code:string;stock:Row[]|null}){
 const {lang,say}=useSay();const batches=stock?.filter(b=>s(b.productCode)===code)??null;
 return <><Line><span>{say("Code","Code")}</span><b>{code}</b></Line>
  <Line><span>{say("Usual adult dose","Dose adulte habituelle")}</span><span title={say(...NOT_YET)}>—</span></Line>
  <Line><span>{say("Caution","Précaution")}</span><span title={say(...NOT_YET)}>—</span></Line>
  <Card title={say("Batches","Lots")}>{batches===null?<p className={css.g}>{say("Loading…","Chargement…")}</p>:batches.length?<Table2 label={say("Batches","Lots")} head={[say("Batch","Lot"),say("Expiry","Péremption"),say("On hand","En stock"),say("Status","État")]}
   rows={batches.map(b=>[<Link key="b" className={css.blue} href={batchHref(b.batchId)??"#"}>{s(b.batchNo)||"—"}</Link>,s(b.expiryDate)||"—",s(b.onHand)||"0",<Tag key="t" tone={stockState(b)} text={word(lang,stockState(b))}/>])}/>:<p className={css.g}>{say("No batch of this medicine.","Aucun lot de ce médicament.")}</p>}</Card></>;
}
/** One batch from the pharmacy service, with the hold actions the service records (quarantine, recall, release). */
function BatchDetail({id,med,done}:{id:string;med:(c:unknown)=>string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const b=useRead<Row>("batches/"+id);const [why,setWhy]=useState(""),[err,setErr]=useState("");
 if(b===null)return <p className={css.g}>{say("Loading…","Chargement…")}</p>;
 if(b==="failed")return <Note tone="danger" icon={AlertTriangle}>{say("This batch could not be read.","Ce lot n’a pas pu être lu.")}</Note>;
 const held=s(b.status)==="QUARANTINED";
 const act=(path:string,body:Record<string,unknown>,m:string)=>{if(path!=="quarantine-release"&&!why.trim())return setErr(say("Give the reason.","Indiquez le motif."));void post("batches/"+id+"/"+path,body).then(r=>r.ok?done(m):setErr(serverMessage(r.error,lang)));};
 return <><Line><span>{say("Medicine","Médicament")}</span><b>{med(b.productCode)}</b></Line><Line><span>{say("Batch","Lot")}</span><b>{s(b.batchNo)||"—"}</b></Line>
  <Line><span>{say("Expiry","Péremption")}</span><span>{s(b.expiryDate)||"—"}</span></Line><Line><span>{say("On hand","En stock")}</span><span>{s(b.onHand)||"0"} {s(b.unit)}</span></Line>
  <Line><span>{say("Status","État")}</span><Tag tone={stockState(b)} text={word(lang,stockState(b))}/></Line>
  {held?<Ok err={err} icon={Undo2} off={busy&&say("Working…","En cours…")} onClick={()=>act("quarantine-release",{},say("Released from quarantine","Quarantaine levée"))}>{say("Release from quarantine","Lever la quarantaine")}</Ok>
   :<><Field label={say("Reason","Motif")}><input value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
    <Bar><B icon={Lock} off={busy&&say("Working…","En cours…")} onClick={()=>act("quarantine",{reason:why.trim()},say("Batch quarantined","Lot mis en quarantaine"))}>{say("Quarantine","Mettre en quarantaine")}</B>
     <B icon={AlertTriangle} off={busy&&say("Working…","En cours…")} onClick={()=>act("recall",{reason:why.trim()},say("Batch recalled","Lot rappelé"))}>{say("Recall","Rappeler")}</B></Bar>
    {err&&<p className={css.err} role="alert">{err}</p>}</>}</>;
}

// ---------------- Inventory, Stock & Expiry, Returns & Waste: stock and movements ----------------
function useStock(){
 const {lang}=useSay();const [tick,setTick]=useState(0);const stock=rowsOf(useRead<Row[]>("stock",tick));const moves=rowsOf(useRead<Row[]>("movements",tick));const med=useMedicineNames(lang);
 return {stock,moves,med,refresh:()=>setTick(n=>n+1)};
}
const TYPE:Record<string,[string,string]>={RECEIPT:["Receipt","Réception"],RETURN:["Return","Retour"],ADJUST_IN:["Adjustment in","Ajustement positif"],ADJUST_OUT:["Adjustment out","Ajustement négatif"]};
const moveState=(m:Row)=>({PROPOSED:"Proposed",PENDING:"Proposed",APPROVED:"Approved",REJECTED:"Rejected"} as Record<string,string>)[s(m.status)]??s(m.status);
function MoveForm({kind,stock,med,done}:{kind?:string;stock:Row[]|null;med:(c:unknown)=>string;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();
 const [k,setK]=useState(kind??""),[batch,setBatch]=useState(""),[qty,setQty]=useState(""),[src,setSrc]=useState(""),[code,setCode]=useState(""),[err,setErr]=useState("");
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),k||"RECEIPT");
 const b=stock?.find(x=>s(x.batchId).toLowerCase()===batch);
 return <>{kind?<p><b>{say(...TYPE[kind])}</b></p>:<Field label={say("Movement","Mouvement")}><select value={k} onChange={e=>setK(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{["RETURN","ADJUST_IN","ADJUST_OUT"].map(t=><option key={t} value={t}>{say(...TYPE[t])}</option>)}</select></Field>}
  <Field label={say("Batch","Lot")}><select value={batch} onChange={e=>setBatch(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(stock??[]).map(x=><option key={s(x.batchId)} value={s(x.batchId).toLowerCase()}>{s(x.batchNo)} · {med(x.productCode)}</option>)}</select></Field>
  <Field label={say("Quantity","Quantité")}><input type="number" value={qty} onChange={e=>setQty(e.target.value)}/></Field>
  <Field label={say("Source or location","Source ou emplacement")}><input value={src} onChange={e=>setSrc(e.target.value)}/></Field>
  <Field label={say("Reason code","Code motif")}><select value={code} onChange={e=>setCode(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  <Note icon={Info}>{say("Stock changes only after a different person approves.","Le stock ne change qu’après l’approbation d’une autre personne.")}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!k||!b||!/^[0-9]+$/.test(qty)||+qty<=0||!src.trim()||!code)return setErr(say("Fill every field. Quantity is a whole number above 0.","Remplissez chaque champ. La quantité est un nombre entier supérieur à 0."));
   if(k==="ADJUST_OUT"&&+qty>Number(s(b.available)||"0"))return setErr(say(`Only ${s(b.available)} in this batch.`,`Seulement ${s(b.available)} dans ce lot.`));
   void post("movements",{movementType:k,batchId:batch,locationCode:s(b.locationCode),quantity:qty,sourceRef:src.trim(),reasonCode:code}).then(r=>r.ok?done():setErr(serverMessage(r.error,lang)));}}>{say("Propose","Proposer")}</Ok></>;
}
function RegisterForm({med,done}:{med:ReturnType<typeof useMedicineNames>;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [m,setM]=useState(""),[n,setN]=useState(""),[x,setX]=useState(""),[u,setU]=useState(""),[err,setErr]=useState("");
 return <><Field label={say("Medicine","Médicament")}><select value={m} onChange={e=>setM(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{med.list.map(o=><option key={o.code} value={o.code}>{o.name}</option>)}</select></Field>
  <Field label={say("Batch number","Numéro de lot")}><input value={n} onChange={e=>setN(e.target.value)}/></Field><Field label={say("Expiry (MM/YYYY)","Péremption (MM/AAAA)")}><input value={x} onChange={e=>setX(e.target.value)}/></Field>
  <Field label={say("Unit","Unité")}><input value={u} onChange={e=>setU(e.target.value)}/></Field>
  <Ok err={err} icon={Plus} off={busy&&say("Working…","En cours…")} onClick={()=>{const mm=/^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(x);if(!m||!n.trim()||!mm||!u.trim())return setErr(say("Fill every field; expiry as MM/YYYY; the batch number must be new.","Remplissez chaque champ ; péremption au format MM/AAAA ; le numéro de lot doit être nouveau."));
   const last=new Date(Date.UTC(+mm[2],+mm[1],0)).toISOString().slice(0,10);
   void post("batches",{productCode:m,batchNo:n.trim(),expiryDate:last,unit:u.trim()}).then(r=>r.ok?done():setErr(serverMessage(r.error,lang)));}}>{say("Register","Enregistrer")}</Ok></>;
}
function Decide({m,done}:{m:Row;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [dec,setDec]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 return <><Field label={say("Decision","Décision")}><select value={dec} onChange={e=>setDec(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option><option value="1">{say("Approve","Approuver")}</option><option value="0">{say("Reject","Rejeter")}</option></select></Field>
  <Field label={say("Note","Note")}><textarea rows={3} value={note} onChange={e=>setNote(e.target.value)}/></Field>
  <Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!dec)return setErr(say("Choose approve or reject.","Choisissez approuver ou rejeter."));void post("movements/"+s(m.movementId).toLowerCase()+"/decision",{approve:dec==="1",note:note.trim()||null}).then(r=>r.ok?done():setErr(serverMessage(r.error,lang)));}}>{say("Record decision","Enregistrer la décision")}</Ok></>;
}
function moveList(rows:Row[]|null,med:(c:unknown)=>string,say:(en:string,fr:string)=>string,lang:"en"|"fr",open:(m:Row)=>void){
 return <List rows={rows} per={8} keyOf={m=>s(m.movementId)} label={say("Movements","Mouvements")} search={m=>s(m.batchNo)+med(m.productCode)+s(m.movementType)+s(m.sourceRef)} chips={[{key:"Proposed",text:say("Proposed","Proposé")},{key:"Approved",text:say("Approved","Approuvé")},{key:"Rejected",text:say("Rejected","Rejeté")}]} chipOf={moveState}
  empty={say("Nothing matches.","Rien ne correspond.")} open={open} cols={[{head:say("Number","Numéro"),cell:m=>s(m.movementId).slice(0,8).toUpperCase(),sort:m=>s(m.movementId)},{head:say("Type","Type"),cell:m=>say(...(TYPE[s(m.movementType)]??[s(m.movementType),s(m.movementType)])),sort:m=>s(m.movementType)},
   {head:say("Medicine","Médicament"),cell:m=>`${med(m.productCode)} × ${s(m.quantity)} · ${s(m.batchNo)}`},{head:say("By","Par"),cell:m=>s(m.proposedByName)||"—"},{head:say("State","État"),cell:m=><Tag tone={moveState(m)} text={word(lang,moveState(m))}/>,sort:moveState},
   {head:"",cell:m=>moveState(m)!=="Proposed"?"—":<B icon={CheckCheck} primary onClick={()=>open(m)}>{say("Approve or reject","Approuver ou rejeter")}</B>}]}/>;
}
function stockList(rows:Row[]|null,med:(c:unknown)=>string,say:(en:string,fr:string)=>string,lang:"en"|"fr",problem:boolean,act?:(b:Row)=>ReactNode){
 const chips=[["Low","Bas"],["Expiring","Bientôt périmé"],["Expired","Périmé"],["Quarantined","En quarantaine"],["Recalled","Rappelé"]].map(([en,fr])=>({key:en,text:say(en,fr)}));
 return <List rows={rows} per={problem?12:10} keyOf={b=>s(b.batchId)+s(b.locationCode)} label={say("Stock","Stock")} search={b=>med(b.productCode)+s(b.batchNo)+s(b.locationCode)} chips={chips} chipOf={b=>stockState(b)} empty={say("Nothing matches.","Rien ne correspond.")} open={b=>location.assign(batchHref(b.batchId)??"#")}
  cols={problem?[{head:say("Medicine","Médicament"),cell:b=><Link className={css.blue} style={{fontWeight:700}} href={medicineHref(b.productCode)??"#"}>{med(b.productCode)}</Link>,sort:b=>med(b.productCode)},
   {head:say("Problem","Problème"),cell:b=>{const st=stockState(b);return st==="Low"?say(`${s(b.available)} units left`,`${s(b.available)} unités restantes`):st==="Expired"?say("Expired ","Périmé ")+s(b.expiryDate):st==="Expiring"?say("Expires ","Expire ")+s(b.expiryDate):word(lang,st);},sort:b=>stockState(b)},{head:"",cell:b=>act?.(b)}]
  :[{head:say("Medicine","Médicament"),cell:b=><Link className={css.blue} style={{fontWeight:700}} href={medicineHref(b.productCode)??"#"}>{med(b.productCode)}</Link>,sort:b=>med(b.productCode)},{head:say("Batch","Lot"),cell:b=>s(b.batchNo),sort:b=>s(b.batchNo)},{head:say("Expires","Expire"),cell:b=>s(b.expiryDate)||"—",sort:b=>s(b.expiryDate)},
   {head:say("In stock","En stock"),cell:b=>s(b.available),sort:b=>Number(s(b.available)||0)},{head:say("State","État"),cell:b=><Tag tone={stockState(b)} text={word(lang,stockState(b))}/>,sort:b=>stockState(b)},{head:"",cell:b=><B icon={FolderOpen} href={batchHref(b.batchId)}>{say("Open batch","Ouvrir le lot")}</B>}]}/>;
}
function InventoryPage(){
 const {lang,say}=useSay();const {toast}=useIo();const x=useStock();const drawer=useDrawer();const [tab,setTab]=useState<"Stock"|"Movements"|"Out of stock">("Stock");
 const ok=(m:string)=>()=>{drawer.close();toast(m);x.refresh();};
 const {batch}=useFocus();
 useOnce(isId(batch),()=>drawer.open({title:say("Batch","Lot"),body:<BatchDetail id={batch!.toLowerCase()} med={x.med} done={m=>ok(m)()}/>}));
 const out=x.stock?[...new Set(x.stock.map(b=>s(b.productCode)))].filter(p=>x.stock!.filter(b=>s(b.productCode)===p).every(b=>stockState(b)!=="OK"&&stockState(b)!=="Low"&&stockState(b)!=="Expiring")):null;
 return <>
  <Bar><B icon={Truck} primary onClick={()=>drawer.open({title:say("Receive delivery","Recevoir une livraison"),body:<MoveForm kind="RECEIPT" stock={x.stock} med={x.med} done={ok(say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"))}/>})}>{say("Receive delivery","Recevoir une livraison")}</B>
   <B icon={SlidersHorizontal} onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm stock={x.stock} med={x.med} done={ok(say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"))}/>})}>{say("Adjust stock","Ajuster le stock")}</B>
   <B icon={ArrowLeftRight} off={say("The app cannot move stock between stores yet.","L’application ne peut pas encore déplacer le stock entre magasins.")}>{say("Move between stores","Déplacer entre magasins")}</B><Todo/>
   <B icon={Plus} onClick={()=>drawer.open({title:say("Register batch","Enregistrer un lot"),body:<RegisterForm med={x.med} done={ok(say("Batch registered. Receive a delivery to add stock","Lot enregistré. Recevez une livraison pour ajouter du stock"))}/>})}>{say("Register batch","Enregistrer un lot")}</B>
   <B icon={Printer} off={say(...NOT_YET)}>{say("Restock list","Liste de réapprovisionnement")}</B></Bar>
  <Bar><B icon={ClipboardCheck} off={say("Counted quantities cannot be recorded in the app yet.","Les quantités comptées ne peuvent pas encore être enregistrées.")}>{say("Stock count","Inventaire physique")}</B><B icon={CalendarClock} href={stockViewHref("expiry")}>{say("Expiry list","Liste des péremptions")}</B></Bar>
  <Tabs label={say("Inventory","Inventaire")} active={tab} onChange={setTab} tabs={[{key:"Stock",text:say("Stock","Stock"),count:x.stock?.length??"—"},{key:"Movements",text:say("Movements","Mouvements"),count:x.moves?.length??"—"},{key:"Out of stock",text:say("Out of stock","En rupture"),count:out?.length??"—"}]}/>
  {tab==="Stock"?stockList(x.stock,x.med,say,lang,false):tab==="Movements"?moveList(x.moves,x.med,say,lang,m=>moveState(m)==="Proposed"&&drawer.open({title:s(m.movementId).slice(0,8).toUpperCase()+" · "+say(...(TYPE[s(m.movementType)]??["",""])),body:<Decide m={m} done={ok(say("Decision recorded","Décision enregistrée"))}/>}))
   :<Table2 label={say("Out of stock","En rupture")} head={[say("Medicine","Médicament"),say("Why","Pourquoi"),say("Waiting on it","En attente"),""]} rows={(out??[]).map(p=>[<Link key="m" className={css.blue} style={{fontWeight:700}} href={medicineHref(p)??"#"}>{x.med(p)}</Link>,x.stock!.some(b=>s(b.productCode)===p&&stockState(b)==="Recalled")?say("Recalled","Rappelé"):x.stock!.some(b=>s(b.productCode)===p&&stockState(b)==="Expired")?say("Only expired stock","Stock périmé uniquement"):say("Nothing left","Plus rien"),"—",<B key="r" icon={ShoppingCart} off={say(...NOT_YET)}>{say("Request from stores","Demander au magasin")}</B>])}/>}
  {drawer.node}</>;
}
function StockPage(){
 const {lang,say}=useSay();const x=useStock();const {view}=useFocus();const [tab,setTab]=useState<"Needs attention"|"Out of stock">(view==="out"?"Out of stock":"Needs attention");
 const need=x.stock?.filter(b=>stockState(b)!=="OK")??null;const notYet=say(...NOT_YET);
 return <>
  <Bar><B icon={CalendarClock} onClick={()=>setTab("Needs attention")}>{say("Expiry list","Liste des péremptions")}</B><B icon={ClipboardCheck} off={say("Counted quantities cannot be recorded in the app yet.","Les quantités comptées ne peuvent pas encore être enregistrées.")}>{say("Stock count","Inventaire physique")}</B></Bar>
  <Tabs label={say("Stock & Expiry","Stock et péremption")} active={tab} onChange={setTab} tabs={[{key:"Needs attention",text:say("Needs attention","À traiter"),count:need?.length??"—"},{key:"Out of stock",text:say("Out of stock","En rupture"),count:need?.filter(b=>stockState(b)==="Out of stock").length??"—"}]}/>
  {stockList(tab==="Out of stock"?need?.filter(b=>stockState(b)==="Out of stock")??null:need,x.med,say,lang,true,b=>{const st=stockState(b);return st==="Low"?<B icon={ShoppingCart} off={notYet}>{say("Request from stores","Demander au magasin")}</B>:st==="Expired"?<><B icon={Trash2} href={batchHref(b.batchId)}>{say("Write off","Sortir du stock")}</B> <Todo/></>:<B icon={Lock} href={batchHref(b.batchId)}>{st==="Expiring"?say("Open batch","Ouvrir le lot"):say("Quarantine","Mettre en quarantaine")}</B>;})}
  <Card title={say("Controlled register","Registre des stupéfiants")}><Line><span>{say("Controlled medicines and their balance are not listed by the service yet.","Les médicaments contrôlés et leur solde ne sont pas encore listés par le service.")}</span><Todo/></Line></Card>
  <Bar><B icon={Printer} href={stockViewHref("expiry")}>{say("Expiry and recall list","Péremptions et rappels")}</B><B icon={BookOpen} off={notYet}>{say("Controlled register","Registre des stupéfiants")}</B><B icon={Printer} off={notYet}>{say("Restock list","Liste de réapprovisionnement")}</B></Bar>
 </>;
}
function ReturnsPage(){
 const {lang,say}=useSay();const {toast}=useIo();const x=useStock();const drawer=useDrawer();const {date}=useClock();
 const ok=(m:string)=>()=>{drawer.close();toast(m);x.refresh();};
 const waste=x.moves?.filter(m=>["RETURN","ADJUST_OUT"].includes(s(m.movementType)))??null;
 return <>
  <Bar><B icon={Undo2} primary onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm kind="RETURN" stock={x.stock} med={x.med} done={ok(say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"))}/>})}>{say("Record a return","Enregistrer un retour")}</B>
   <B icon={Trash2} onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm kind="ADJUST_OUT" stock={x.stock} med={x.med} done={ok(say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"))}/>})}>{say("Record waste","Enregistrer une perte")}</B>
   <B icon={FileText} off={say(...NOT_YET)}>{say("Stock movement report","Rapport des mouvements de stock")}</B></Bar>
  <List rows={waste} keyOf={m=>s(m.movementId)} label={say("Returns & Waste","Retours et déchets")} search={m=>x.med(m.productCode)+s(m.movementType)} empty={say("Nothing matches.","Rien ne correspond.")}
   cols={[{head:say("Date","Date"),cell:m=>date(m.createdAt)},{head:say("Medicine","Médicament"),cell:m=>x.med(m.productCode),sort:m=>x.med(m.productCode)},{head:say("Type","Type"),cell:m=>say(...(TYPE[s(m.movementType)]??["—","—"])),sort:m=>s(m.movementType)},{head:say("Quantity","Quantité"),cell:m=>s(m.quantity),sort:m=>Number(s(m.quantity)||0)}]}/>
  <Card title={say("Returns and write-offs waiting","Retours et sorties en attente")}>{(waste??[]).filter(m=>moveState(m)==="Proposed").map(m=><Line key={s(m.movementId)}><span>{s(m.movementId).slice(0,8).toUpperCase()} · {x.med(m.productCode)} × {s(m.quantity)} · {say(...(TYPE[s(m.movementType)]??["",""]))}</span><span><Tag tone="Proposed" text={word(lang,"Proposed")}/> <B icon={CheckCheck} onClick={()=>drawer.open({title:s(m.movementId).slice(0,8).toUpperCase(),body:<Decide m={m} done={ok(say("Decision recorded","Décision enregistrée"))}/>})}>{say("Approve or reject","Approuver ou rejeter")}</B></span></Line>)}</Card>
  {drawer.node}</>;
}

// ---------------- Procurement, Counselling, Medication Review, Drug Interactions ----------------
function ProcurementPage(){
 const {say}=useSay();
 return <><Bar><B icon={ShoppingCart} primary off={say("Requests to the stores are not connected to the pharmacy yet.","Les demandes au magasin ne sont pas encore reliées à la pharmacie.")}>{say("Request from stores","Demander au magasin")}</B><Todo/></Bar>
  <List rows={[] as Row[]} keyOf={p=>s(p.no)} label={say("Procurement","Achats")} search={p=>s(p.no)} chips={[{key:"Waiting for stores",text:say("Waiting for stores","En attente du magasin")},{key:"Approved",text:say("Approved","Approuvé")},{key:"Received",text:say("Received","Reçu")}]} chipOf={p=>s(p.st)}
   empty={say("Nothing matches. Requests to the stores are not available yet.","Rien ne correspond. Les demandes au magasin ne sont pas encore disponibles.")} cols={[{head:say("Request","Demande"),cell:p=>s(p.no)},{head:say("Items","Articles"),cell:p=>s(p.items)},{head:say("State","État"),cell:p=>s(p.st)}]}/></>;
}
function CounsellingPage(){
 const {say}=useSay();
 return <List rows={[] as Row[]} keyOf={c=>s(c.p)} label={say("Counselling","Conseil au patient")} search={c=>s(c.p)} chips={[{key:"Waiting",text:say("Waiting","En attente")},{key:"Done",text:say("Done","Fait")}]} chipOf={c=>s(c.st)}
  empty={say("Nothing matches. Counselling is not recorded by the service yet.","Rien ne correspond. Le conseil n’est pas encore enregistré par le service.")} cols={[{head:say("Patient","Patient"),cell:c=>s(c.p)},{head:say("Topic","Sujet"),cell:c=>s(c.topic)},{head:say("State","État"),cell:c=>s(c.st)},{head:"",cell:()=><><B icon={Check} off={say(...NOT_YET)}>{say("Mark done","Marquer fait")}</B> <Todo/></>}]}/>;
}
function ReviewPage(){
 const {lang,say}=useSay();const q=useQueue();
 const rows=q.rows?.filter(r=>stageOf(r)==="Awaiting second check"||Boolean(r.stopRequested))??null;
 return <>
  <List rows={rows} keyOf={r=>s(r.orderRef)+s(r.productCode)} label={say("Medication Review","Revue des traitements")} search={r=>nameOf(r,q.names)+q.med(r.productCode)} chips={[{key:"Waiting",text:say("Waiting","En attente")},{key:"Done",text:say("Done","Fait")}]} chipOf={()=>"Waiting"}
   empty={say("Nothing matches.","Rien ne correspond.")} open={q.disp}
   cols={[{head:say("Patient","Patient"),cell:r=>nameOf(r,q.names),sort:r=>nameOf(r,q.names)},{head:say("Why it needs review","Pourquoi le revoir"),cell:r=>(r.stopRequested?say("Doctor asked to stop","Le médecin a demandé l’arrêt"):say("Independent check before hand over","Contrôle indépendant avant la remise"))+" · "+q.med(r.productCode)},
    {head:say("State","État"),cell:()=><Tag tone="Waiting" text={word(lang,"Waiting")}/>},{head:"",cell:r=><B icon={Check} onClick={()=>q.disp(r)}>{say("Approve","Approuver")}</B>}]}/>
  <Card title={say("Substitutions waiting for approval","Substitutions en attente d’approbation")}><Line><span className={css.g}>{say("Open the prescription to approve or reject a substitution.","Ouvrez l’ordonnance pour approuver ou rejeter une substitution.")}</span></Line></Card>
  {q.drawer.node}</>;
}
function InteractionsPage(){
 const {say}=useSay();
 return <><Note icon={Info}>{say("The interaction list of the waiting prescriptions is checked on each prescription when it is dispensed.","Les interactions des ordonnances en attente sont contrôlées sur chaque ordonnance lors de la dispensation.")} <Link className={css.b} href={screenPath("M13-S01")}>{say("Review prescription","Revoir l’ordonnance")}</Link></Note>
  <p className={css.g}>{say("Example text. The approved reference supplies the interaction list.","Texte d’exemple. La référence approuvée fournit la liste des interactions.")}</p></>;
}

// ---------------- Reports ----------------
function ReportsPage(){
 const {say}=useSay();const [per,setPer]=useState<"Today"|"Week"|"Month">("Today");const {isToday}=useClock();
 const dispenses=rowsOf(useRead<Row[]>("dispenses"));const notYet=say(...NOT_YET);
 const today=dispenses?.filter(d=>["HANDED_OVER","RECONCILED"].includes(s(d.status))&&isToday(d.handedOverAt))??null;
 const docs:[string,string,string,string][]=[["label","Dispensing label","Étiquette de dispensation","100×75 mm"],["restock","Restock list","Liste de réapprovisionnement","A4"],["daily","Daily dispensing report","Rapport journalier de dispensation","A4"],["partial","Not fully given","Délivrances partielles","A5"],["slip","Patient instructions","Conseils de prise","80mm"],["controlled","Controlled drugs register","Registre des stupéfiants","A4"],["moves","Stock movement report","Mouvements de stock","A4"],["expiry","Expiry and recall list","Péremptions et rappels","A4"],["problems","Dispensing problems","Incidents de dispensation","A5"]];
 return <>
  <Bar>{(["Today","Week","Month"] as const).map(t=><button key={t} type="button" className={`${css.b} ${per===t?css.p:""}`} aria-pressed={per===t} onClick={()=>setPer(t)}>{say(t,{Today:"Aujourd’hui",Week:"Semaine",Month:"Mois"}[t])}</button>)}
   <B icon={Printer} onClick={()=>window.print()}>{say("Print","Imprimer")}</B><B icon={Download} off={notYet}>{say("Download","Télécharger")}</B></Bar>
  <p className={css.g}>{say("Week and month are not available yet. The pharmacist has no statistics permission today.","La semaine et le mois ne sont pas encore disponibles. Le pharmacien n’a pas de droit de statistiques aujourd’hui.")} <Todo/></p>
  <Card title={say("Documents","Documents")}><Table2 head={[say("Document","Document"),say("French title","Titre français"),say("Paper","Papier"),""]} rows={docs.map(([id,en,fr,paper])=>[<span key="d">{en} {id!=="label"&&id!=="restock"&&<Todo/>}</span>,fr,paper,<B key="p" icon={Eye} off={id==="label"?say("Open a handed-over dispense to preview its label.","Ouvrez une dispensation remise pour voir son étiquette."):notYet}>{say("Preview","Aperçu")}</B>])}/></Card>
  <Card title={say("Given by medicine group","Remis par groupe de médicaments")}><Table2 head={[say("Group","Groupe"),say("Prescriptions","Ordonnances"),say("Units","Unités")]} rows={[]}/></Card>
  <Card title={say("Not fully given","Délivrances partielles")}><Table2 head={[say("Patient","Patient"),say("Medicine","Médicament"),say("Given","Remis"),say("Why","Pourquoi")]} rows={[]}/></Card>
  <Card title={say("Stock movement and controlled drugs","Mouvements de stock et stupéfiants")}><Table2 head={[say("Item","Élément"),say("Quantity","Quantité")]} rows={[[say("Given","Remis"),per==="Today"&&today?String(today.reduce((n,d)=>n+Number(s(d.quantity)||0),0)):"—"]]}/></Card>
  <Card title={say("Units given, by medicine group","Unités remises, par groupe")}><small>{say("Nothing to show.","Rien à afficher.")}</small></Card>
  <Card title={say("Handed over, last 7 days","Remis, 7 derniers jours")}><small>{say("Nothing to show.","Rien à afficher.")}</small></Card>
  <Card title={say("How medicines were filled","Comment les médicaments ont été servis")}><small>{say("Nothing to show.","Rien à afficher.")}</small></Card>
 </>;
}

// ---------------- Users & Roles, Settings ----------------
function UsersPage(){const {say}=useSay();return <p>{say("Staff accounts are managed by the hospital administrator, not at the pharmacy.","Les comptes du personnel sont gérés par l’administrateur de l’hôpital, pas à la pharmacie.")}</p>;}
const RULE_KINDS:[string,string,string][]=[["CONTROLLED_PRODUCTS","Controlled medicines and limits","Médicaments contrôlés et limites"],["MOVEMENT_REASONS","Stock movement reasons","Motifs de mouvement de stock"],["RECIPIENT_CHECKS","Recipient checks","Contrôles du destinataire"],["PREPARATION_CHECKS","Preparation checks","Contrôles de préparation"],["RELEASE_TIMING","Release timing","Délai de libération"],["STATISTICS","Statistics","Statistiques"]];
function SettingsPage(){
 const {lang,say}=useSay();
 const reads=RULE_KINDS.map(([k])=>useRead<Row[]>("config/"+k)); // fixed list: same hooks every render
 const rows=reads.every(r=>r!==null)?RULE_KINDS.flatMap(([k,en,fr],i)=>(rowsOf(reads[i])??[]).map(r=>({k,group:say(en,fr),rule:(()=>{try{const b=typeof r.body==="string"?JSON.parse(r.body):r.body;return Array.isArray(b?.codes)?b.codes.map((c:unknown)=>stateLabel(String(c),lang)).join(", "):s(r.configKey);}catch{return s(r.configKey);}})(),st:s(r.status)==="ACTIVE"?"In use":"Waiting for review",id:s(r.configId)||k+s(r.configKey)+s(r.version)}))):null;
 return <><p style={{marginBottom:14}}>{say("Pharmacy rules (second check, witness, reasons) are set by the hospital administrator.","Les règles de la pharmacie (second contrôle, témoin, motifs) sont définies par l’administrateur de l’hôpital.")}</p>
  <List rows={rows} per={10} keyOf={r=>r.id} label={say("Settings","Paramètres")} search={r=>r.group+" "+r.rule} chips={[{key:"In use",text:say("In use","En vigueur")},{key:"Waiting for review",text:say("Waiting for review","En attente de revue")}]} chipOf={r=>r.st} empty={say("Nothing matches.","Rien ne correspond.")}
   cols={[{head:say("Group","Groupe"),cell:r=>r.group,sort:r=>r.group},{head:say("Rule","Règle"),cell:r=>r.rule},{head:say("State","État"),cell:r=><Tag tone={r.st} text={word(lang,r.st)}/>,sort:r=>r.st}]}/></>;
}

// ---------------- Stock requests (the drawing's DEPTSTOCK page) ----------------
const DS_STATUS:[string,string][]=[["All","Tous"],["Draft","Brouillon"],["Submitted","Envoyée"],["Approved","Approuvée"],["Picking","En préparation"],["Issued","Délivrée"],["Part issued","Délivrée en partie"],["Received","Reçue"],["Rejected","Rejetée"],["Cancelled","Annulée"]];
/** Department stock requests to the stock office. The stock office's request records are not in the app yet, so the list is empty and
 * New request is disabled with its reason; nothing is kept in the browser. */
export function PharmacyStockRequests(){
 const [lang]=useShellLanguage();const say=(en:string,fr:string)=>lang==="fr"?fr:en;const [tab,setTab]=useState("All");
 return <div className={css.ds} lang={lang} data-pharmacy-page="stockreq"><div className={css.dsPage}>
  <div className={css.dsHead}><div><h1>{say("Stock requests","Demandes de stock")}</h1><p>{say("Pharmacy · requests sent to the stock office","Pharmacie · demandes envoyées au magasin")}</p></div>
   <div className={css.dsActions}><button type="button" className={`${css.dsB} ${css.p}`} disabled aria-describedby="ds-new-why"><Plus className={css.dsI} aria-hidden="true"/>{say("New request","Nouvelle demande")}</button><span id="ds-new-why" className={css.srOnly}>{say("The stock office's request records are not available yet.","Les demandes du magasin ne sont pas encore disponibles.")}</span></div></div>
  <div className={css.dsTabs} role="group" aria-label={say("Status","État")}>{DS_STATUS.map(([en,fr])=><button key={en} type="button" className={`${css.dsTab} ${tab===en?css.on:""}`} aria-pressed={tab===en} onClick={()=>setTab(en)}>{say(en,fr)} <b>0</b></button>)}</div>
  <input className={`${css.dsIn} ${css.dsSearch}`} placeholder={say("Search number, item or reason","Rechercher un numéro, un article ou un motif")} aria-label={say("Search requests","Rechercher des demandes")}/>
  <div className={`${css.dsCard} ${css.dsEmpty}`} role="status">{say("No stock requests yet. Use New request to ask the stock office for items.","Aucune demande de stock. Utilisez Nouvelle demande pour demander des articles au magasin.")}</div>
 </div></div>;
}
