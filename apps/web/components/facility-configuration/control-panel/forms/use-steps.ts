"use client";
/** What this reader may do with a setting that two people change: propose, decide, or both. A right that is not known counts as held; the service answers. */
import {useMayChange} from "../../../../lib/app-shell/viewer-access";
import {decideRight,proposeRight} from "../../../../lib/facility-configuration/setting-rights.mjs";
import type {Setting} from "../../../../lib/facility-configuration/facility-settings";

export function useSteps(s:Setting):{proposes:boolean;/** False too when the setting has no separate approver. */decides:boolean}{
 const right=decideRight(s.key,s.permission),proposes=useMayChange(proposeRight(s.permission)),decides=useMayChange(right);
 return {proposes,decides:right!==null&&decides};
}
