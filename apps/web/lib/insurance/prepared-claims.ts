/**
 * The claims prepared on the insurance officer's forms, as rows of the Claims page, so that both offices see one list. A paid answer there is
 * "answered", never "settled": the insurer's money is settled only on the invoice, by the billing office.
 */
type Rec=Record<string,unknown>;
const text=(v:unknown)=>v===undefined||v===null?"":String(v);
const words=(r:Rec)=>(r.fields&&typeof r.fields==="object"?r.fields:{}) as Rec;
const FORM:Record<string,string>={NEW:"DRAFT",PENDING:"VALIDATED",OK:"VALIDATED",CLOSED:"CANCELLED"};
export function preparedClaims(claims:Rec[],submissions:Rec[]):Rec[]{
 const sent=new Map<string,Rec>();
 // Newest first: the first one of a claim is the one that counts.
 for(const s of submissions){const of=text(s.source_case);if(of&&!sent.has(of))sent.set(of,s);}
 return claims.filter(c=>c.source==="REGISTER").map(c=>{
  const f=words(c),s=sent.get(text(c.id));
  return {id:c.id,source:"REGISTER",status:s?s.status==="SENT"?"SUBMITTED":"ADJUDICATED":FORM[text(c.status)]??"DRAFT",patient_ref:c.patient_ref??null,patient_word:text(f.f0),
   payer_id:c.payer_id??null,payer_word:text(f.f1),diagnosis_code:text(f.f3)||null,total_minor:c.amount_minor??null,currency:c.currency??null,version:c.version};
 });
}
