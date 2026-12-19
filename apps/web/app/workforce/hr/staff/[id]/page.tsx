import {notFound} from "next/navigation";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Staff file","Dossier du personnel");
/** A staff file is addressed by the staff reference only; anything that is not letters, digits and hyphens is refused before anything renders. */
export default async function Page({params}:{params:Promise<{id:string}>}){
 const id=(await params).id;
 if(!/^[A-Za-z0-9-]{1,64}$/.test(id))notFound();
 return renderPeople({kind:"file",id});
}
