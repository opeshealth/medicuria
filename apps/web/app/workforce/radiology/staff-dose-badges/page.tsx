import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "staff-dose-badges": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("staff-dose-badges");}
export default function ImagingStaffDoseBadgesPage(){return <ImagingPageRoute page="staff-dose-badges"/>;}
