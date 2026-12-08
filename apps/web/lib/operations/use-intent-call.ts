"use client";
import {useMemo,useRef} from "react";
import {intentCall,type Call} from "./intent-call.mjs";
/** The panel's `call`, sending one command id per user intent (see intent-call.mjs). */
export function useIntentCall<C extends Call>(call:C):C{
 const store=useRef(new Map<string,string>());
 return useMemo(()=>intentCall(call,store.current),[call]);
}
