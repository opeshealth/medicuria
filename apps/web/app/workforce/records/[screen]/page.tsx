import {notFound} from "next/navigation";
import {RecordsScreen} from "../../../../components/records/RecordsScreen";
import {inGroup_21} from "../../../../components/records/routes";

export const dynamic="force-dynamic";
/** Drawing 21, records and corrections: the address segment names the screen; a record is opened with ?record=. */
export default async function Page({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!inGroup_21("/workforce/records/",screen))notFound();
 return <RecordsScreen screen={screen}/>;
}