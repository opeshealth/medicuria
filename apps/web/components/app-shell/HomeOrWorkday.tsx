"use client";
/**
 * "My shifts and attendance" and "My leave" belong to My work and My workday in the drawings, not under every page of the account.
 * The account's pages are views of one address (?view=...), so the block is shown only without a view or on the workday view.
 */
import {useEffect,useState,type ReactNode} from "react";

export function HomeOrWorkday({children}:{children:ReactNode}){
 const [show,setShow]=useState(false);
 useEffect(()=>{
  const read=()=>{const view=new URLSearchParams(window.location.search).get("view");setShow(!view||view==="workday");};
  read();
  window.addEventListener("medicuria:navigation-change",read);window.addEventListener("popstate",read);
  return()=>{window.removeEventListener("medicuria:navigation-change",read);window.removeEventListener("popstate",read);};
 },[]);
 return show?<>{children}</>:null;
}
