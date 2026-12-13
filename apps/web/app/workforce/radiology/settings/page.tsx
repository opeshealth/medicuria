import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "settings": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("settings");}
export default function ImagingSettingsPage(){return <ImagingPageRoute page="settings"/>;}
