import {cookies} from "next/headers";
import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {NotDrawnYet} from "../../components/app-shell/NotDrawnYet";
import {requireStaff} from "../../lib/app-shell/require-staff";
import {isDrawnProfile} from "../../lib/app-shell/drawn-scope.mjs";
import {ROLE_HINT_COOKIE,roleHintArea} from "../../lib/app-shell/workforce-routes.mjs";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access.
 * A job the owner has not drawn has no screens (owner order, 13 and 14 December 2026): it sees only the "not drawn yet" page. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 const [state,jar]=await Promise.all([requireStaff(),cookies()]);
 if(state.signedIn&&!isDrawnProfile(state.roleProfile))return <NotDrawnYet/>;
 // The role menu shown since this sign-in, so a page opened directly gets the same sidebar as the role home. It grants nothing.
 const roleHint=roleHintArea(jar.get(ROLE_HINT_COOKIE)?.value,state.sessionTag);
 return <AppShell shell="workforce" state={state} roleHint={roleHint}><ShellControls>{children}</ShellControls></AppShell>;
}
