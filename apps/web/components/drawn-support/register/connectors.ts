/** Joins each drawn register (drawings 16 and 17) to the service that keeps its records, for the register engine (RegisterApp.tsx, RegisterPages.tsx).
 * Never add made-up rows here: a register shows only what its service gives. */
import {BLOOD} from "./connect-blood";
import {INSURANCE} from "./connect-insurance";
import {MORTUARY} from "./connect-mortuary";
import {REFERRALS} from "./connect-referrals";
import {TRANSPORT} from "./connect-transport";
import type {Connectors} from "./types";

/** Every drawn register by its drawing id (see spec16.ts and spec17.ts) with what its service gives. */
export const CONNECTORS:Connectors={...BLOOD,...MORTUARY,...INSURANCE,...REFERRALS,...TRANSPORT};
