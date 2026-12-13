import {ImagingPageRoute} from "../../../../../components/imaging-drawn/ImagingPageRoute";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One imaging order, drawn (8-imaging.html order record): the reference is checked before anything is read; the record opens over the request queue. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Imaging request",fr:"Demande d’imagerie"});}
export default async function ImagingRequestPage({params}:{params:Promise<{requestId:string}>}){
 const id=await guardRecordPage("imagingRequest",(await params).requestId);
 return <ImagingPageRoute page="request-queue" order={id}/>;
}
