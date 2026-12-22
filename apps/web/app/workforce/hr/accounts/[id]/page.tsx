import {notFound} from "next/navigation";
import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Staff account request","Demande de compte");
/** The address in the notification: the reference of one request. Anything that is not a reference is refused before anything renders. */
export default async function Page({params}:{params:Promise<{id:string}>}){
 const id=(await params).id;
 if(!/^[a-f0-9-]{36}$/i.test(id))notFound();
 return renderPeople({kind:"account",id});
}
