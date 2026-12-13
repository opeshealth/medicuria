import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "contrast-and-consumables": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("contrast-and-consumables");}
export default function ImagingContrastAndConsumablesPage(){return <ImagingPageRoute page="contrast-and-consumables"/>;}
