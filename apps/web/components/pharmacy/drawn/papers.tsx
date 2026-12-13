"use client";
/**
 * The drawn pharmacy papers and dialogs that had no screen yet (5-pharmacy.html, preview(), docBody(), ACT.transfer, PG["Stock count"]):
 * - DocPreview: the print preview drawer ("Daily dispensing report" PH-R1, "Restock list" PH-RST, "Controlled drugs register" PH-R3) with the
 *   letterhead, the paper's French and English title, its number line, its tables and the signature lines, then Print.
 * - MoveBetweenStores: the drawn "Move between stores" dialog (the drawing's own warning note).
 * - StockCountPage: the drawn "Stock count" page (Back, Start a count, the blind-count line, the count list) and its "Start a stock count" form.
 * Rows come only from what the page has read. A paper whose rows are not read says it is not connected; nothing is invented. A final save
 * says nothing was saved.
 */
import {useState,type ReactNode} from "react";
import {ArrowLeft,ClipboardCheck,ClipboardPlus,Printer,TriangleAlert} from "lucide-react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {B,Bar,Field,List,NOT_SAVED,Note,Todo,css,useSay} from "./kit";

export type PaperId="daily"|"restock"|"controlled";
const PAPERS:Record<PaperId,{code:string;fr:string;en:string;size:"A4";built:boolean}>={
 daily:{code:"PH-R1",fr:"Rapport journalier de dispensation",en:"Daily dispensing report",size:"A4",built:false},
 restock:{code:"PH-RST",fr:"Liste de réapprovisionnement",en:"Restock list",size:"A4",built:true},
 controlled:{code:"PH-R3",fr:"Registre des stupéfiants",en:"Controlled drugs register",size:"A4",built:false},
};
const NOT_READ="Pas encore relié · Not connected yet";

function Paper({head,rows}:{head:string[];rows:string[][]|null}){
 return <table className={css.tbl}><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>
  {rows===null?<tr><td colSpan={head.length}>{NOT_READ}</td></tr>:rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>):<tr><td colSpan={head.length}>Néant · None</td></tr>}
 </tbody></table>;
}

/** The drawn print preview. `rows` are the paper's lines from a read, or null when that read is not connected yet. */
export function DocPreview({id,rows,onClose}:{id:PaperId;rows:string[][]|null;onClose:()=>void}){
 const {say}=useSay();const profile=useFacilityProfile();const p=PAPERS[id];
 const name=profile.values.hospitalName??"";const city=profile.values.city??"";
 const today=new Date().toISOString().slice(0,10);
 let body:ReactNode;
 if(id==="daily")body=<><p>Médicaments remis · Medicines handed over: <b>{rows?rows.length:"—"}</b></p>
  <Paper head={["Groupe · Group","Unités · Units"]} rows={null}/><Paper head={["Heure","Patient","Médicament","Qté","Par · By"]} rows={rows}/></>;
 else if(id==="restock")body=<Paper head={["Produit","Lot","Lieu","Dispo.","Réservé","Exp.","Seuil","État"]} rows={rows}/>;
 else body=<><Paper head={["Médicament","Lot","Patient","Sortie · Out","Par","Témoin · Witness"]} rows={rows}/><Paper head={["Médicament","Solde actuel · Balance now"]} rows={null}/></>;
 return <div role="dialog" aria-modal="true" aria-label={say(p.en,p.fr)} className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={`${css.box} ${css.wide}`}><button type="button" className={css.b} style={{float:"right"}} onClick={onClose}>{say("Close","Fermer")}</button><h2>{say(p.en,p.fr)}</h2>
   {!p.built&&<Note tone="warn" icon={TriangleAlert}>{say("The app cannot produce this paper yet.","L’application ne peut pas encore produire ce document.")} <Todo/></Note>}
   <div className={css.preview}><div className={`${css.paper} ${css[p.size]}`}>
    <div className={css.lh}><div className={css.seal} aria-hidden="true">{name?name.split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase():""}</div>
     <div><b>{[name,city].filter(Boolean).join(" · ").toUpperCase()}</b><br/>République du Cameroun · Pharmacie</div></div>
    <p><b>{p.fr.toUpperCase()}</b><br/>{p.en}</p>
    <p>N° {p.code}-{today.replaceAll("-","")} · {today}</p>
    {body}
    <div className={css.sign}><span>Pharmacien · Pharmacist</span><span>Visa · Checked by</span></div>
   </div></div>
   <button type="button" className={`${css.b} ${css.p}`} style={{width:"100%",justifyContent:"center",marginTop:10}} onClick={()=>window.print()}><Printer aria-hidden="true"/><span>{say("Print","Imprimer")}</span></button>
  </div></div>;
}

