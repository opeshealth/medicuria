import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
// A coded bookmark of any specialty screen in the catalogue leads to its plain address; the catalogue is the list.
function registered(screen:string):boolean{
 try{return screenPath(screen).split("/")[2]==="specialties";}catch{return false;}
}
export default async function SpecialtyRoute({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!registered(screen))notFound();
 redirect(screenPath(screen));
}
