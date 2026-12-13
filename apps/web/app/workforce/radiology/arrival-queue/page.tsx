import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "arrival-queue": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("arrival-queue");}
export default function ImagingArrivalQueuePage(){return <ImagingPageRoute page="arrival-queue"/>;}
