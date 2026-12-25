/**
 * What the hospital already knows, written into a new insurance or transport record so that nobody types it again. Every value stays editable.
 * Two possible answers are no answer: with two covers in force, or two approved requests, the person chooses. No amount is ever invented.
 */
type R=Record<string,unknown>;
const text=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const day=(v:unknown)=>/^\d{4}-\d{2}-\d{2}/.test(text(v))?text(v).slice(0,10):"";
const upper=(v:unknown)=>text(v).toUpperCase();
/** The short code by which these registers name a record that is not a patient. */
const code=(v:unknown)=>text(v).slice(0,8).toUpperCase();
const kept=(o:Record<string,string>)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v));

/** The covers of a patient that are in force on a day. */
export const inForce=(covers:R[],today:string)=>covers.filter(c=>upper(c.status)==="ACTIVE"&&(!day(c.coverage_from)||day(c.coverage_from)<=today)&&(!day(c.coverage_to)||day(c.coverage_to)>=today));
export type Cover={payer:string;policy:string;holder:string;from:string;to:string};
/** The one cover to work with. An ended one gives the insurer and the numbers, never its dates: those are what the check must find out. */
export function coverOf(covers:R[],today:string):Cover|null{
 const now=inForce(covers,today),c=now.length===1?now[0]:!now.length&&covers.length===1?covers[0]:null;
 if(!c)return null;
 return {payer:text(c.payer_name),policy:text(c.policy_ref),holder:text(c.holder_ref)||text(c.member_ref),from:now.length?day(c.coverage_from):"",to:now.length?day(c.coverage_to):""};
}
export const eligibilityFields=(c:Cover|null):Record<string,string>=>c?kept({f1:c.payer,f2:c.policy,f3:c.holder,f4:c.from,f5:c.to}):{};

/** An amount of the smallest unit as the person would write it. */
export const major=(minor:unknown,digits:number):string=>{const n=Number(minor);return minor===null||minor===undefined||!Number.isFinite(n)?"":(n/10**digits).toFixed(digits);};
/** The bill a claim is made from: the patient's only one with charges, or nothing. */
export function billOf(accounts:R[],patient:string):R|null{
 const mine=accounts.filter(a=>text(a.patientRef).toLowerCase()===patient.toLowerCase()&&Number(a.chargedMinor)>0);
 const open=mine.filter(a=>upper(a.status)==="OPEN"),pick=open.length?open:mine;
 return pick.length===1?pick[0]:null;
}
/** The charges of the bill as lines, their total, the visit and the insurer's approval. The diagnosis code is the coder's: it is never written here. */
export function claimFields(known:{cover:Cover|null;bill:R|null;approvals:R[];digits:number;currency:string}):Record<string,string>{
 const {cover,bill,approvals,digits,currency}=known,out:Record<string,string>={f1:cover?.payer??"",f6:approvals.length===1?code(approvals[0].id):""};
 // The form writes amounts in the hospital's own currency: a bill in another one is left to the person.
 if(bill&&upper(bill.currency)===currency){
  const lines=(Array.isArray(bill.charges)?bill.charges as R[]:[]).filter(c=>["POSTED","INVOICED"].includes(upper(c.status)));
  out.f2=code(bill.visitRef)||code(bill.encounterRef);
  if(lines.length){
   const net=(c:R)=>Number(c.netMinor)+Number(c.taxMinor??0);
   out.f4=lines.map(c=>text(c.quantity)+" x "+(text(c.description)||text(c.chargeCode))+" = "+major(net(c),digits)).join("\n").slice(0,2000);
   out.f5=major(lines.reduce((s,c)=>s+net(c),0),digits);
  }
 }
 return kept(out);
}

/**
 * The records of one register that no record of the next register follows yet. A record made before the two were joined has only the number typed in its
 * first field: that counts as well, or a claim that was sent and paid would be offered for sending again.
 */
export const notFollowed=(from:R[],state:string,next:R[]):R[]=>{
 const taken=new Set(next.map(r=>text(r.source_case))),typed=new Set(next.filter(r=>!text(r.source_case)).map(r=>upper((r.fields as R|undefined)?.f0).slice(0,8)));
 return from.filter(r=>upper(r.status)===state&&!taken.has(text(r.id))&&!typed.has(code(r.id)));
};
/** What an appeal claims: the part of the claim the insurer did not pay, when both amounts are known in the same currency. */
/** The answer to a claim as its step keeps it: "500 · Part only" is the amount paid and the reason; without an amount only the reason. */
export function paidAnswer(note:unknown):{paid:string;why:string}{
 const text=typeof note==="string"?note.trim():"",m=/^(\d[\d\s.,]{0,39}) · ([\s\S]*)$/.exec(text),paid=m?m[1].replace(/\s/g,"").replace(",","."):"";
 return m&&Number.isFinite(Number(paid))?{paid,why:m[2].trim()}:{paid:"",why:text};
}
export function unpaidPart(claim:R|undefined,answer:R,digits:number):string{
 const total=Number(claim?.amount_minor),paid=Number(answer.amount_minor);
 if(!claim||claim.amount_minor==null||answer.amount_minor==null||upper(claim.currency)!==upper(answer.currency)||!(total>paid))return "";
 return major(total-paid,digits);
}
