import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 return <AppShell shell="workforce" state={await loadShellState()}><ShellControls>{children}</ShellControls></AppShell>;
}
