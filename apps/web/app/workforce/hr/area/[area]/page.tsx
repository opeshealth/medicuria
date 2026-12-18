import {areaById} from "../../../../../lib/hr/people/model";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Human resources","Ressources humaines");
export default async function Page({params}:{params:Promise<{area:string}>}){
 const id=(await params).area;
 if(!areaById(id))notFound();
 return renderPeople({kind:"area",id});
}