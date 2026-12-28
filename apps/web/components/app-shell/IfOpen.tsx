"use client";
/**
 * A link to a page of another module, left out when the signed-in person is known not to be able to open it: the job has no right there, or the
 * hospital switched the module off. The triage nurse was offered the consultation chart and the bed board, and both only answered with a refusal.
 */
import type {ReactNode} from "react";
import {useMayOpen} from "../../lib/app-shell/link-on";

export function IfOpen({screen,children}:{screen:string;children:ReactNode}){return useMayOpen(screen)?<>{children}</>:null;}
