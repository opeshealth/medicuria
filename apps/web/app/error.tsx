"use client";
import {PageProblem} from "../components/app-shell/PageProblem";

export default function ErrorPage({reset}:{error:Error;reset:()=>void}){
 return <main className="entry"><PageProblem kind="error" reset={reset}/></main>;
}
