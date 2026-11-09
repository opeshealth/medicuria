import {cookies} from "next/headers";
import {Landing} from "../components/app-shell/Landing";
import {OPS_COOKIE} from "../lib/operations-auth";
/** Cookie presence only picks the button label: the workspace still verifies the session. */
export default async function Entry(){
 return <Landing signedIn={(await cookies()).has(OPS_COOKIE.token)}/>;
}
