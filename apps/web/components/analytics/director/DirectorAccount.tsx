/**
 * One page of the director's workspace (drawing 12). Director's account: money between the director and the hospital, entry by entry.
 * An entry is confirmed or refused by a second person; it is never edited.
 */
import {ArrowLeft,ArrowRight,Check,Clock,Eye,Pencil,Plus,Printer,X} from "lucide-react";
import {Btn,Card,Chips,Crumb,DocTable,Empty,Head,Kv,ListTools,NcTable,NotConnected,Pill,Row,Table,Timeline} from "../../dashboards/dw/dw";
import {showTime} from "../../../lib/facility-profile";
import {Busy} from "../../statistics/ui";
import dirCss from "./director.module.css";
import {PAGE,type DRow,dmy,AttachmentsCard,noteParts,nOf} from "./shared";
import type {Director} from "./context";

export function accountPage(w:Director){
 const {tr,role,entry,entryRead,entriesTotal,statement,acSkip,setAcSkip,more,periodItem,periodBar,
  entries,sv,chip,key,confirmEntry,refuseEntry,state,inCurrency,kindOf,amt,L,go,form_,doc,personName,tick,setChip,listBar,exportList}=w;
 const accountWhy=tr("The director’s own account could not be read.","Le compte propre du directeur n’a pas pu être lu.");
 const acAll=Array.isArray(entries)?entries:[];
 const acRows=sv("ac",acAll.filter(x=>chip==="wait"?x.state==="WAITING":true),x=>String(x.note??""));
 const note=noteParts(entry?.note),mayRecord=role!=="deputy";
 /** The entry that corrected the open one: named by the service, or found in the list an older service sent. */
 const newer=entry?.replacedByEntryId??acAll.find(n=>n.correctsEntryId===entry?.entryId)?.entryId;
 /** Nobody is said to have confirmed what the hospital does not ask a second person to confirm. */
 const alone=(x:DRow)=>x.secondPersonRequired===false&&x.state==="CONFIRMED";
 /** One line per currency: who owes whom. Above zero the director owes the hospital. */
 const balance=(n:number)=>n===0?tr("Nothing is owed","Rien n’est dû")
  :n>0?tr("The director owes the hospital","Le directeur doit à l’hôpital"):tr("The hospital owes the director","L’hôpital doit au directeur");
 const read=statement&&typeof statement==="object"?statement:null;
 const statementDoc=()=>read&&doc(tr("Statement of the director’s account","Relevé du compte du directeur")+" · "+dmy(read.from)+" – "+dmy(read.to),<>
  <DocTable head={[tr("Item","Élément"),...read.currencies.map(c=>String(c.currency))]}
   rows={([["openingMinor",tr("Opening balance","Solde d’ouverture")],["advanceMinor",kindOf("ADVANCE")],["repaymentMinor",kindOf("REPAYMENT")],["expenseMinor",kindOf("EXPENSE")],
    ["reimbursementMinor",kindOf("REIMBURSEMENT")],["closingMinor",tr("Closing balance","Solde de clôture")]] as const)
    .map(([f,label])=>[label,...read.currencies.map(c=>amt(c[f],c.currency))])}/>
  {read.currencies.map(c=><p key={String(c.currency)} className="note">{balance(nOf(c.closingMinor))+tr(": "," : ")+amt(Math.abs(nOf(c.closingMinor)),c.currency)}</p>)}
  <DocTable head={[tr("Date","Date"),tr("Kind","Type"),tr("Purpose and proof","Objet et justificatif"),tr("Amount","Montant")]}
   rows={(read.entries??[]).map(x=>[dmy(x.entryOn),kindOf(x.kind),String(x.note??""),amt(x.amountMinor,x.currency)])}/>
  {read.complete===false&&<p className="note">{tr("The first 500 lines are printed; the totals hold all of them.","Les 500 premières lignes sont imprimées ; les totaux les comptent toutes.")}</p>}
 </>);
 const entryWord=(x:DRow)=>x.state==="REFUSED"?tr("Refused","Refusée")
  :x.replaced===true?tr("Corrected","Corrigée"):x.state==="WAITING"?tr("Waiting for a second person","En attente d’une seconde personne")
  :alone(x)?tr("No second person was required","Aucune seconde personne requise"):tr("Confirmed","Confirmée");
 const entryState=(x:DRow)=><Pill tone={x.state==="REFUSED"?"urg":x.replaced===true?"off":x.state==="WAITING"?"warn":"ok"}
  icon={x.state==="WAITING"?Clock:x.state==="REFUSED"?X:Check}>
  {entryWord(x)}</Pill>;
 /** On the line itself, and never for an entry one recorded oneself: the service refuses it as well. */
 const confirmBtn=(x:DRow)=>{
  if(x.state!=="WAITING"||x.replaced===true)return null;
  const why=state.staffId&&String(x.recordedBy)===state.staffId?tr("A second, different person confirms.","Une seconde personne, différente, confirme."):undefined;
  return <><Btn icon={Check} label={tr("Confirm","Confirmer")} onClick={()=>confirmEntry(x)} why={why}/>
   <Btn icon={X} label={tr("Refuse","Refuser")} onClick={()=>refuseEntry(x)} why={why}/></>;
 };
 const acCols=[tr("Date","Date"),tr("Kind","Type"),inCurrency(tr("Amount ({currency})","Montant ({currency})")),tr("State","État"),""];
 const acPlain=acRows.map(x=>[dmy(x.entryOn),kindOf(x.kind)+(x.note?" · "+String(x.note):""),amt(x.amountMinor,x.currency),entryWord(x)]);
 const noteRows:[string,string][]=[[tr("Purpose","Objet"),note.purpose],...(note.proof?[[tr("Proof","Justificatif"),note.proof] as [string,string]]:[]),
  ...(note.why?[[tr("Reason for the correction","Motif de la correction"),note.why] as [string,string]]:[])];
 const acName=entry?kindOf(entry.kind)+" · "+dmy(entry.entryOn):tr("Entry","Écriture");
 return key?<>
  <Crumb items={[{label:PAGE.account[L],go:()=>go("account")}]} current={acName}/>
  <Head icon={PAGE.account.icon} title={acName} sub={note.purpose}>{entry&&confirmBtn(entry)}
   {mayRecord&&<Btn icon={Pencil} label={tr("Correct details","Corriger")} disabled={!entry||entry.replaced===true||entry.state==="REFUSED"} onClick={form_("correct")}/>}
   {newer!=null&&<Btn icon={ArrowRight} label={tr("Open the correction","Ouvrir la correction")} onClick={()=>go("account",String(newer))}/>}
   {entry?.correctsEntryId!=null&&<Btn icon={ArrowLeft} label={tr("Open the entry it replaces","Ouvrir l’écriture remplacée")}
    onClick={()=>go("account",String(entry.correctsEntryId))}/>}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!entry}
    onClick={()=>entry
     &&doc(PAGE.account[L],
      <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
       rows={[[tr("Date","Date"),dmy(entry.entryOn)],[tr("Kind","Type"),kindOf(entry.kind)],[tr("Amount","Montant"),amt(entry.amountMinor,entry.currency)],
        ...noteRows,[tr("Recorded by","Saisie par"),personName(entry.recordedBy)],[tr("State","État"),entryWord(entry)]]}/>)}/></Head>
  <Card title={tr("Details","Détails")} id="ac-d">
   {entryRead===null&&!entry?<Busy/>
    :entry
    ?<Kv rows={[[tr("Date","Date"),dmy(entry.entryOn)],[tr("Kind","Type"),kindOf(entry.kind)],
     [tr("Amount","Montant"),<span key="a" className="tnum">{amt(entry.amountMinor,entry.currency)}</span>],...noteRows,
     [tr("State","État"),entryState(entry)],...(entry.state==="REFUSED"?[[tr("Reason","Motif"),String(entry.refusalReason??"")] as [string,string]]:[])]}/>
    :Array.isArray(entries)?<Empty>{tr("This entry could not be found.","Cette écriture est introuvable.")}</Empty>:<NotConnected title={tr("Not read","Non lu")} why={accountWhy}/>}
  </Card>
  <Card title={tr("History (added to, never edited)","Historique (ajouts seulement)")} id="ac-h">
   <Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")}
    items={entry
     ?[{key:"r",what:tr("Recorded","Saisie"),meta:personName(entry.recordedBy)+" · "+showTime(String(entry.recordedAt??""))},
      ...(entry.confirmedAt?[{key:"c",what:tr("Confirmed","Confirmée"),meta:personName(entry.confirmedBy)+" · "+showTime(String(entry.confirmedAt))}]:[]),
      ...(entry.refusedAt
       ?[{key:"x",what:tr("Refused","Refusée"),meta:personName(entry.refusedBy)+" · "+showTime(String(entry.refusedAt))+" · "+String(entry.refusalReason??"")}]:[]),
      ...acAll.filter(n=>n.correctsEntryId===entry.entryId).map(n=>({key:String(n.entryId),what:tr("Corrected","Corrigée"),
       meta:personName(n.recordedBy)+" · "+showTime(String(n.recordedAt??""))}))]
     :[]}/>
  </Card>
  <AttachmentsCard reg="director-account" refId={key} tick={tick} lang={L==="fr"?"fr":"en"} personName={personName}
   onAttach={entry&&mayRecord?form_("attach"):undefined}/></>
  :<>
   <Head icon={PAGE.account.icon} title={PAGE.account[L]}
    sub={tr("Money advanced to or by the director, with proof. Added to, never edited.","Avances et apports, avec justificatifs. Ajouts seulement.")}>
    {mayRecord&&<Btn primary icon={Plus} label={tr("Record an entry","Saisir une écriture")} onClick={form_("entry")}/>}
    <Btn icon={Printer} label={tr("Print the statement","Imprimer le relevé")} disabled={!read} onClick={statementDoc}/>
    {more("account",[periodItem])}</Head>
   {periodBar}
   <Card title={tr("Balance","Solde")+(read?" · "+dmy(read.to):"")} id="ac-bal">
    {statement===null?<Busy/>:!read?<NotConnected title={tr("Not read","Non lu")} why={tr("The balance could not be read.","Le solde n’a pas pu être lu.")}/>
     :read.currencies.length===0?<Empty>{tr("No entry recorded.","Aucune écriture enregistrée.")}</Empty>
     :<Kv rows={read.currencies.map(c=>[balance(nOf(c.closingMinor)),<b key="b" className="tnum">{amt(Math.abs(nOf(c.closingMinor)),c.currency)}</b>])}/>}
   </Card>
   <div className="cx-card">
    <Chips label={PAGE.account[L]} value={chip} onChange={setChip}
     items={[{id:"all",label:tr("All","Tous"),n:entriesTotal??acAll.length},
      {id:"wait",label:tr("Waiting for a second person","En attente d’une seconde personne"),n:acAll.filter(x=>x.state==="WAITING").length}]}/>
    {listBar("ac",acRows.length,acAll.length)}
    {entries===null?<Busy/>
     :Array.isArray(entries)
     ?(acRows.length===0?<Empty>{acAll.length?tr("Nothing matches.","Rien ne correspond."):tr("No entry recorded.","Aucune écriture enregistrée.")}</Empty>
      :<Table cols={acCols}
       rows={acRows.map(x=>({key:String(x.entryId),
        cells:[<span key="d" className="tnum">{dmy(x.entryOn)}</span>,<><b>{kindOf(x.kind)}</b><small>{String(x.note??"").slice(0,80)}</small></>,
         <span key="a" className="tnum">{amt(x.amountMinor,x.currency)}</span>,entryState(x),
         <span key="o" className={dirCss.acts}>{confirmBtn(x)}<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("account",String(x.entryId))}/></span>]}))}/>)
     :<NcTable cols={acCols} why={accountWhy}/>}
    {(acSkip>0||entriesTotal!==null&&entriesTotal>acSkip+acAll.length)&&<Row>
     <Btn icon={ArrowLeft} label={tr("Newer entries","Écritures plus récentes")} disabled={acSkip===0} onClick={()=>setAcSkip(Math.max(0,acSkip-100))}/>
     <Btn icon={ArrowRight} label={tr("Older entries","Écritures plus anciennes")} disabled={entriesTotal===null||entriesTotal<=acSkip+acAll.length}
      onClick={()=>setAcSkip(acSkip+100)}/></Row>}</div>
   <ListTools>{exportList("director-account",acCols.slice(0,4),acPlain)}
    <Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!acRows.length}
     onClick={()=>doc(PAGE.account[L],<DocTable head={acCols.slice(0,4)} rows={acPlain}/>)}/></ListTools>
  </>;
}
