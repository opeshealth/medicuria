import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 return <AppShell shell="workforce" state={await requireStaff()}><ShellControls>{children}</ShellControls></AppShell>;
}
