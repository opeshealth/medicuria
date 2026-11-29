"use client";

import {createContext,useCallback,useContext} from "react";
import {call} from "../../lib/privacy/client";

/** A confirmed expired session retires the entire mounted privacy workspace, including its drafts. */
export const PrivacySessionExpired=createContext<()=>void>(()=>{});

export function usePrivacyRequest(){
 const expire=useContext(PrivacySessionExpired);
 return useCallback(async function request<T>(...args:Parameters<typeof call>){
  const result=await call<T>(...args);
  if(!result.ok&&result.status===401)expire();
  return result;
 },[expire]);
}
