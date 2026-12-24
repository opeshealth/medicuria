/** One area of human resources. The head of any department gets their own department's page, whatever their job. */
import {areaById} from "../../../../../lib/hr/people/model";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Human resources","Ressources humaines");
export default async function Page({params}:{params:Promise<{area:string}>}){
 const id=(await params).area;
 // The head and the assistant head of any department: one page, whatever their job (the HR service answers for their own department only).
 if(id==="my-department")return renderPeople({kind:"department"});
 if(!areaById(id))notFound();
 return renderPeople({kind:"area",id});
}