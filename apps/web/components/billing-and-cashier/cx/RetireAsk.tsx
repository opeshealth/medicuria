"use client";
/**
 * Retire, asked before it is done: the first press says what happens, the second one does it. Used by every list of Billing setup, where one press
 * by mistake took a way to pay, an account or an automatic charge out of use. Nothing is deleted.
 */
import {useState} from "react";
import {Archive} from "./icons";
import {Actions} from "./Kit";
import {useW} from "./words";
export function RetireAsk({closed,run}:{/** Why the button is closed, if it is. */closed?:string;run:()=>Promise<unknown>}){
 const w=useW();const [open,setOpen]=useState<string|null>(null);
 return <Actions items={[{id:"retire",label:w("Retire"),icon:<Archive aria-hidden="true"/>,disabled:closed,
  form:{title:w("Retire"),ok:w("Retire"),info:w("It is not used any more from now on. It stays in the list as Retired."),fields:[],run:async()=>{await run();return "";}}}]}
  open={open} setOpen={setOpen} onDone={()=>undefined}/>;
}
