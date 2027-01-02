/**
 * One page of the director's workspace (drawing 12). Approvals: the requests that wait, those already decided, and one request opened.
 * The calls for each kind of request are in decisions.ts.
 */
import {DecisionsCard} from "../../hr/people/Decisions";
import {PeopleFrame} from "../../hr/people/Frame";
import {RostersWaitingCard} from "../../hr/people/DepartmentDesk";
import {Check,Clock,MessageCircleQuestion,Printer,Search,ShieldAlert,Signature,Users} from "lucide-react";
import type {ReactNode} from "react";
import {Banner,Btn,Card,Chips,Crumb,DocTable,Empty,Head,Kv,ListTools,NcTable,NotConnected,Pill,Table,Timeline} from "../../dashboards/dw/dw";
import {costCentreName} from "../../../lib/billing-and-cashier/charge-kind";
import {showTime} from "../../../lib/facility-profile";
import {showMoney} from "../../../lib/hr/client";
import {currencyNameNow} from "../../../lib/currency-words";
import {Busy} from "../../statistics/ui";
import {PAGE,type DRow,dmy,AttachmentsCard} from "./shared";
import {keepsNote,movesMoney,refusable} from "./decisions";
import {DecideCard,type Case} from "./DecideCard";
import {alsoWaiting,alsoWaitingCard} from "./AlsoWaiting";
import type {Director} from "./context";

