"use client";
import type {ReactNode} from "react";
import {CATALOGUE_REGISTER,DrawnOrClassic} from "../drawn-support/register/DrawnOrClassic";

/**
 * The drawn register (drawing 17) for a transport catalogue screen (M25-S01..S05). The page that mounts the old workbench passes it as
 * children: it shows at ?classic=1, so the dispatch, request and trip steps the drawn forms cannot carry yet stay reachable.
 */
export function TransportRegisterScreen({screenId,children}:{screenId:string;children:ReactNode}){
 const id=CATALOGUE_REGISTER[screenId];
 return id?<DrawnOrClassic id={id}>{children}</DrawnOrClassic>:<>{children}</>;
}
