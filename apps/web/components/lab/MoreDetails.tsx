"use client";
/**
 * The optional fields of a form, folded away so that a routine record shows only what is needed (owner rule "one press").
 * Nothing is lost: one press opens them. `show` opens them by itself when one of them needs a correction, so an error is never hidden.
 */
import {useEffect,useState,type ReactNode} from "react";
import {ChevronDown} from "lucide-react";
import css from "./MoreDetails.module.css";

export function MoreDetails({lang,show=false,label,className,children}:{lang:"en"|"fr";show?:boolean;label?:string;className?:string;children:ReactNode}){
 const [open,setOpen]=useState(show);
 useEffect(()=>{if(show)setOpen(true);},[show]);
 return <details className={[css.more,className].filter(Boolean).join(" ")} open={open} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open);}}>
  <summary><ChevronDown aria-hidden="true"/>{label??(lang==="fr"?"Plus de détails":"More details")}</summary>
  {children}
 </details>;
}
