"use client";
// Billing officer and insurance officer "My work", drawn blocks of the owner's drawing FINAL-cashier.html. Owner decision, 16 December 2026:
// two jobs. The billing officer sees only the billing blocks (M19 reads); the insurance officer sees only the claims and prior-authorisation
// blocks (M20 reads, made only when insurance is switched on for this hospital: its release gate, never here).
import {AlertTriangle,FileText,History,ListChecks,Play,Search,Send,ShieldCheck} from "lucide-react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {debtOf,owedOf} from "../../../lib/billing-and-cashier/debt";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {TEXT,atLeast,dayWords,fill,issueNeedsSecond,joined,mainCurrency,num,partRead,rows,screenHref,stateOf,str,useFinanceHome,useMoney,
 type Lang,type Row,type Src,type Statuses,type Who} from "./finance-home";
import {Bars,Card,Chart,Hero,HomePage,Kpis,Person,Pill,ReadState,Ring,Rows,Tiles,stateWhy,styles} from "./FinanceHomeParts";

const OPEN_CLAIM=(c:Row)=>!["SETTLED","CANCELLED"].includes(str(c.status));
/** A claim the insurer did not pay in full (adjudicated below the amount claimed): to revise or appeal. */
const DENIED=(c:Row)=>c.status==="ADJUDICATED"&&num(c.approved_minor)<num(c.total_minor);

