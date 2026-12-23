"use client";

import {createContext,useCallback,useContext} from "react";
import {call} from "../../lib/privacy/client";

/** Told of every answer: an ended sign-in retires a workspace that never opened; an open one stays, with its drafts, for the same person. */
export const PrivacySessionExpired=createContext<(ended?:boolean)=>void>(()=>{});

export function usePrivacyRequest(){
 const expire=useContext(PrivacySessionExpired);
 return useCallback(async function request<T>(...args:Parameters<typeof call>){
  const result=await call<T>(...args);
  if(result.ok)expire(false);else if(result.status===401)expire();
  return result;
 },[expire]);
}
