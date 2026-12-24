/** Address of one notice. */
import {screenPath} from "./app-shell/workforce-routes.mjs";

export const notificationHref=(id:string)=>screenPath("M37-S02")+"?notification="+encodeURIComponent(id);
