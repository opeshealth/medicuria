"use client";
/**
 * Electronic signatures on documents (M31): sign, revoke, list the signatures, and the signing keys. The clinical service makes and checks every
 * signature; no key ever reaches the browser.
 */
import {Ban,Check,KeyRound,X} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "../../app/workforce/operations/operations.module.css";
import {KEY_REASONS,SIGNATURE_REASONS,STRINGS,refusal,say} from "../../lib/signing/strings";
import type {SignatureRow,SignerKey} from "../../lib/signing/strings";
import {Commands,SigningError,clinical,operations} from "../../lib/signing/client";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {readStaffNames} from "../../lib/hr/staff-names";
import actions from "../shared-pickers/actions.module.css";
import {Field,InFrontDisclosure} from "../dashboards/kit";

/** Runs one signing action under a command id that is kept until it is confirmed. */
export function useSigning(){
 const [locale]=useShellLanguage();
 const t=STRINGS[locale];
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const commands=useRef(new Commands());
 /** Runs one command; a 4xx answer is final, anything else keeps the command id for the repeat. */
 const run=async(key:string,work:(commandId:string)=>Promise<unknown>,done:string):Promise<boolean>=>{
  setBusy(true);setNotice("");
  try{await work(commands.current.id(key));commands.current.answered();setNotice(done);return true;}
  catch(e){
   const status=e instanceof SigningError?e.status:0;
   if(status>=400&&status<500){commands.current.answered();setNotice(t.failed+refusal(t,(e as Error).message));}
   else setNotice(t[(e as Error).message]?t.failed+t[(e as Error).message]:t.uncertain);
   return false;
  }finally{setBusy(false);}
 };
 return {locale,t,busy,notice,setNotice,run};
}
/** Staff names. A refused or failed read leaves the short reference; a job without the right does not ask for the practitioner register. */
export function useStaffNames(){
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{let live=true;void (async()=>{
  // Every member of staff may read the names; the practitioner register, for the jobs that read it, has the last word.
  const named=await readStaffNames();
  if(live)setNames(n=>({...Object.fromEntries(named.map(p=>[p.userRef,p.displayName])),...n}));
  if(!mayRead("staffNames"))return;
  try{const r=await clinical<{practitioners?:{practitionerId:string;displayName:string}[]}>("practitioners/all");
   if(live)setNames(n=>({...n,...Object.fromEntries((r.practitioners??[]).map(p=>[p.practitionerId,p.displayName]))}));}catch{/* short references stay */}
 })();return()=>{live=false;};},[]);
 return useCallback((id:string)=>names[id]??id.slice(0,8),[names]);
}
const stamp=(v:string|null,_locale:string)=>v?showTime(v):"—";
/** One-way revocation in a dialog in front of the page, so that it is never a single click. */
export function Revoke({t,reasons,busy,onRevoke}:{t:Record<string,string>;reasons:readonly string[];busy:boolean;onRevoke:(reason:string)=>void}){
 const [reason,setReason]=useState("");
 const [locale]=useShellLanguage();
 return <InFrontDisclosure label={t.revoke} icon={Ban} title={t.revoke} size="simple" lang={locale==="fr"?"fr":"en"} busy={busy} dirty={reason!==""}>
  <Field label={t.reasonLabel} lang={locale}><select value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}><option value="">{t.choose}</option>
   {reasons.map(r=><option key={r} value={r}>{say(t,r)}</option>)}</select></Field>
  <button type="button" className={actions.secondary} disabled={busy||!reason} onClick={()=>onRevoke(reason)}><Ban aria-hidden="true"/>{t.confirmRevoke}</button></InFrontDisclosure>;
}
/** Verified again by the server at every read; the evidence lets anyone repeat the check elsewhere. */
/** reasons: the facility's own list from the server; the built-in list only until it arrives. */
export function SignatureTable({rows,onRevoked,reasons=SIGNATURE_REASONS}:{rows:SignatureRow[];onRevoked:()=>void;reasons?:readonly string[]}){
 const {locale,t,busy,notice,run}=useSigning();
 const who=useStaffNames();
 const revoke=async(id:string,reasonCode:string)=>{
  if(await run("signature"+id+reasonCode,commandId=>operations("M31/signatures/"+id+"/revocation",{reasonCode,commandId}),t.revoked))onRevoked();
 };
 return <section aria-labelledby="native-signatures"><h3 id="native-signatures">{t.signatures}</h3>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {rows.length===0?<p>{t.noSignatures}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t.signatures} tabIndex={0}>
   <table className={styles.opsTable}><thead><tr><th scope="col">{t.version}</th><th scope="col">{t.role}</th><th scope="col">{t.status}</th><th scope="col">{t.signer}</th><th scope="col">{t.privilege}</th><th scope="col">{t.signedAt}</th><th scope="col">{t.action}</th></tr></thead>
    <tbody>{rows.map(s=><tr key={s.signatureId}><td>{s.version}</td><td>{say(t,s.role)}</td><td>{say(t,s.status)}{s.revokeReason?" ("+say(t,s.revokeReason)+")":""}</td>
     <td style={{overflowWrap:"anywhere"}}>{who(s.signerId)}</td><td>{s.privilege}</td><td>{stamp(s.signedAt,locale)}</td>
     <td><details><summary>{t.evidence}</summary><p>{t.evidenceHelp}</p><dl style={{overflowWrap:"anywhere"}}><dt>{t.payload}</dt><dd><pre style={{whiteSpace:"pre-wrap"}}>{s.payload}</pre></dd>
       <dt>{t.signature}</dt><dd>{s.signature}</dd><dt>{t.publicKey}</dt><dd>{s.publicKey}</dd></dl></details>
      {s.canRevoke&&<Revoke t={t} reasons={reasons} busy={busy} onRevoke={r=>void revoke(s.signatureId,r)}/>}</td></tr>)}</tbody></table></div>}
 </section>;
}
/** Request, activation by a second person and revocation of signing keys. Hidden while the account holds no signing permission. */
export function SignerKeys(){
 const {locale,t,busy,notice,run}=useSigning();
 const [data,setData]=useState<{configured:boolean;canDecide:boolean;revocationReasons?:string[];keyDaysMax?:number;credentials:SignerKey[]}|null>(null);
 const [typed,setDays]=useState<string|null>(null);
 const who=useStaffNames();
 const load=useCallback(async()=>{
  try{const d=await operations<{configured:boolean;canDecide:boolean;credentials:SignerKey[]}>("M31/signer-credentials");setData(Array.isArray(d.credentials)?d:null);}catch{setData(null);}
 },[]);
 useEffect(()=>{void load();},[load]);
 if(!data)return null;
 const act=async(key:string,path:string,body:Record<string,unknown>)=>{await run(key+JSON.stringify(body),commandId=>operations("M31/signer-credentials"+path,{...body,commandId}),t.done);await load();};
 // The longest validity is the hospital's own setting (m31.keyDaysMax); it is also the first value offered.
 const most=data.keyDaysMax??365,days=typed??String(most);
 const valid=/^[0-9]{1,4}$/.test(days)&&+days>=1&&+days<=most;
 return <section className={styles.opsPanel} aria-labelledby="signer-keys" lang={locale}><h2 id="signer-keys">{t.keys}</h2>
  <p>{data.configured?t.keysIntro:t.notConfigured}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {data.credentials.length===0?<p>{t.noKeys}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t.keys} tabIndex={0}>
   <table className={styles.opsTable}><thead><tr><th scope="col">{t.signer}</th><th scope="col">{t.status}</th><th scope="col">{t.requested}</th><th scope="col">{t.validUntil}</th><th scope="col">{t.action}</th></tr></thead>
    <tbody>{data.credentials.map(k=><tr key={k.credentialId}><td style={{overflowWrap:"anywhere"}}>{k.mine?t.mine:who(k.signerId)}</td><td>{say(t,k.status)}{k.revokeReason?" ("+say(t,k.revokeReason)+")":""}</td>
     <td>{stamp(k.requestedAt,locale)}</td><td>{stamp(k.validUntil,locale)}</td><td>
      {data.canDecide&&!k.mine&&k.status==="REQUESTED"&&<><Field label={t.days} lang={locale}><input type="number" min={1} max={most} value={days} onChange={e=>setDays(e.target.value)}/></Field>
       <button type="button" disabled={busy||!valid} onClick={()=>void act("a","/"+k.credentialId+"/decision",{approve:true,validDays:+days})}><Check aria-hidden="true"/>{t.activate}</button>
       <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void act("r","/"+k.credentialId+"/decision",{approve:false})}><X aria-hidden="true"/>{t.reject}</button></>}
      {(k.mine||data.canDecide)&&k.status==="ACTIVE"&&<Revoke t={t} reasons={data.revocationReasons??KEY_REASONS} busy={busy} onRevoke={r=>void act("v","/"+k.credentialId+"/revocation",{reasonCode:r})}/>}</td></tr>)}</tbody></table></div>}
  {data.configured&&!data.credentials.some(k=>k.mine&&["REQUESTED","ACTIVE"].includes(k.status))&&<button type="button" disabled={busy} onClick={()=>void act("k","",{})}><KeyRound aria-hidden="true"/>{t.requestKey}</button>}
 </section>;
}
