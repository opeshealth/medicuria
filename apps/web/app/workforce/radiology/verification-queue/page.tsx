import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "verification-queue": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("verification-queue");}
export default function ImagingVerificationQueuePage(){return <ImagingPageRoute page="verification-queue"/>;}
