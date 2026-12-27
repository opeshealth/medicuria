"use client";
/**
 * First set-up of the blood bank, on one page: one person prepares the usual rules together (lib/blood-bank/first-rules.ts), another reads them and
 * approves all that wait. Every rule stays its own proposal, decision and audit line, and the service refuses the approval of the person who proposed it.
 * The places, the policy reference and the end date are the hospital's: they start empty and must be written.
 */
import {useState} from "react";
import {Send,ShieldCheck} from "lucide-react";
import {CheckField,Field,FormActions,FormError,FormSection,Panel,RequiredNote,useConfirmDialog} from "../dashboards/kit";
import {useCapabilities} from "../ui/ActionButton";
import {DateInput} from "../ui/DateInput";
import {api} from "../../lib/blood-bank/client";
import {productWords} from "../../lib/blood-bank/bedside";
import {FIRST_PRODUCTS,FIRST_TESTS,placesFrom,testsToPrepare,rulesToPropose,type KnownProposal,type KnownRule} from "../../lib/blood-bank/first-rules";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {serverMessage} from "../../lib/clinical/server-message";
import {facilityInstant,facilityToday,showTime} from "../../lib/facility-profile";
import {useFacilityLists} from "../../lib/settings/use-facility-codes";
import ui from "../lab/lab-workspace.module.css";
import styles from "./blood-bank.module.css";

export type SetupProposal=KnownProposal&{proposalId:string;version:number;sourceRef:string;validFrom:string|null;validUntil:string|null};
const T={
 en:{title:"First set-up of the blood bank",intro:"Prepare the usual rules in one press. Nothing is in force before another person approves them.",
  places:"Storage places (separate several with a comma)",source:"Policy reference",until:"Valid until",products:"Products",tests:"Screening tests: only a negative result is accepted",
  always:"Always prepared, because your hospital requires them: ",
  own:"Blood of the patient's own group, after an accepted cross-match",
  not:"Not included: another group than the patient's own, units for a patient whose group is not known, plasma and platelets. Add them below if your policy allows them.",
  prepare:"Prepare these rules",approveAll:"Approve all that wait",waiting:"Waiting for another person",sure:"Have you read every rule in the list? They take effect at once.",saved:"Rules saved: ",none:"All these rules are already in force, waiting or decided.",
  bad:"Write at least one storage place (letters, digits and . _ : / -), the policy reference and an end date after today.",
  storage:"Storage place",accepted:"negative only",group:"own group, with cross-match",noMatch:"without cross-match",to:"for patient",unknown:"group not known",till:"until"},
 fr:{title:"Première mise en place de la banque de sang",intro:"Préparez les règles habituelles en une fois. Rien n’est en vigueur avant l’approbation d’une autre personne.",
  places:"Lieux de stockage (séparez-les par une virgule)",source:"Référence de la politique",until:"Valable jusqu’au",products:"Produits",tests:"Tests de dépistage : seul un résultat négatif est accepté",
  always:"Toujours préparés, car votre hôpital les exige : ",
  own:"Sang du même groupe que le patient, après une épreuve de compatibilité acceptée",
  not:"Non inclus : un autre groupe que celui du patient, les poches pour un patient de groupe inconnu, le plasma et les plaquettes. Ajoutez-les plus bas si votre politique les permet.",
  prepare:"Préparer ces règles",approveAll:"Approuver tout ce qui attend",waiting:"En attente d’une autre personne",sure:"Avez-vous lu chaque règle de la liste ? Elles prennent effet aussitôt.",saved:"Règles enregistrées : ",none:"Toutes ces règles sont déjà en vigueur, en attente ou décidées.",
  bad:"Écrivez au moins un lieu de stockage (lettres, chiffres et . _ : / -), la référence de la politique et une date de fin après aujourd’hui.",
  storage:"Lieu de stockage",accepted:"négatif seulement",group:"même groupe, avec épreuve de compatibilité",noMatch:"sans épreuve de compatibilité",to:"pour patient",unknown:"groupe inconnu",till:"jusqu’au"},
};
const TESTS:Record<string,{en:string;fr:string}>={HIV:{en:"HIV",fr:"VIH"},HBSAG:{en:"Hepatitis B (HBsAg)",fr:"Hépatite B (AgHBs)"},HCV:{en:"Hepatitis C",fr:"Hépatite C"},SYPHILIS:{en:"Syphilis",fr:"Syphilis"}};
const flip=(list:string[],x:string,on:boolean)=>on?[...list.filter(y=>y!==x),x]:list.filter(y=>y!==x);

