import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "rooms-and-machines": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("rooms-and-machines");}
export default function ImagingRoomsAndMachinesPage(){return <ImagingPageRoute page="rooms-and-machines"/>;}
