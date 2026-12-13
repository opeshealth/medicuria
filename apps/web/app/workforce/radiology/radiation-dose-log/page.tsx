import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "radiation-dose-log": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("radiation-dose-log");}
export default function ImagingRadiationDoseLogPage(){return <ImagingPageRoute page="radiation-dose-log"/>;}