export function BloodFirstSetup({lang,live,proposals,onChanged}:{lang:"en"|"fr";live:KnownRule[];proposals:SetupProposal[];onChanged:()=>Promise<void>}){
 const t=T[lang],{ask,dialog}=useConfirmDialog(lang),{can}=useCapabilities("operations",["m15:policy_propose","m15:policy_approve"]);
 const [places,setPlaces]=useState(""),[source,setSource]=useState(""),[until,setUntil]=useState("");
 const [products,setProducts]=useState<string[]>([...FIRST_PRODUCTS]),[tests,setTests]=useState<string[]>([...FIRST_TESTS]),[ownGroup,setOwnGroup]=useState(true);
 // The tests the hospital requires before a bag is released: all are prepared. Until the list is read, the four usual ones stand as ticks.
 const required=useFacilityLists("/api/blood-bank/proxy/facility-settings",lang).blood_screening_tests_required??[],offered=FIRST_TESTS.filter(x=>!required.some(r=>r.code===x));
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 // A removal is never part of "approve all": it is decided on its own line below.
 const waiting=proposals.filter(p=>p.status==="PROPOSED"&&p.action==="ADD");
 /** One rule in words, with every value the second person must read. */
 const words=(p:SetupProposal)=>{const x=p.body,v=(k:string)=>String(x[k]??"");
  const what=p.kind==="STORAGE"?`${t.storage} ${v("storageCode")}`:p.kind==="SCREENING"?`${productWords(v("productCode"),lang)}: ${TESTS[v("testCode")]?.[lang]??required.find(r=>r.code===v("testCode"))?.label??v("testCode")}, ${v("acceptedResultCode")==="NEGATIVE"?t.accepted:v("acceptedResultCode")}`
   :`${productWords(v("productCode"),lang)} ${v("unitGroupCode")} ${t.to} ${v("recipientGroupCode")==="GROUP_NOT_KNOWN"?t.unknown:v("recipientGroupCode")}, ${x.crossmatchRequired!==true?t.noMatch:v("recipientGroupCode")===v("unitGroupCode")?t.group:v("crossmatchAcceptedResult")}`;
  return `${what} (${p.sourceRef}${p.validUntil?`, ${t.till} ${showTime(p.validUntil)}`:""})`;};
 /** One after the other, each its own command; the first refusal stops the rest and the page says how many were saved. Pressing again continues. */
 const runAll=async(calls:(()=>Promise<{ok:true}|{ok:false;error:string}>)[])=>{
  setBusy(true);setNotice("");setError("");let done=0;
  try{for(const call of calls){const r=await call();if(!r.ok){setError(`${serverMessage(r.error,lang)} ${done} / ${calls.length}`);return;}done++;}setNotice(t.saved+done);}
  finally{await onChanged();setBusy(false);}
 };
 const prepare=()=>{
  if(busy)return;
  const list=placesFrom(places),end=until?facilityInstant(until,"23:59"):null,today=facilityToday();
  // The hospital's day, not this minute: pressing again after a lost answer sends the same words and is recognised as the same command.
  const from=facilityInstant(today,"00:00");
  if(!list||(!list.length&&!live.some(x=>x.kind==="STORAGE"))||source.trim().length<3||!end||!from||until<=today){setError(t.bad);return;}
  const rules=rulesToPropose({places:list,products,tests:testsToPrepare(required.map(x=>x.code),tests),ownGroup},live,proposals);
  if(!rules.length){setError("");setNotice(t.none);return;}
  void runAll(rules.map(x=>async()=>{
   const body={kind:x.kind,action:"ADD",body:x.body,sourceRef:source.trim(),validFrom:from,validUntil:end},intent=requestIntent("POST","m15/policy-proposals",body);
   const r=await api("POST","policy-proposals",{body:{commandId:clientIntents.id(intent),...body}});clientIntents.settle(intent,r.status);return r;}));
 };
 const approveAll=async()=>{
  if(busy||!await ask({title:t.approveAll,message:t.sure,confirmLabel:`${t.approveAll} (${waiting.length})`,tone:"primary"}))return;
  void runAll(waiting.map(p=>()=>api("POST","policy-decision/"+p.proposalId,{body:{expectedVersion:p.version,approve:true,note:null}})));
 };
 const mayPropose=can("m15:policy_propose")!==false,mayApprove=can("m15:policy_approve")!==false;
 if(!mayPropose&&!(mayApprove&&waiting.length))return null;
 return <Panel title={t.title}><div className={ui.stack}>
  <p className={ui.helper}>{t.intro}</p>
  <div aria-live="polite">{notice&&<p className={ui.message} data-kind="saved" role="status">{notice}</p>}</div>
  {mayPropose?null:<FormError message={error}/>}
  {mayApprove&&waiting.length>0&&<div className={ui.stack}><h3>{t.waiting} ({waiting.length})</h3><ul>{waiting.map(p=><li key={p.proposalId}>{words(p)}</li>)}</ul>
   <div className={ui.rowActions}><button type="button" className={ui.secondary} disabled={busy} onClick={()=>void approveAll()}><ShieldCheck aria-hidden="true"/>{t.approveAll} ({waiting.length})</button></div></div>}
  {mayPropose&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();prepare();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.prepare} columns={2}>
    <Field label={t.places} lang={lang} required wide><input value={places} onChange={e=>setPlaces(e.target.value)} autoComplete="off" spellCheck={false}/></Field>
    <Field label={t.source} lang={lang} required><input value={source} maxLength={160} onChange={e=>setSource(e.target.value)} autoComplete="off"/></Field>
    <Field label={t.until} lang={lang} required><DateInput type="date" value={until} onChange={e=>setUntil(e.target.value)}/></Field>
   </FormSection>
   <FormSection legend={t.products}><div className={styles.signs}>{FIRST_PRODUCTS.map(x=><CheckField key={x} lang={lang} label={productWords(x,lang)} checked={products.includes(x)} onChange={v=>setProducts(l=>flip(l,x,v))}/>)}</div></FormSection>
   <FormSection legend={t.tests}>{required.length>0&&<p className={ui.helper}>{t.always}{required.map(x=>TESTS[x.code]?.[lang]??x.label).join(", ")}</p>}<div className={styles.signs}>{offered.map(x=><CheckField key={x} lang={lang} label={TESTS[x][lang]} checked={tests.includes(x)} onChange={v=>setTests(l=>flip(l,x,v))}/>)}</div></FormSection>
   <CheckField lang={lang} label={t.own} checked={ownGroup} onChange={setOwnGroup}/>
   <p className={ui.helper}>{t.not}</p>
   <FormError message={error}/>
   <FormActions primary={t.prepare} icon={<Send aria-hidden="true"/>} primaryClassName={ui.secondary} busy={busy}/></form>}
  {dialog}</div></Panel>;
}
