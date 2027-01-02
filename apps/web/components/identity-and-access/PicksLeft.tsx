"use client";
/** The warning in a form that ends a job or an account: which decisions are left without anybody. It never disables the button. */
import {TriangleAlert} from "lucide-react";
import {useEffect,useState} from "react";
import {picksLeft,type PickKind} from "../../lib/identity-and-access/picks-left";

export function PicksLeft({kind,of,lang}:{kind:PickKind;of:string;lang:"en"|"fr"}){
 const [text,setText]=useState<string|null>(null);
 useEffect(()=>{let on=true;setText(null);void picksLeft(kind,of,lang==="fr").then(x=>{if(on)setText(x);});return()=>{on=false;};},[kind,of,lang]);
 return <div role="status">{text&&<p className="fnote"><TriangleAlert size={16} aria-hidden="true"/> <b>{text}</b></p>}</div>;
}
