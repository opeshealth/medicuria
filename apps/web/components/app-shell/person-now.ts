"use client";
/** Tells work in progress whether the same person is still signed in, before it is sent or resumed. Used by the visit note, the vital signs and other
 * long forms. What one person typed must never be saved under another person's name. */
import {csrfHeader} from "../../lib/clinical-bff";
import {askSession} from "./SessionKeeper";
import {oneAtATime} from "./session-keeper.mjs";

/** Changes with every sign-in; empty when nobody is signed in. It says that somebody signed in, never who. */
export const signInMark=()=>csrfHeader()["x-synq-ops-csrf"]??"";
let known:{mark:string;person:string}|null=null;

/**
 * Whether the browser is signed in as this person now. The page may still show the person it was opened for while somebody else has signed in in
 * another tab, so the server is asked once for each sign-in. "ended": nobody is signed in; "unknown": no answer, so nothing may be sent yet.
 */
export async function isStill(person:string|null):Promise<"same"|"other"|"ended"|"unknown">{
 const mark=signInMark();
 if(!mark)return "ended";
 if(!person)return "unknown";
 if(known?.mark!==mark){
  const answer=await oneAtATime(askSession).catch(()=>null);
  if(!answer||signInMark()!==mark)return "unknown";
  if(answer.state==="ended")return "ended";
  if(!answer.person)return "unknown";
  known={mark,person:answer.person};
 }
 return known.person===person?"same":"other";
}
/**
 * For work begun under one sign-in and continued under a later one. "same": go on; "other": forget it; "wait": nobody or no answer, so it stays
 * on the page and nothing is sent.
 */
export async function handsSince(begun:string|null,now:string|null,person:string|null):Promise<"same"|"other"|"wait">{
 // Nothing changed since the work began: the service itself says when nobody is signed in.
 if(begun===now)return "same";
 const who=await isStill(person);
 return who==="same"||who==="other"?who:"wait";
}
