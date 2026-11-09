import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {OPS_COOKIE} from "../lib/operations-auth";
/** Cookie presence only picks the destination: the workspace still verifies the session. */
export default async function Entry(){
 redirect((await cookies()).has(OPS_COOKIE.token)?"/workforce":"/login");
}
