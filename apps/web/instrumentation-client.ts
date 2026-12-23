/** Runs in the browser before the router starts. Keeps the long internal numbers of records out of the address bar (lib/patient-context/plain-address.ts). */
import {installPlainAddress} from "./lib/patient-context/plain-address";

installPlainAddress();
