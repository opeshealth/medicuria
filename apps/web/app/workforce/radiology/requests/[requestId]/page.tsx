import {ImagingRequestDetail} from "../../../../../components/record-detail/ImagingRequestDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One imaging request: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Imaging request",fr:"Demande d’imagerie"});}
export default async function ImagingRequestPage({params}:{params:Promise<{requestId:string}>}){
 const id=await guardRecordPage("imagingRequest",(await params).requestId);
 return <ImagingRequestDetail requestId={id}/>;
}
