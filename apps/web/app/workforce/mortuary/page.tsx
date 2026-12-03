import {redirect} from "next/navigation";
export const metadata={title:"Mortuary register · Medicuria"};
/** Preserve the existing entry bookmark and continue in the ordinary workspace. */
export default function MortuaryWorkspaceEntry(){redirect("/workforce/clinical/M27-S01");}
