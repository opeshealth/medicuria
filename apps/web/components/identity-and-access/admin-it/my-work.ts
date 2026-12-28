/**
 * What "My work" of administration and IT counts: the records whose next step this person can really take. Nothing here decides; a step that is
 * only written in the history, or that needs a right the person does not hold, is not their work.
 */
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec.ts";
import {actsFor,canOpen,isDone,isRegister,registersFor,roleForProfile,type RoleKey,type Row} from "../../../lib/identity-and-access/admin-it/model.ts";
import {barred} from "../../../lib/identity-and-access/admin-it/who-decides.ts";
import type {ActDef} from "../../../lib/identity-and-access/admin-it/spec-types.ts";
import {canDecide,changeRequests,requestsWaiting,waitsForPassword,type AccountChange,type StaffAccount} from "../../../lib/identity-and-access/staff-accounts.ts";

/** The parts of the drawing one job does: the IT administrator is its System administrator and its IT engineer. The home's own part comes first. */
export function rolesOf(role:RoleKey,profile?:string|null):RoleKey[]{
 const others=Object.keys(SPEC.screens).map(page=>roleForProfile(profile,page)).filter((r):r is RoleKey=>!!r);
 return [...new Set([role,...others])];
}
/** Every register of those parts, once each, in the order of the menu. */
export const registersOf=(roles:readonly RoleKey[])=>[...new Set(roles.flatMap(registersFor))].filter(isRegister);
const partFor=(roles:readonly RoleKey[],page:string)=>roles.find(r=>canOpen(r,page))??roles[0];

export type Rights={
 /** "register.step": false only when the service said the right is missing. */
 may:(step:string)=>boolean;
 /** What the identity database lets this person do; null while it is not known. */
 authorities:readonly string[]|null;
 /** The signed-in person: nobody decides what they asked for themselves. */
 me:string|null;
};
/** Steps the identity database decides, and the authority it asks for. */
const AUTHORITY:Record<string,string>={"privileges.ok":"PRIV_APPROVE","privileges.no":"PRIV_APPROVE","sessions.free":"ONBOARD","roles.ok":"ONBOARD","roles.no":"ONBOARD"};
/** A decision belongs to a second person, whatever the drawing marks: the services refuse the one who asked. */
const SECOND=new Set(["ok","no"]),SECOND_STEPS=new Set(["templates.send"]);
const ASKED_BY=["proposed_by","requested_by","created_by","createdBy","requestedBy","lastActor"];
const askedBy=(raw:Record<string,unknown>|undefined,me:string|null)=>!!me&&!!raw&&ASKED_BY.some(k=>typeof raw[k]==="string"&&(raw[k] as string).toLowerCase()===me.toLowerCase());

/** The steps this person can take on this record now; an empty list means the record is not their work. */
export function mySteps(page:string,row:Row,raw:Record<string,unknown>|undefined,roles:readonly RoleKey[],wires:Readonly<Record<string,{recordOnly?:boolean}>>|undefined,rights:Rights,
 /** Steps the working form of the page takes: they are this person's work when the right of that form is held. */working?:readonly string[]):ActDef[]{
 if(isDone(row.st))return [];
 return actsFor(SPEC.screens[page],row,partFor(roles,page)).filter(a=>{
  const step=page+"."+a.id,wire=wires?.[a.id],  byForm=!!working?.includes(a.id)&&rights.may("form."+step);
  if(!byForm&&(!wire||wire.recordOnly||!rights.may(step))||barred(row,a.id,rights.me))return false;
  const needs=AUTHORITY[step];
  if(needs&&rights.authorities&&!rights.authorities.includes(needs))return false;
  return !((a.second||SECOND.has(a.id)||SECOND_STEPS.has(step))&&askedBy(raw,rights.me));
 });
}
/**
 * Staff accounts that wait for this person: a request or a change they may approve, or a one-time password to hand over. One line per account, because the
 * same account is on the Accounts and on the Onboarding page and must not be counted twice.
 */
export function accountsForMe(accounts:readonly StaffAccount[],authorities:readonly string[]|null,changes:readonly AccountChange[]=[]):{account:StaffAccount;step:"decide"|"password"}[]{
 const decide=new Set([...requestsWaiting(accounts),...changeRequests(accounts,changes)].filter(canDecide).map(r=>r.account.account_id));
 const hands=!authorities||authorities.includes("ONBOARD");
 return accounts.flatMap((account):{account:StaffAccount;step:"decide"|"password"}[]=>decide.has(account.account_id)?[{account,step:"decide"}]:hands&&waitsForPassword(account)?[{account,step:"password"}]:[]);
}
