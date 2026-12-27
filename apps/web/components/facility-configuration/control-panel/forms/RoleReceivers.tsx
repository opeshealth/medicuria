"use client";
/** Which team receives the messages sent to a role, and who is told when it does not answer: the form of the notifications page. */
import {api} from "../../../notifications/NotificationWorkbench";
import {RoleRoutes} from "../../../notifications/RoleRoutes";
import type {FormProps} from "./governed";

export const RoleReceivers=({locale,onSaved}:FormProps)=><RoleRoutes api={api} lang={locale} onSaved={onSaved}/>;
