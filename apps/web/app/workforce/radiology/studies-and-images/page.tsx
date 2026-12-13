import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "studies-and-images": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("studies-and-images");}
export default function ImagingStudiesAndImagesPage(){return <ImagingPageRoute page="studies-and-images"/>;}
