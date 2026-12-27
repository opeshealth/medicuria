/**
 * The rules a blood bank needs before its first bag can be released, prepared together instead of typed one by one in codes.
 * Offered: the storage places the hospital writes; the four infections WHO asks to screen every donation for (HIV, hepatitis B, hepatitis C,
 * syphilis), accepted only when negative; and blood of the patient's own group after an accepted cross-match. All are ticks the hospital can remove.
 * Never offered: a group other than the patient's own, units for a patient whose group is not known, plasma and platelets. The hospital adds those itself.
 * These are proposals: nothing is in force before another authorised person approves (the service refuses the proposer).
 */
export type RuleKind="STORAGE"|"SCREENING"|"COMPATIBILITY";
export type RuleBody=Record<string,string|boolean>;
export type RuleToPropose={kind:RuleKind;body:RuleBody};
export type KnownRule={kind:string;label:string;validUntil?:string|null};
export type KnownProposal={kind:string;action:string;status:string;body:Record<string,unknown>;validUntil?:string|null};
export const FIRST_PRODUCTS=["WHOLE_BLOOD","PACKED_RED_CELLS"] as const;
export const FIRST_TESTS=["HIV","HBSAG","HCV","SYPHILIS"] as const;
export const GROUPS=["O+","O-","A+","A-","B+","B-","AB+","AB-"] as const;
const PLACE=/^[A-Za-z0-9_.:/-]{1,80}$/;

/** The places as written, separated by a comma or a new line; null when one of them cannot be a place code. */
export function placesFrom(text:string):string[]|null{
 const list=[...new Set(text.split(/[,;\n]/).map(x=>x.trim().replace(/\s+/g,"-").toUpperCase()).filter(Boolean))];
 return list.every(x=>PLACE.test(x))?list:null;
}
/** The tests to prepare rules for: every test the hospital requires (setting blood_screening_tests_required), then the ticked ones. Never fewer than the setting. */
export const testsToPrepare=(required:readonly string[],ticked:readonly string[]):string[]=>[...new Set([...required,...ticked])];
/** The label the service gives a rule in force (BloodStore.policies): the only way to recognise it. */
export function ruleLabel(kind:string,x:Record<string,unknown>):string{
 return kind==="STORAGE"?String(x.storageCode):kind==="SCREENING"?`${x.productCode} · ${x.testCode} = ${x.acceptedResultCode}`
  :`${x.productCode} · ${x.recipientGroupCode} ← ${x.unitGroupCode}${x.crossmatchRequired?" · crossmatch "+x.crossmatchAcceptedResult:""}`;
}
/** What is still to propose. A rule in force, waiting, or once decided is the hospital's own and is not proposed again (a rejected or removed one stays so);
 * one whose end date has passed is offered again. */
export function rulesToPropose(chosen:{places:readonly string[];products:readonly string[];tests:readonly string[];ownGroup:boolean},live:readonly KnownRule[],proposals:readonly KnownProposal[],now=Date.now()):RuleToPropose[]{
 const ended=(x:{validUntil?:string|null})=>!!x.validUntil&&Date.parse(x.validUntil)<=now;
 const known=new Set([...live.filter(x=>!ended(x)).map(x=>x.kind+"|"+x.label),...proposals.filter(x=>x.action==="ADD"&&!(x.status==="APPROVED"&&ended(x))).map(x=>x.kind+"|"+ruleLabel(x.kind,x.body))]);
 const all:RuleToPropose[]=[
  ...chosen.places.map(storageCode=>({kind:"STORAGE" as const,body:{storageCode}})),
  ...chosen.products.flatMap(productCode=>chosen.tests.map(testCode=>({kind:"SCREENING" as const,body:{productCode,testCode,acceptedResultCode:"NEGATIVE"}}))),
  ...(chosen.ownGroup?chosen.products.flatMap(productCode=>GROUPS.map(g=>({kind:"COMPATIBILITY" as const,body:{productCode,recipientGroupCode:g,unitGroupCode:g,crossmatchRequired:true,crossmatchAcceptedResult:"COMPATIBLE"}}))):[]),
 ];
 return all.filter(x=>!known.has(x.kind+"|"+ruleLabel(x.kind,x.body)));
}
