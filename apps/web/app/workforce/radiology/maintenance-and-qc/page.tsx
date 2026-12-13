import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "maintenance-and-qc": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("maintenance-and-qc");}
export default function ImagingMaintenanceAndQcPage(){return <ImagingPageRoute page="maintenance-and-qc"/>;}
