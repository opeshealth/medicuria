/** One human resources list. An unknown list is answered as not found. */
import {LeavingListPage} from "../../../../../components/hr/people/Leaving";
import {loadShellState} from "../../../../../lib/app-shell/load-shell-state";
import {col} from "../../../../../lib/hr/people/model";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Human resources","Ressources humaines");
export default async function Page({params}:{params:Promise<{key:string}>}){
 const key=(await params).key;
 if(key==="leaving")return <LeavingListPage profile={(await loadShellState()).roleProfile??null}/>;
 if(!col(key))notFound();
 return renderPeople({kind:"list",key});
}