/** "Move between stores", as drawn: the dialog holds the drawing's warning that the app cannot move stock between stores yet. */
export function MoveBetweenStores({onClose}:{onClose:()=>void}){
 const {say}=useSay();
 return <div role="dialog" aria-modal="true" aria-label={say("Move between stores","Déplacer entre magasins")} className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={css.box}><button type="button" className={css.b} style={{float:"right"}} onClick={onClose}>{say("Close","Fermer")}</button><h2>{say("Move between stores","Déplacer entre magasins")}</h2>
   <Note tone="warn" icon={TriangleAlert}>{say("The app cannot move stock between stores yet.","L’application ne peut pas encore déplacer le stock entre magasins.")} <Todo/></Note>
  </div></div>;
}

type Count={no:string;scope:string;at:string;by:string;lines:number;st:string};
/** The drawn "Stock count" page. Counts are not recorded by the service yet: the list says so; Start count says nothing was saved. */
export function StockCountPage({scopes,onBack}:{scopes:string[];onBack:()=>void}){
 const {say}=useSay();const [open,setOpen]=useState(false),[scope,setScope]=useState(""),[err,setErr]=useState(""),[said,setSaid]=useState(false);
 const states=[["Counting","Comptage"],["Needs reasons","Motifs à donner"],["Waiting approval","En attente d’approbation"],["Approved","Approuvé"],["Rejected","Rejeté"]] as const;
 return <>
  <Bar><B icon={ArrowLeft} onClick={onBack}>{say("Back to Stock & Expiry","Retour à Stock et péremption")}</B><B icon={ClipboardPlus} primary onClick={()=>{setOpen(true);setSaid(false);setErr("");}}>{say("Start a count","Commencer un inventaire")}</B><Todo/></Bar>
  <p className={css.g} style={{marginBottom:10}}>{say("Counting is blind: the expected quantity is hidden until the count is submitted. The app counts stores items only, not pharmacy medicines.","Le comptage est à l’aveugle : la quantité attendue reste cachée jusqu’à l’envoi du comptage. L’application compte seulement les articles du magasin, pas les médicaments de la pharmacie.")}</p>
  <List<Count> rows={[]} keyOf={x=>x.no} label={say("Stock counts","Inventaires")} search={x=>x.no+x.scope+x.by}
   chips={states.map(([en,fr])=>({key:en,text:say(en,fr)}))} chipOf={x=>x.st}
   empty={say("Stock counts are not connected to the hospital system yet.","Les inventaires ne sont pas encore reliés au système de l’hôpital.")}
   cols={[{head:say("Count","Inventaire"),cell:x=>x.no},{head:say("Scope","Périmètre"),cell:x=>x.scope},{head:say("Started","Commencé"),cell:x=>x.at},{head:say("Counted by","Compté par"),cell:x=>x.by},{head:say("Batches","Lots"),cell:x=>String(x.lines)},{head:say("Differences","Écarts"),cell:()=>"—"},{head:say("State","État"),cell:x=>x.st}]}/>
  {open&&<div role="dialog" aria-modal="true" aria-label={say("Start a stock count","Commencer un inventaire")} className={css.veil} onClick={e=>{if(e.target===e.currentTarget)setOpen(false);}}>
   <div className={css.box}><button type="button" className={css.b} style={{float:"right"}} onClick={()=>setOpen(false)}>{say("Close","Fermer")}</button><h2>{say("Start a stock count","Commencer un inventaire")}</h2>
    <Field label={say("What to count","Quoi compter")}><select value={scope} onChange={e=>{setScope(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>
     <option value="all">{say("All medicines","Tous les médicaments")}</option>{scopes.map(x=><option key={x} value={x}>{x}</option>)}</select></Field>
    <div className={css.err} role="alert">{err}</div>
    <button type="button" className={`${css.b} ${css.p}`} style={{width:"100%",justifyContent:"center",marginTop:10}} onClick={()=>{if(!scope){setSaid(false);return setErr(say("Choose what to count.","Choisissez quoi compter."));}setSaid(true);}}>
     <ClipboardCheck aria-hidden="true"/><span>{say("Start count","Commencer le comptage")}</span></button>
    <p role="status" className={css.notSaved}>{said?say(...NOT_SAVED):""}</p>
   </div></div>}
 </>;
}

/** One open paper at a time on a page: `node` goes in the page, `open` shows it. */
export function usePaper(){
 const [p,setP]=useState<{id:PaperId;rows:string[][]|null}|null>(null);
 return {node:p?<DocPreview id={p.id} rows={p.rows} onClose={()=>setP(null)}/>:null,open:(id:PaperId,rows:string[][]|null=null)=>setP({id,rows})};
}
