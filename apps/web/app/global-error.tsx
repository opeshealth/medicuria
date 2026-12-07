"use client";
import {DisplayLanguageProvider} from "../components/app-shell/DisplayLanguageProvider";
import {PageProblem} from "../components/app-shell/PageProblem";
import "./globals.css";

/** Replaces the root layout when the layout itself fails, so it renders its own document. */
export default function GlobalErrorPage({reset}:{error:Error;reset:()=>void}){
 return <html lang="en"><body><DisplayLanguageProvider language="en"><main className="entry"><PageProblem kind="error" reset={reset}/></main></DisplayLanguageProvider></body></html>;
}
