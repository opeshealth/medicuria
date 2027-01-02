"use client";
/**
 * The server (processor, memory, disk, certificate, every service asked now) and the links between services, for the drawn Service health page.
 * On a one-hospital installation nothing posts to the health board, so these two panels are what that page can truly show. They are the same
 * parts the Health screen shows; that screen, opened below the drawn page, leaves them out (ServerShownAbove).
 */
import {ServerPanel} from "./ServerPanel";
import {ServiceLinks} from "./ServiceLinks";
import {RlScope} from "./ui";

export function HealthPanels(){return <RlScope><ServerPanel/><ServiceLinks/></RlScope>;}
