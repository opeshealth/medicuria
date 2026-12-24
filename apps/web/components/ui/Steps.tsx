"use client";
/** Forms and buttons that change something, left out for a person who may only look at that part of the hospital: the service would refuse each one. */
import type {ReactNode} from "react";
import {useLooksOnly,type ActsName} from "../../lib/app-shell/viewer-access";

export function Steps({of,children}:{of:ActsName;children:ReactNode}){return useLooksOnly(of)?null:<>{children}</>;}
