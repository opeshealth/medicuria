import {redirect} from "next/navigation";
export const metadata={title:"Operations modules · SYNQORIA"};
/** Preserve the existing entry bookmark and continue in the ordinary workspace. */
export default function OperationsWorkspaceEntry(){redirect("/workforce");}
