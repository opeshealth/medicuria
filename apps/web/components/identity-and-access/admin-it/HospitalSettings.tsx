"use client";
/** Settings of the administrators: the sections drawn in 15-administration-it.html on top, and below them every other hospital setting, with all its forms, on the same page. */
import type {ReactNode} from "react";
import {UnderSettings} from "../../facility-configuration/under-settings";
import type {RoleKey} from "../../../lib/identity-and-access/admin-it/model";
import {SettingsPage} from "./Pages";
import css from "./admin-it.module.css";

export function HospitalSettings({role,children}:{role:RoleKey;children:ReactNode}){
 return <><SettingsPage role={role}/><div className={css.moreSettings}><UnderSettings.Provider value>{children}</UnderSettings.Provider></div></>;
}
