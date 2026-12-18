import {BLOOD} from "./connect-blood";
import {INSURANCE} from "./connect-insurance";
import {MORTUARY} from "./connect-mortuary";
import {REFERRALS} from "./connect-referrals";
import {TRANSPORT} from "./connect-transport";
import type {Connectors} from "./types";

/** Every drawn register by its drawing id (see spec16.ts and spec17.ts) with what its service gives. */
export const CONNECTORS:Connectors={...BLOOD,...MORTUARY,...INSURANCE,...REFERRALS,...TRANSPORT};
