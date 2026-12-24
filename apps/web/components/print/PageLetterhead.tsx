"use client";
import {useEffect,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PrintFooter,PrintLetterhead,usePrintLetterhead} from "./Letterhead";
import {installPagePrintReleases} from "./print-release";
import {readPrintBrandingNow} from "./print-branding";
import {PAGE_PRINT_CSS} from "./page-print-css";

/**
 * Drawing 0 (0-letterhead.html) on every page printed with the browser's own print (window.print()) that does not build its own paper.
 * Hidden on screen. In print it puts the hospital letterhead above the page and the footer below it, unless the page already holds a
 * lettered document (.mc-lh-paper), so no document gets two letterheads. Identity comes from the hospital profile; nothing is invented.
 */
const CSS="@media screen{.mc-auto-lh{display:none!important}}@media print{.mc-auto-lh{display:block}body:has(.mc-lh-paper) .mc-auto-lh,body:has([data-m28-print]) .mc-auto-lh{display:none!important}.mc-auto-lh-foot{margin-top:18px;break-inside:avoid}}";

/** part "head" goes before the page content, "foot" after it. */
export function PageLetterhead({part}:{part:"head"|"foot"}){
 const [lang]=useShellLanguage();const l=lang==="fr"?"fr":"en";
 // Both parts are on every page and hidden: the branding is read when a print starts (printWithRelease; the browser menu in beforeprint below).
 const model=usePrintLetterhead(l,false);
 const [at,setAt]=useState<string|null>(null);
 // The page's own print buttons record a print release first, so this footer shows a copy number (print-release.ts).
 useEffect(()=>{installPagePrintReleases();},[]);
 useEffect(()=>{const on=()=>{readPrintBrandingNow();setAt(new Date().toISOString());};window.addEventListener("beforeprint",on);return()=>window.removeEventListener("beforeprint",on);},[]);
 return part==="head"?<>
  <style data-page-letterhead="">{CSS+PAGE_PRINT_CSS}</style>
  <div className="mc-auto-lh mc-lh" aria-hidden="true" data-print-letterhead="head"><PrintLetterhead model={model} lang={l}/></div>
 </>:<div className="mc-auto-lh mc-auto-lh-foot mc-lh" aria-hidden="true" data-print-letterhead="foot"><PrintFooter model={model} lang={l} printedAt={at}/></div>;
}
