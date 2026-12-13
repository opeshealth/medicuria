import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "reporting-queue": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("reporting-queue");}
export default function ImagingReportingQueuePage(){return <ImagingPageRoute page="reporting-queue"/>;}
