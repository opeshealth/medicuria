"use client";
import {PageProblem} from "../components/app-shell/PageProblem";
import "./globals.css";

/** Replaces the root layout when the layout itself fails, so it renders its own document. */
export default function GlobalErrorPage({reset}:{error:Error;reset:()=>void}){
 return <html lang="en"><body><main className="entry"><PageProblem kind="error" reset={reset}/></main></body></html>;
}
