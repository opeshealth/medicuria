import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";

/** /workforce/transport had no page and fell into the error screen (visual pass 18 Dec); it opens the dispatch board, as /workforce/insurance opens its first screen. */
export default function TransportHome(){redirect(screenPath("M25-S01"));}