export function approvalsPage(w:Director){
 const {apQ,apTitle,kindWord,askedBy,apSort,apKind,setApKind,apState,moneyText,waiting,key,inbox,decided,tr,askedMore,L,go,decisionPill,mayDecide,role,form_,doc,amt,twoSig,cur,decidedOps,decidedHr,payRunId,
  payRun,tick,chip,more,setChip,setApQ,setApSort,approvalCols,inboxRows,unreadSources,exportList,personName,decideOpen,askedLink}=w;
 /* Approvals list: local search and sort over the rows already read (drawn "Sort: As listed / By name"). */
 const apView=(all:DRow[])=>{const q=apQ.trim().toLowerCase(),l=apKind?all.filter(x=>x.kind===apKind):all;
  const f=q?l.filter(x=>(apTitle(x)+" "+kindWord(x)+" "+askedBy(x)).toLowerCase().includes(q)):l;
  return apSort==="name"?[...f].sort((a,b)=>apTitle(a).localeCompare(apTitle(b))):f;};
 /** The open request of the approvals inbox, when the inbox sent it (used by the detail card and the decision sheet). */
 const apItem=key&&inbox&&typeof inbox==="object"?inbox.items.find(x=>String(x.id)===key||String(x.source??"")+String(x.id??"")===key):undefined;
 const apQuotes=Array.isArray(apItem?.quotes)?apItem!.quotes as DRow[]:[];
 /** A request already decided is still opened from the list: its title and history stay readable. */
 const apDone=key?decided.filter(x=>String(x.id)===key):[];
 const apAny=apItem??apDone[0];
 const twoNeeded=apItem&&(apItem.stage==="FIRST_SIGNATURE"||apItem.stage==="SECOND_SIGNATURE");
 const apHeadName=apAny?apTitle(apAny):inbox===null?"…":tr("Request","Demande");
 const apStory=apAny?[...(apItem?.since?[{key:"asked",what:tr("Asked","Demandé"),meta:askedBy(apItem)+" · "+showTime(String(apItem.since))}]:[]),
  ...(apItem?.stage==="SECOND_SIGNATURE"
   ?[{key:"first",what:tr("First signature given","Première signature donnée"),meta:tr("The second is waited for.","La seconde est attendue.")}]:[]),
  ...(Array.isArray(askedMore)
   ?askedMore.map(x=>({key:String(x.actionId),what:tr("More information asked","Complément demandé"),meta:showTime(String(x.createdAt??"")),
    note:[String(x.title??""),x.doneNote?tr("Answer: ","Réponse : ")+String(x.doneNote):""].filter(Boolean).join(" · ")}))
   :[]),
  ...[...apDone].reverse().map((x,i)=>({key:"d"+i,note:x.note?String(x.note):undefined,
   what:/REJECT|REFUS/.test(String(x.decision))?tr("Refused","Refusé"):x.decision==="SIGNED"?tr("First signature","Première signature"):tr("Approved","Approuvé"),
   meta:tr("You","Vous")+" · "+showTime(String(x.decidedAt??""))}))]
  :[];
 const detailRows=(x:DRow):[string,ReactNode][]=>[[tr("Amount","Montant"),<span key="a" className="tnum">{moneyText(x)}</span>],
  ...(x.kind==="PRICE_CHANGE"
   ?[[tr("Price now","Prix actuel"),x.oldAmountMinor==null?tr("No price yet","Aucun prix pour l’instant"):<span key="o" className="tnum">{amt(x.oldAmountMinor,x.currency)}</span>],
    ...(x.effectiveFrom?[[tr("From","À partir du"),dmy(x.effectiveFrom)]]:[])] as [string,ReactNode][]:[]),
  ...(x.invoiceNumber?[[tr("Invoice","Facture"),String(x.invoiceNumber)] as [string,ReactNode]]:[]),
  ...(x.billNumber?[[tr("Bill number","N° de facture"),String(x.billNumber)] as [string,ReactNode]]:[]),
  ...(x.dueDate?[[tr("To pay by","À payer avant le"),dmy(x.dueDate)] as [string,ReactNode]]:[]),
  ...(x.validUntil?[[tr("Valid until","Valable jusqu’au"),dmy(x.validUntil)] as [string,ReactNode]]:[])];
 /** Deputy (drawn ACT.approve for ROLE deputy): above the two-signature limit the deputy gives the second signature once the first is recorded
  *  (inbox stage SECOND_SIGNATURE); before that the button says "The director signs first.". The service refuses a second signature by the first signer. */
 const second=role==="deputy"&&!!twoNeeded;
 /** Money leaves the hospital with these approvals (refund, payroll, supplier's bill): the question names what is paid and how much. A first signature pays nothing yet. */
 const apSure=apItem&&movesMoney(apItem)&&apItem.stage!=="FIRST_SIGNATURE"?{title:tr("Approve this payment?","Approuver ce paiement ?"),
  message:apTitle(apItem)+" · "+tr("amount: ","montant : ")+moneyText(apItem)+" · "+tr("asked by ","demandé par ")+askedBy(apItem)
   +tr(". Once approved, the money can be paid.",". Une fois approuvé, l’argent peut être versé.")}:undefined;
 const apCase:Case|null=apItem&&mayDecide?{title:apTitle(apItem),confirm:apSure,canRefuse:refusable(apItem),keepsNote:keepsNote(apItem),askOwnPay:apItem.ownPayUnknown===true,noteMax:apItem.source==="M19"?240:undefined,version:apItem.version,send:decideOpen,
  yes:second?{label:tr("Give second signature","Seconde signature"),icon:Signature,why:apItem.stage==="FIRST_SIGNATURE"?tr("The director signs first.","Le directeur signe d’abord."):undefined}
   :{label:tr("Approve","Approuver"),icon:Check}}:null;
 /** The request that follows this one, urgent first, so that one decision leads to the next without passing by the list. */
 const apNext=waiting.find(x=>x.id!=null&&String(x.id)!==String(apItem?.id??key));
 return key?<>
  <Crumb items={[{label:PAGE.approvals[L],go:()=>go("approvals")}]} current={apHeadName}/>
  <Head icon={PAGE.approvals.icon} title={apHeadName}
   sub={apAny?[kindWord(apAny),tr("asked by ","demandé par ")+askedBy(apAny)].filter(Boolean).join(" · ")
    :tr("This request no longer waits for a decision.","Cette demande n’attend plus de décision.")}>
   {/* Approve and Refuse stand under the request itself (DecideCard), so that the whole case is read and decided on one page. */}
   {apItem?<Pill tone="warn" icon={apItem.openQuestion?MessageCircleQuestion:Clock}>{apState(apItem)}</Pill>:apDone[0]&&decisionPill(apDone[0])}
   {apItem&&mayDecide&&<Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/>}
   {/* Drawn printout "Decision sheet" (FICHE DE DÉCISION) of the open request. */}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!apAny}
    onClick={()=>apAny
     &&doc(tr("Decision sheet","Fiche de décision"),
      <>
       <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
        rows={[[tr("Subject","Objet"),apTitle(apAny)],[tr("Asked by","Demandeur"),askedBy(apAny)],
         [tr("Amount","Montant"),moneyText(apAny)],...(apAny.reason?[[tr("Reason","Motif"),String(apAny.reason)]]:[]),
         [tr("Decision","Décision"),apItem?apState(apItem):decisionPill(apAny)],
         ...(!apItem&&apAny.note?[[tr("Note","Note"),String(apAny.note)]]:[])]}/>
       <DocTable head={[tr("Action","Action"),tr("By and when","Par et quand")]} rows={apStory.map(x=>[x.what,x.meta])}/></>)}/>
  </Head>
  {twoNeeded&&<Banner icon={Users} title={tr("Two signatures needed","Deux signatures requises")}>
   {typeof twoSig==="number"&&twoSig>0?tr("Above ","Au-delà de ")+amt(twoSig,apItem!.currency??cur)
    :tr("This amount is above the hospital’s limit.","Ce montant dépasse le seuil de l’hôpital.")}
   {apItem!.stage==="SECOND_SIGNATURE"?" · "+tr("the first is given","la première est donnée"):""}</Banner>}
  {apItem?.openQuestion!=null&&<Banner icon={MessageCircleQuestion} title={tr("More information asked","Complément demandé")}>
   {String((apItem.openQuestion as DRow).question??"")}</Banner>}
  {!mayDecide&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>
   {tr("You can read, not decide, until the director names you.","Vous pouvez lire, mais pas décider, tant que le directeur ne vous a pas désigné.")}</Banner>}
  <div className="home2">
   <div>
    <Card title={tr("Request","Demande")} id="ap-req">
     {apAny
      ?<Kv rows={[[tr("Request","Demande"),apTitle(apAny)],[tr("Kind","Type"),kindWord(apAny)],
       ...(apItem
        ?[...detailRows(apItem),
         [tr("Asked by","Par"),askedLink(apItem)],...(apItem.neededBy?[[tr("Needed by","Pour le"),dmy(apItem.neededBy)]]:[]),
         ...(apItem.reason?[[tr("Reason","Motif"),String(apItem.reason)]]:[]),
         ...(apItem.costCentre?[[tr("Paid by the budget of","Budget débité"),costCentreName(apItem.costCentre,L)]]:[]),
         ...(apQuotes.length
          ?[[tr("Quotations","Devis"),
           <span key="q" className="tnum">
            {apQuotes.map(q=>[q.supplier,q.quoteRef].filter(Boolean).join(" ")+" "+amt(q.amountMinor,q.currency)+(q.expired===true?tr(" (expired)"," (expiré)"):"")
             +(q.chosen===true?tr(" (chosen)"," (retenu)"):"")).join(" · ")}</span>]]
          :apItem.kind==="REQUISITION"&&Array.isArray(apItem.quotes)?[[tr("Quotations","Devis"),tr("None received yet","Aucun reçu pour l’instant")]]:[]),
         ...(apItem.chosenSupplier?[[tr("Supplier chosen","Fournisseur retenu"),String(apItem.chosenSupplier)]]:[]),
         ...("budgetLeftMinor" in apItem?[[tr("Budget left","Budget restant"),apItem.budgetLeftMinor==null?tr("No budget set","Aucun budget défini")
          :<span key="b" className="tnum">{amt(apItem.budgetLeftMinor,apItem.currency)}</span>]]:[]),
         [tr("Since","Depuis"),apItem.since?showTime(String(apItem.since)):"—"],[tr("State","État"),apState(apItem)]] as [string,ReactNode][]
        :[...detailRows(apAny),[tr("Asked by","Par"),askedLink(apAny)],...(apAny.reason?[[tr("Reason","Motif"),String(apAny.reason)]]:[]),
         ...(apAny.note?[[tr("Your note","Votre note"),String(apAny.note)]]:[]),[tr("State","État"),decisionPill(apAny)]] as [string,ReactNode][])]}/>
      :inbox===null||decidedOps===null?<Busy/>
      :inbox==="denied"||inbox==="unavailable"?<NotConnected title={tr("Not read","Non lu")} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>
      :<Empty>{tr("This request no longer waits for a decision.","Cette demande n’attend plus de décision.")}</Empty>}
    </Card>
    <DecideCard key={key} open={apCase} back={()=>go("approvals")} next={apNext?()=>go("approvals",String(apNext.id)):undefined}/>
   </div>
   <div><Card title={tr("History","Historique")} id="ap-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={apStory}/></Card>
    {payRunId&&<Card title={tr("Payroll","Paie")} id="ap-pay">
     {payRun===null?<Busy/>
      :typeof payRun==="object"?(r=>{const big=(v:unknown)=>v==null||v===""?"—":showMoney(String(v),L)+" "+currencyNameNow(String(r.currency??""),L==="fr"?"fr":"en").trim();
       const gross=Number(r.totalGross),net=Number(r.totalNet);const va=(r.variance??null) as DRow|null;
       const prevNet=va&&va.basis==="EARLIER_APPROVED_RUN"&&va.totalNetDelta!=null?net-Number(va.totalNetDelta):null;
       return <Kv rows={[[tr("Staff","Personnel"),<span key="c" className="tnum">{String(r.staffCount??"—")}</span>],
        [tr("Gross","Brut"),<span key="g" className="tnum">{big(r.totalGross)}</span>],
        [tr("Deductions","Retenues"),<span key="d" className="tnum">{Number.isFinite(gross-net)?big(gross-net):"—"}</span>],
        [tr("Net to pay","Net à payer"),<b key="n" className="tnum">{big(r.totalNet)}</b>],
        [tr("Previous month net","Net du mois précédent"),
         <span key="p" className="tnum">{prevNet===null?tr("No previous run","Aucune paie précédente"):big(prevNet)}</span>]]}/>;})(payRun)
      :<NotConnected title={tr("Not read","Non lu")} why={tr("The payroll figures could not be read.","Les chiffres de la paie n’ont pas pu être lus.")}/>}
    </Card>}
    <AttachmentsCard reg="director-approvals" refId={key} tick={tick} lang={L==="fr"?"fr":"en"} personName={personName} onAttach={form_("attach")}/></div>
  </div>
 </>
  :(()=>{
   const no=(x:DRow)=>/REJECT|REFUS/.test(String(x.decision)),approved=decided.filter(x=>!no(x)),refused=decided.filter(no);
   const kinds=[...new Set([...waiting,...decided].map(x=>String(x.kind)))];
   const all=chip==="wait"?waiting:chip==="ok"?approved:chip==="no"?refused:[...waiting,...decided],rows=apView(all);
   const plain=rows.map(x=>[apTitle(x),moneyText(x),x.decidedAt?tr("Decided ","Décidé le ")+dmy(x.decidedAt):askedBy(x),
    x.decidedAt?(/REJECT|REFUS/.test(String(x.decision))?tr("Refused","Refusé"):tr("Approved","Approuvé")):apState(x)]);
   return <>
    <Head icon={PAGE.approvals.icon} title={PAGE.approvals[L]}
     sub={tr("Everything that needs the director. Nobody approves their own request.","Tout ce qui exige le directeur. Personne n’approuve sa propre demande.")}>
     {more("approvals")}</Head>
    {!mayDecide&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>
     {tr("You can read, not decide, until the director names you.","Vous pouvez lire, mais pas décider, tant que le directeur ne vous a pas désigné.")}</Banner>}
    {/* Weekly rosters sent by the heads of department; the card is absent when the hospital has chosen another approver. */}
    {role!=="deputy"&&<PeopleFrame profile="director"><RostersWaitingCard/></PeopleFrame>}
    <div className="cx-card">
     <Chips label={PAGE.approvals[L]} value={chip} onChange={setChip}
      items={[{id:"all",label:tr("All","Tous"),n:waiting.length+decided.length},{id:"wait",label:tr("Waiting","En attente"),n:waiting.length},
       {id:"ok",label:tr("Approved, 30 days","Approuvé, 30 jours"),n:approved.length},
       {id:"no",label:tr("Refused, 30 days","Refusé, 30 jours"),n:refused.length}]}/>
     <div className="cx-bar fil">
      <label className="cx-search"><Search aria-hidden="true"/>
       <input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} value={apQ} onChange={e=>setApQ(e.target.value)}/></label>
      {/* The kinds that are in the list now, so that no choice leads to an empty list. */}
      {kinds.length>1&&<label className="fsel">{tr("Kind","Type")}
       <select value={apKind} onChange={e=>setApKind(e.target.value)}><option value="">{tr("All","Tous")}</option>
        {kinds.map(k=><option key={k} value={k}>{kindWord({kind:k})}</option>)}</select></label>}
      <label className="fsel">{tr("Sort","Trier")}
       <select value={apSort} onChange={e=>setApSort(e.target.value==="name"?"name":"listed")}><option value="listed">{tr("As listed","Ordre initial")}</option>
        <option value="name">{tr("By name","Par nom")}</option></select></label>
      <span className="cx-count tnum">{rows.length+" / "+all.length}</span></div>
     {inbox===null?<Busy/>
      :!Array.isArray((inbox as {items?:unknown}).items)
      ?<NcTable cols={approvalCols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>
      :rows.length?<Table cols={approvalCols} rows={inboxRows(rows)}/>
      :<Empty>
       {apQ?tr("Nothing matches.","Rien ne correspond.")
        :chip==="ok"?tr("Nothing approved in the last 30 days.","Rien d’approuvé ces 30 derniers jours.")
        :chip==="no"?tr("Nothing refused in the last 30 days.","Rien de refusé ces 30 derniers jours.")
        :tr("No request in this list.","Aucune demande dans cette liste.")}
     </Empty>}
     {unreadSources}
     {[decidedOps,decidedHr].some(x=>x!==null&&!Array.isArray(x))&&<p className="note">{tr("Some of your decisions of the last 30 days could not be read: this list may be shorter.",
      "Certaines de vos décisions des 30 derniers jours n’ont pas pu être lues : cette liste peut être incomplète.")}</p>}</div>
    <ListTools>{exportList("approvals",approvalCols.slice(0,4),plain)}
     <Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!rows.length}
      onClick={()=>doc(PAGE.approvals[L],<DocTable head={approvalCols.slice(0,4)} rows={plain}/>)}/></ListTools>
    {/* The decisions the inbox does not list (settings, monthly reports, account entries, erasure requests, evidence exports, recovery plans), each
        with its number and the page where it is decided. The staff changes and the choices of a head are drawn by the card below. */}
    {alsoWaitingCard(w,alsoWaiting(w,"approvals"))}
    {/* Staff changes HR proposed wait for the director too; the headcount proposals are in the list above. */}
    {role==="director"&&<PeopleFrame profile="director"><DecisionsCard headcount={false}/></PeopleFrame>}</>;})();
}