type Side="billing"|"insurance";
export function BillingOfficerHome(props:{job?:Side;lang:Lang;statuses:Statuses;who?:Who;now?:Date}){
 const {src,refresh}=useFinanceHome(props.job??"billing",props.statuses);
 return <BillingOfficerHomeView {...props} src={src} refresh={refresh}/>;
}
/** The drawn home from already-read sources (the hook above reads them). */
export function BillingOfficerHomeView({job="billing",lang,statuses,who,now,src,refresh}:{job?:Side;lang:Lang;statuses:Statuses;who?:Who;now?:Date;src:Record<string,Src>;refresh:()=>void}){
 const t=TEXT[lang];const ins=job==="insurance";const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const money=useMoney(src,lang);
 const ph=(id:string)=>src[id]?.phase??"loading";
 const charges=rows(src.uninvoiced)??[],toPost=charges.filter(c=>c.status==="CALCULATED").length;
 const drafts=rows(src.drafts)??[],disputes=(rows(src.disputes)??[]).filter(d=>d.status==="OPEN");
 const claims=rows(src.claims)??[],auths=(rows(src.auths)??[]).filter(a=>a.status==="DRAFT"||a.status==="SUBMITTED");
 const withInsurer=claims.filter(c=>c.status==="SUBMITTED"||c.status==="APPEALED"),denied=claims.filter(DENIED).length;
 const open=claims.filter(OPEN_CLAIM);
 const payer=new Map((rows(src.payers)??[]).map(p=>[str(p.id),str(p.name)||str(p.display_name)||str(p.code)]));
 const patientName=usePatientNames(open.slice(0,6).map(c=>str(c.patient_ref)));
 const owing=debtOf(src.debt?.phase==="ready"?src.debt.data:null),debt=owing.rows;
 const cur=mainCurrency(claims),dcur=mainCurrency(debt);
 const byState=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","APPEALED","SETTLED"].map(s=>[stateOf(s,lang)[0],claims.filter(c=>c.status===s).reduce((n,c)=>n+num(c.total_minor),0)] as [string,number]).filter(x=>x[1]);
 const byVisit=([[t.outpatient,debt.filter(r=>r.isAdmitted!==true)],[t.inpatient,debt.filter(r=>r.isAdmitted===true)]] as [string,Row[]][])
  .map(([n,l])=>[n,l.reduce((s,r)=>str(r.currency)===dcur?s+owedOf(r):s,0)] as [string,number]).filter(x=>x[1]);
 const claimsHref=screenHref(statuses,"M20-S05"),chargesHref=screenHref(statuses,"M19-S02"),invoicesHref=screenHref(statuses,"M19-S03");
 /** The invoices, already on the filter the count speaks of. */
 const invoicesOn=(view:string)=>invoicesHref?invoicesHref+(invoicesHref.includes("?")?"&":"?")+"view="+view:undefined;

 return <HomePage name="billing">
  <Hero who={who} job={ins?t.insuranceOfficer:t.billingOfficer} dept="" day={dayWords(now??new Date(),lang,profile?.timeZone)} lang={lang} t={t} actions={ins?[
   {key:"next",label:t.attendClaim,icon:Play,href:screenHref(statuses,"M20-S04"),primary:true,title:t.insuranceOff},
   {key:"resume",label:t.resumeClaim,icon:History,title:t.resumeSoon}]:[
   {key:"next",label:t.postCharges,icon:Play,href:chargesHref,primary:true},{key:"find",label:t.findAccount,icon:Search,href:screenHref(statuses,"M19-S01")}]}/>
  <Kpis t={t} items={ins?[
   {key:"insurers",label:t.withInsurers,value:src.claims?.phase==="ready"?money.sum(withInsurer,"total_minor"):null,sub:t.waitingAnswer+(claims.length>=100?" · "+t.newest100:""),icon:Send,href:claimsHref,why:stateWhy(ph("claims"),t)},
   {key:"denied",label:t.deniedClaims,value:src.claims?.phase==="ready"?denied:null,sub:t.reviseAppeal,icon:AlertTriangle,tone:denied?"urg":"ok",href:screenHref(statuses,"M20-S06"),why:stateWhy(ph("claims"),t)}]:[
   {key:"post",label:t.chargesToPost,value:src.uninvoiced?.phase==="ready"?toPost:null,sub:t.fromDepartments,icon:ListChecks,tone:toPost?"warn":"",href:chargesHref,why:stateWhy(ph("uninvoiced"),t)},
   {key:"drafts",label:t.draftInvoices,value:src.drafts?.phase==="ready"?atLeast(drafts.length):null,sub:issueNeedsSecond(src.settings)?t.secondPerson:t.toIssue,icon:FileText,href:invoicesOn("draft"),why:stateWhy(ph("drafts"),t)}]}/>
  <div className={styles.grid3}>
   {ins&&<Card id="claims" title={t.claimsAction} href={claimsHref} t={t}>
    <ReadState phase={ph("claims")} t={t} onRetry={refresh}/>
    {src.claims?.phase==="ready"&&<Rows caption={t.claimsAction} empty={t.allDone} cols={[{key:"c",label:t.claim},{key:"p",label:t.patient},{key:"a",label:t.amount},{key:"s",label:t.state}]}
     rows={open.slice(0,6).map(c=>{const [st,tone]=stateOf(c.status,lang);return {key:str(c.id),cells:[
      <span key="c"><b>{str(c.id).slice(0,8).toUpperCase()}</b><small>{payer.get(str(c.payer_id))||"—"}</small></span>,
      <Person key="p" name={patientName(str(c.patient_ref))}/>,<b key="a">{money.one(c.total_minor,c.currency)}</b>,<Pill key="s" text={st} tone={tone}/>]};})}/>}
   </Card>}
   <div>
    <Card id="todo" title={t.toDo} t={t}>
     <Tiles empty={t.allDone} items={ins?[
      {key:"auths",icon:ShieldCheck,title:t.permissions,sub:src.auths?.phase==="ready"?fill(t.nOpen,auths.length):stateWhy(ph("auths"),t),href:screenHref(statuses,"M20-S03")}]:[
      {key:"post",icon:ListChecks,title:t.postCharges,sub:src.uninvoiced?.phase==="ready"?fill(t.nWaiting,toPost):stateWhy(ph("uninvoiced"),t),href:chargesHref,tone:toPost?"urg":"ok"},
      {key:"issue",icon:FileText,title:t.issueInvoices,sub:src.drafts?.phase==="ready"?fill(t.nDrafts,atLeast(drafts.length)):stateWhy(ph("drafts"),t),href:invoicesOn("draft")},
      {key:"disputes",icon:AlertTriangle,title:t.disputes,sub:src.disputes?.phase==="ready"?fill(t.nOpen,disputes.length):stateWhy(ph("disputes"),t),href:invoicesOn("disputed")}]}/>
    </Card>
   </div>
  </div>
  <div className={styles.grid2}>
   {ins&&<Chart id="claimsbystate" title={t.claimsByState} sub={t.amount}>
    <ReadState phase={ph("claims")} t={t} onRetry={refresh}/>
    {src.claims?.phase==="ready"&&<Bars list={byState} show={v=>money.one(v,cur)} t={t}/>}
   </Chart>}
   {!ins&&<Chart id="balanceowed" title={t.balanceOwed} sub={t.byVisit+(partRead(src.debt)?" · "+t.atLeast:"")}>
    <ReadState phase={joined(src.debt)} t={t} onRetry={refresh}/>
    {src.debt?.phase==="ready"&&<Ring list={byVisit} label={t.balanceOwed} show={v=>money.one(v,dcur)} short={money.short(byVisit.reduce((s,x)=>s+x[1],0),dcur)} unit={money.name(dcur)} t={t}/>}
   </Chart>}
  </div>
 </HomePage>;
}
