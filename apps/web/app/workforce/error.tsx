"use client";
import {PageProblem} from "../../components/app-shell/PageProblem";

/** Rendered inside the workforce shell, which already provides the main landmark and navigation. */
export default function WorkforceError({reset}:{error:Error;reset:()=>void}){
 return <PageProblem kind="error" home="/workforce" reset={reset}/>;
}
