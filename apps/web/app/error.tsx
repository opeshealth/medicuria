"use client";
/** Shown when a public page fails: plain words and a way to try again, never the error itself. */
import {PageProblem} from "../components/app-shell/PageProblem";

export default function ErrorPage({error,reset}:{error:Error;reset:()=>void}){
 return <main className="entry"><PageProblem kind="error" error={error} reset={reset}/></main>;
}
