"use client";
/**
 * A drawn page and the earlier working screen it replaced, one at a time (as on the programme pages): never one page inside the other.
 * The earlier screen keeps every step it had and opens with ?view=detailed, by the one link under the drawn page.
 */
import type {ReactNode} from "react";
import Link from "next/link";
import {ArrowLeft,ListChecks} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

/** detailedHref: on the drawn page, the way to the earlier screen. backHref: on the earlier screen, the way back. */
export function DrawnWithDetailed({children,detailedHref,backHref}:{children:ReactNode;detailedHref?:string;backHref?:string}){
 const [lang]=useShellLanguage();
 const fr=lang==="fr";
 return <>
  {backHref&&<p><Link className="button-secondary" href={backHref}><ArrowLeft className="icon-md" aria-hidden="true"/><span>{fr?"Retour à la liste":"Back to the list"}</span></Link></p>}
  {children}
  {detailedHref&&<p><Link className="button-secondary" href={detailedHref}><ListChecks className="icon-md" aria-hidden="true"/><span>{fr?"Vue de travail détaillée":"Detailed working view"}</span></Link></p>}
 </>;
}
