import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "repeat-and-reject": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("repeat-and-reject");}
export default function ImagingRepeatAndRejectPage(){return <ImagingPageRoute page="repeat-and-reject"/>;}
