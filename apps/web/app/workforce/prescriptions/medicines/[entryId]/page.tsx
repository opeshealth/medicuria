import {MedicineDetail} from "../../../../../components/record-detail/MedicineDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One medicine of the formulary: a readable address under prescriptions; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Medicine",fr:"Médicament"});}
export default async function MedicinePage({params}:{params:Promise<{entryId:string}>}){
 const id=await guardRecordPage("medicine",(await params).entryId);
 return <MedicineDetail entryId={id}/>;
}
