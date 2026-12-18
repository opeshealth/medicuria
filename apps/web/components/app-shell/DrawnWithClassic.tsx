"use client";
/**
 * A drawn page with the working screen it replaces kept under it, for the steps the drawn page does not carry yet.
 * Nothing the old screen did is dropped: it is the same component, mounted after the drawn page.
 */
import type {ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

export function DrawnWithClassic({drawn,children}:{drawn:ReactNode;children:ReactNode}){
 const [lang]=useShellLanguage();
 const fr=lang==="fr";
 return <>
  {drawn}
  <section aria-label={fr?"Formulaires de travail":"Working forms"}>
   <div className="cx-note"><b>{fr?"Autres étapes de cet écran":"Other steps of this screen"}</b><span>{fr?"Les étapes que la page ci-dessus ne porte pas encore restent ici, telles quelles.":"The steps the page above does not carry yet stay here, unchanged."}</span></div>
   {children}
  </section>
 </>;
}
