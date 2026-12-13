import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "scanning-queue": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("scanning-queue");}
export default function ImagingScanningQueuePage(){return <ImagingPageRoute page="scanning-queue"/>;}
