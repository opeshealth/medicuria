import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "My imaging results" of the ordering doctor: a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("my-imaging-results");}
export default function ImagingMyResultsPage(){return <ImagingPageRoute page="my-imaging-results"/>;}
