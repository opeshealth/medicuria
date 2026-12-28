"use client";
/** The people on the lines of an audit list, read once per set of lines (lib/audit/actor-names). Null while they are being read. */
import {useEffect,useState} from "react";
import {readActorNames} from "../../lib/audit/actor-names";
import type {ActorNames} from "../../lib/audit/actor-line";

export function useActorNames(refs:readonly unknown[]):ActorNames|null{
 const key=[...new Set(refs.flatMap(r=>typeof r==="string"&&r?[r.toLowerCase()]:[]))].sort().join(",");
 const [names,setNames]=useState<ActorNames|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  void readActorNames(key?key.split(","):[],c.signal).then(n=>{if(!c.signal.aborted)setNames(n);});
  return()=>c.abort();
 },[key]);
 return names;
}
