import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "critical-findings": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("critical-findings");}
export default function ImagingCriticalFindingsPage(){return <ImagingPageRoute page="critical-findings"/>;}
