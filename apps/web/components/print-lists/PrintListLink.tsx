"use client";
/** The "Print" button of a page that shows a list: opens that list on the letterhead. className is the page's own button class, so each drawing keeps its look. */
import Link from "next/link";
import {Printer} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
export function PrintListLink({list,className="button-secondary",label,query}:{/** The list's id in the registry. */list:string;/** Choices of this page the list takes over (its `carries`). */query?:Record<string,string>;className?:string;label?:[string,string]}){
 const [shell]=useShellLanguage(),i=shell==="fr"?1:0;
 return <Link prefetch={false} className={className} href={"/workforce/print-lists/"+list+(query&&Object.keys(query).length?"?"+new URLSearchParams(query):"")} data-print-list-link={list}><Printer aria-hidden="true"/><span>{(label??["Print list","Imprimer la liste"])[i]}</span></Link>;
}
