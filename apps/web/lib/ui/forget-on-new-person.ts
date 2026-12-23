"use client";
import {useEffect,useRef} from "react";

/**
 * Shared computers: what one person typed stays on the page when their sign-in ends, so nothing has to be typed twice, and it is forgotten when
 * they sign out or somebody else signs in. AppShell and SessionKeeper say when with medicuria:session-reset; the same person signing in again is
 * marked samePerson there, and their text stays.
 */
export const SESSION_RESET="medicuria:session-reset";
export const samePersonReset=(event:Event)=>(event as CustomEvent<{samePerson?:boolean}|null>).detail?.samePerson===true;
export const newPerson=(samePerson=false)=>window.dispatchEvent(new CustomEvent(SESSION_RESET,{detail:{samePerson}}));

/** Runs `forget` when the person signs out or another person signs in; never when the same person signs in again. */
export function useForgetOnNewPerson(forget:()=>void){
 const latest=useRef(forget);latest.current=forget;
 useEffect(()=>{
  const on=(event:Event)=>{if(!samePersonReset(event))latest.current();};
  window.addEventListener(SESSION_RESET,on);
  return()=>window.removeEventListener(SESSION_RESET,on);
 },[]);
}

/** Said beside a form whose saving met an ended sign-in. */
export const SIGN_IN_AGAIN={
 en:"Your sign-in has ended. What you typed is still here, but it is not saved. Sign in again in a new tab, come back to this page and try again.",
 fr:"Votre connexion est terminée. Votre saisie est encore ici, mais elle n’est pas enregistrée. Reconnectez-vous dans un nouvel onglet, revenez sur cette page et réessayez.",
} as const;

/** The page met an ended sign-in: SessionKeeper asks the server at once and says so on every page. */
export const SIGN_IN_ENDED="medicuria:sign-in-ended";
/**
 * An ended sign-in on a page that is already open leaves it open, with everything typed; only a page that never opened shows the sign-in message.
 * Use as setState(stayOpen("ready","signin")).
 */
export function stayOpen<O extends string,E extends string>(open:O,ended:E){
 if(typeof window!=="undefined")window.dispatchEvent(new Event(SIGN_IN_ENDED));
 return <S extends string>(now:S):S|O|E=>(now as string)===open?now:ended;
}
