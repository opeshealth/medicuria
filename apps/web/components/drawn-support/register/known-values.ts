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
/** What an earlier claim of the patient asks the insurer for: its number, when it was made and the lines as they were written. */
export type Claimed={claim:string;at:number;lines:string[]};
const newest=(rows:R[],claim:R)=>rows.find(r=>text(r.source_case)?text(r.source_case)===text(claim.id):upper((r.fields as R|undefined)?.f0).slice(0,8)===code(claim.id));
/**
 * The claims of a patient that still hold their charges: being written, waiting, sent, or paid in full or in part. A claim the insurer refused
 * without paying, and that nobody appeals, gives its charges back: they may be claimed again. The lists come newest first.
 */
export function claimedOf(claims:R[],answers:R[],appeals:R[],patient:string):Claimed[]{
 return claims.filter(c=>{
  if(text(c.patient_ref).toLowerCase()!==patient.toLowerCase())return false;
  const a=newest(answers,c),paid=Number(a?.amount_minor??0)>0||Number(paidAnswer(a?.answer_note).paid)>0;
  return upper(a?.status)!=="ALERT"||paid||!!newest(appeals,c);
 }).map(c=>({claim:code(c.id),at:Date.parse(text(c.created_at)),lines:text((c.fields as R|undefined)?.f4).split(/\r?\n/).map(l=>l.trim()).filter(Boolean)}));
}
/** Keys under which what is known also carries a sentence for the person. They are no fields of the form. */
export const SAID={en:"said_en",fr:"said_fr"} as const;
export const UNREAD_CLAIMS={[SAID.en]:"The earlier claims could not be read. Check that these charges are not in another claim.",
 [SAID.fr]:"Les demandes précédentes n’ont pas pu être lues. Vérifiez que ces actes ne sont pas dans une autre demande."};
/** The charges of the bill as lines, their total, the visit and the insurer's approval. The diagnosis code is the coder's: it is never written here.
 * A charge that an earlier claim holds is left out, and the person is told which claim has it: it can still be written in on purpose. The same line
 * twice on the bill is two charges, and a charge made after a claim is never in it. */
export function claimFields(known:{cover:Cover|null;bill:R|null;approvals:R[];digits:number;currency:string;claimed?:Claimed[]}):Record<string,string>{
 const {cover,bill,approvals,digits,currency}=known,out:Record<string,string>={f1:cover?.payer??"",f6:approvals.length===1?code(approvals[0].id):""};
 // The form writes amounts in the hospital's own currency: a bill in another one is left to the person.
 if(bill&&upper(bill.currency)===currency){
  const lines=(Array.isArray(bill.charges)?bill.charges as R[]:[]).filter(c=>["POSTED","INVOICED"].includes(upper(c.status)));
  out.f2=code(bill.visitRef)||code(bill.encounterRef);
  if(lines.length){
   const net=(c:R)=>Number(c.netMinor)+Number(c.taxMinor??0);
   const word=(c:R)=>text(c.quantity)+" x "+(text(c.description)||text(c.chargeCode))+" = "+major(net(c),digits);
   const held=(known.claimed??[]).map(x=>({...x,lines:[...x.lines]})),by=new Map<string,string[]>();
   const open=lines.filter(c=>{
    const w=word(c),made=typeof c.createdAt==="number"?c.createdAt:Date.parse(text(c.createdAt)),h=held.find(x=>!(made>x.at)&&x.lines.includes(w));
    if(!h)return true;
    h.lines.splice(h.lines.indexOf(w),1);by.set(h.claim,[...(by.get(h.claim)??[]),w]);
    return false;
   });
   if(open.length){
    out.f4=open.map(word).join("\n").slice(0,2000);
    out.f5=major(open.reduce((s,c)=>s+net(c),0),digits);
   }
   if(by.size){
    const list=(name:string)=>[...by].map(([claim,w])=>name+" "+claim+" ("+w.join("; ")+")").join(", ");
    out[SAID.en]="Not filled in again, already claimed: "+list("claim")+". Write a charge in yourself only if it must be claimed again.";
    out[SAID.fr]="Non repris, déjà demandé : "+list("demande")+". N’écrivez vous-même un acte que s’il doit être demandé de nouveau.";
   }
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
