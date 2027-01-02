"use client";
/**
 * The staff sign-in form of /login: staff ID with PIN or password. It opens the ordinary sign-in at /api/operations/auth/start and posts the two
 * fields to the staff sign-in service, which alone checks them. The PIN or password never goes into an address.
 */
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Eye,EyeOff,Grid3x3,IdCard,KeyRound,Lock,LogIn} from "lucide-react";

const START="/api/operations/auth/start";
/** Where the staff sign-in service answers behind the web address (deploy/synthetic/e2e/edge-routes.mjs). */
const SERVICE="/staff-signin";

/** A PIN is 6 to 8 digits and a password has at least 8 characters, so what was typed says which it is, whatever choice is lit. */
export const methodOf=(typed:string,chosen:"PIN"|"PASSWORD"):"PIN"|"PASSWORD"=>/^\d{6,7}$/.test(typed)?"PIN":/\D/.test(typed)?"PASSWORD":chosen;

type Words={staffId:string;pin:string;password:string;signInWith:string;show:string;hide:string;signIn:string;working:string;needBoth:string};

/**
 * The staff ID and PIN of the drawn sign-in page, PIN lit first (owner decision, 22 December 2026); email and password stay possible, and the
 * one-time password of a first sign-in is a password. The PIN is checked by the staff sign-in service only: this form opens the ordinary
 * sign-in (state, PKCE and the service's own one-time form code), then posts the two fields to the service as its own page would. The browser
 * shows the service's answer, so a refusal, a first sign-in or a lock looks and works as before. Whatever goes wrong before that step, the
 * person is sent to the service's own page. The button works only once the page is ready, so the PIN can never end up in an address.
 */
export function StaffSignInForm({locale,words}:{locale:"en"|"fr";words:Words}){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[method,setMethod]=useState<"PIN"|"PASSWORD">("PIN"),[shown,setShown]=useState(false),[message,setMessage]=useState<string|null>(null);
 const id=useRef<HTMLInputElement>(null),secret=useRef<HTMLInputElement>(null);
 useEffect(()=>setReady(true),[]);
 // Coming back with the browser's Back button must not leave a spinning, locked form.
 useEffect(()=>{const back=()=>setBusy(false);window.addEventListener("pageshow",back);return()=>window.removeEventListener("pageshow",back)},[]);
 const choose=(m:"PIN"|"PASSWORD")=>{if(m!==method&&secret.current)secret.current.value="";setMethod(m);secret.current?.focus();};
 const submit=async(event:FormEvent)=>{
  event.preventDefault();
  if(busy)return;
  const staffId=id.current?.value.trim()??"",typed=secret.current?.value??"";
  if(!staffId||!typed){setMessage(words.needBoth);(staffId?secret:id).current?.focus();return;}
  setBusy(true);setMessage(null);
  try{
   let page=await fetch(START,{credentials:"same-origin",cache:"no-store"});
   const at=new URL(page.url);
   if(!page.ok||at.origin!==window.location.origin||at.pathname!==SERVICE+"/start")throw new Error("not_here");
   const read=async()=>new DOMParser().parseFromString(await page.text(),"text/html");
   let opened=await read();
   // The service answered in the browser's language. Only when the person reads the other one is it asked again, so most sign-ins save one request.
   if(opened.documentElement.lang!==locale){
    at.searchParams.set("lang",locale);
    page=await fetch(at,{credentials:"same-origin",cache:"no-store"});
    opened=await read();
   }
   const csrf=opened.querySelector<HTMLInputElement>("input[name=csrf]")?.value;
   if(!page.ok||!csrf)throw new Error("no_form");
   const form=document.createElement("form");
   form.method="post";form.action=SERVICE+"/signin";form.hidden=true;
   for(const [name,value] of Object.entries({csrf,lang:locale,staff_id:staffId,method:methodOf(typed,method),secret:typed})){
    const field=document.createElement("input");field.type="hidden";field.name=name;field.value=value;form.append(field);
   }
   document.body.append(form);form.submit();form.remove();
  }catch{window.location.assign(START);}
 };
 return <form method="post" onSubmit={submit} noValidate data-staff-sign-in>
  <label htmlFor="login-staff-id">{words.staffId}<span className="gfield">
   <input ref={id} id="login-staff-id" name="staff_id" className="in" type="text" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={120}
    aria-describedby={message?"login-message":undefined}/><IdCard aria-hidden="true"/></span></label>
  <div className="gx-choice" role="group" aria-label={words.signInWith}>
   <span aria-hidden="true">{words.signInWith}</span>
   <button type="button" className={"sm "+(method==="PIN"?"p":"alt")} aria-pressed={method==="PIN"} onClick={()=>choose("PIN")}><Grid3x3 aria-hidden="true"/>{words.pin}</button>
   <button type="button" className={"sm "+(method==="PASSWORD"?"p":"alt")} aria-pressed={method==="PASSWORD"} onClick={()=>choose("PASSWORD")}><KeyRound aria-hidden="true"/>{words.password}</button>
  </div>
  <label htmlFor="login-secret">{method==="PIN"?words.pin:words.password}<span className="gfield">
   <input ref={secret} id="login-secret" name="secret" className="in" type={shown?"text":"password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode={method==="PIN"?"numeric":"text"} required autoComplete="current-password" maxLength={256}
    aria-describedby={message?"login-message":undefined}/><Lock aria-hidden="true"/></span></label>
  <button type="button" className="gx-link gx-show" aria-pressed={shown} onClick={()=>setShown(v=>!v)}>{shown?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}{shown?words.hide:words.show}</button>
  {message&&<p id="login-message" className="gx-msg" role="alert">{message}</p>}
  <button type="submit" className="sm p" data-login-primary disabled={!ready||busy}><LogIn aria-hidden="true"/>{busy?words.working:words.signIn}</button>
  <noscript><a className="gx-link" href={START}>{words.signIn}</a></noscript>
 </form>;
}
