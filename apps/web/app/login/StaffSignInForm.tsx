"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {IdCard,Lock,LogIn} from "lucide-react";

const START="/api/operations/auth/start";
/** Where the staff sign-in service answers behind the web address (deploy/synthetic/e2e/edge-routes.mjs). */
const SERVICE="/staff-signin";

type Words={staffId:string;pin:string;password:string;usePassword:string;usePin:string;signIn:string;working:string;needBoth:string};

/**
 * The staff ID and PIN fields of the drawn sign-in page. The PIN is checked by the staff sign-in service only: this form opens the ordinary
 * sign-in (state, PKCE and the service's own one-time form code), then posts the two fields to the service as its own page would. The browser
 * shows the service's answer, so a refusal, a first sign-in or a lock looks and works as before. Whatever goes wrong before that step, the
 * person is sent to the service's own page. The button works only once the page is ready, so the PIN can never end up in an address.
 */
export function StaffSignInForm({locale,words}:{locale:"en"|"fr";words:Words}){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[method,setMethod]=useState<"PIN"|"PASSWORD">("PIN"),[message,setMessage]=useState<string|null>(null);
 const id=useRef<HTMLInputElement>(null),secret=useRef<HTMLInputElement>(null);
 useEffect(()=>setReady(true),[]);
 // Coming back with the browser's Back button must not leave a spinning, locked form.
 useEffect(()=>{const back=()=>setBusy(false);window.addEventListener("pageshow",back);return()=>window.removeEventListener("pageshow",back)},[]);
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
   at.searchParams.set("lang",locale);
   page=await fetch(at,{credentials:"same-origin",cache:"no-store"});
   const csrf=new DOMParser().parseFromString(await page.text(),"text/html").querySelector<HTMLInputElement>("input[name=csrf]")?.value;
   if(!page.ok||!csrf)throw new Error("no_form");
   const form=document.createElement("form");
   form.method="post";form.action=SERVICE+"/signin";form.hidden=true;
   for(const [name,value] of Object.entries({csrf,staff_id:staffId,method,secret:typed})){
    const field=document.createElement("input");field.type="hidden";field.name=name;field.value=value;form.append(field);
   }
   document.body.append(form);form.submit();form.remove();
  }catch{window.location.assign(START);}
 };
 return <form method="post" onSubmit={submit} noValidate data-staff-sign-in>
  <label htmlFor="login-staff-id">{words.staffId}<span className="gfield">
   <input ref={id} id="login-staff-id" name="staff_id" className="in" type="text" required autoComplete="username" autoCapitalize="characters" spellCheck={false} maxLength={40}
    aria-describedby={message?"login-message":undefined}/><IdCard aria-hidden="true"/></span></label>
  <label htmlFor="login-secret">{method==="PIN"?words.pin:words.password}<span className="gfield">
   <input ref={secret} id="login-secret" name="secret" className="in" type="password" inputMode={method==="PIN"?"numeric":"text"} required autoComplete="current-password" maxLength={256}
    aria-describedby={message?"login-message":undefined}/><Lock aria-hidden="true"/></span></label>
  {message&&<p id="login-message" className="gx-msg" role="alert">{message}</p>}
  <button type="submit" className="sm p" data-login-primary disabled={!ready||busy}><LogIn aria-hidden="true"/>{busy?words.working:words.signIn}</button>
  <button type="button" className="gx-link gx-method" onClick={()=>{setMethod(m=>m==="PIN"?"PASSWORD":"PIN");if(secret.current){secret.current.value="";secret.current.focus();}}}>{method==="PIN"?words.usePassword:words.usePin}</button>
  <noscript><a className="gx-link" href={START}>{words.signIn}</a></noscript>
 </form>;
}
