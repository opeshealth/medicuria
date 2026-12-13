import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "results-to-release": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("results-to-release");}
export default function ImagingResultsToReleasePage(){return <ImagingPageRoute page="results-to-release"/>;}
