/** One record of a human resources list. An unknown list is answered as not found. */
import {LeavingCasePage} from "../../../../../../components/hr/people/Leaving";
import {loadShellState} from "../../../../../../lib/app-shell/load-shell-state";
import {col} from "../../../../../../lib/hr/people/model";
import {hrTitle,renderPeople} from "../../../../../../lib/hr/people/page";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Human resources","Ressources humaines");
export default async function Page({params}:{params:Promise<{key:string;id:string}>}){
 const {key,id}=await params;
 if(key==="leaving")return <LeavingCasePage profile={(await loadShellState()).roleProfile??null} id={decodeURIComponent(id)}/>;
 if(!col(key))notFound();
 return renderPeople({kind:"record",key,id:decodeURIComponent(id)});
}