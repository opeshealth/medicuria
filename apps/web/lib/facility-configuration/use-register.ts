"use client";
/** The whole register of settings (over a megabyte), read once and only when a list of settings or a search opens. The page itself opens with the small index. */
import {useCallback,useEffect,useState} from "react";
import type {Setting} from "./facility-settings";

let reading:Promise<Setting[]>|null=null;
/** One read for the whole visit; a failed one is forgotten, so that trying again asks again. */
const readRegister=():Promise<Setting[]>=>reading??=import("./facility-settings.json").then(m=>m.default as unknown as Setting[]).catch(e=>{reading=null;throw e;});
/** The settings, or null while they are read or when they could not be. `wanted`: something on the page needs them now. */
export function useRegister(wanted:boolean):{list:Setting[]|null;failed:boolean;retry:()=>void}{
 const [list,setList]=useState<Setting[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  if(!wanted||list)return;
  let left=false;
  readRegister().then(all=>{if(!left)setList(all);},()=>{if(!left)setFailed(true);});
  return ()=>{left=true;};
 },[wanted,list,turn]);
 const retry=useCallback(()=>{setFailed(false);setTurn(n=>n+1);},[]);
 return {list,failed,retry};
}
