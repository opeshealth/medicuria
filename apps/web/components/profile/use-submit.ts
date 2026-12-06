"use client";
import {useCallback,useRef,useState} from "react";
import {call,newKey} from "../../lib/hr/client";
import type {Failure,Result} from "../../lib/hr/client";

/** One idempotency key per distinct request body, so a retry after a lost reply cannot write twice. */
export function useSubmit(){
 const key=useRef({body:"",id:""});
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);
 const send=useCallback(async(path:string,body:unknown,done:()=>void)=>{
  const text=path+JSON.stringify(body);
  if(key.current.body!==text)key.current={body:text,id:newKey()};
  setBusy(true);setFailure(null);
  const result:Result<unknown>=await call("POST",path,{body,key:key.current.id});
  setBusy(false);
  if(result.ok){key.current={body:"",id:""};done();}else setFailure(result);
 },[]);
 return {busy,failure,send};
}
