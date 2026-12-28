"use client";
/** Settings of the administrators: one page for every hospital setting. The sections drawn in 15-administration-it.html (sign-in, access, backup, language)
 * are categories of it like the others; the page itself is facility-configuration/SettingsArea.tsx. */
import {useMemo,type ReactNode} from "react";
import {UnderSettings,type DrawnSettings} from "../../facility-configuration/under-settings";
import type {RoleKey} from "../../../lib/identity-and-access/admin-it/model";
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec";
import {MODULE_ROWS} from "../../../lib/identity-and-access/admin-it/module-rows.mjs";
import type {Setting} from "../../../lib/facility-configuration/facility-settings";
import index from "../../../lib/facility-configuration/settings-index.json";
import {SettingsPage} from "./Pages";

const ROWS=[...SPEC.settings.flatMap(x=>x.rows.map(r=>r.k)),"drv"];
/** Kept by staff sign-in under a drawn key, or by the service of a drawn backup or offline row. drv is a row added after the drawing (settings-words.ts). */
const drawnRow=(s:Setting)=>s.web.read==="/api/identity-and-access/workforce/settings"?ROWS.includes((s.web.valuePath??"").replace("values.","")):
 Object.entries(MODULE_ROWS).some(([k,x])=>ROWS.includes(k)&&s.web.module?.base===x.base&&s.web.module.key===x.key);

/** The registered setting behind each drawn row, so that the row carries the same mark as every other setting of the page (data-setting-key). */
const KEY_OF:Record<string,string>=Object.fromEntries((index as unknown as Setting[]).filter(drawnRow).map(s=>[s.web.module?
 Object.entries(MODULE_ROWS).find(([,x])=>x.base===s.web.module!.base&&x.key===s.web.module!.key)![0]:(s.web.valuePath??"").replace("values.",""),s.key]));

export function HospitalSettings({role,children}:{role:RoleKey;children:ReactNode}){
 const drawn=useMemo<DrawnSettings>(()=>({sections:SPEC.settings.map(x=>({id:x.id,name:x.name})),has:drawnRow,
  show:section=><SettingsPage key={section} role={role} only={section} keyOf={KEY_OF}/>}),[role]);
 return <UnderSettings.Provider value={drawn}>{children}</UnderSettings.Provider>;
}
