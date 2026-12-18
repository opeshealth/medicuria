import {col} from "../../../../../lib/hr/people/model";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Human resources","Ressources humaines");
export default async function Page({params}:{params:Promise<{key:string}>}){
 const key=(await params).key;
 if(!col(key))notFound();
 return renderPeople({kind:"list",key});
}