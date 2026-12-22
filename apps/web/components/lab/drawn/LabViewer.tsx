"use client";
/**
 * Who looks at the laboratory's drawn pages. The laboratory (R15) sees the drawing alone. Everybody else who may open the laboratory work area
 * (doctors, midwives, the ward, the administrator of the laboratory settings) gets the same pages plus the ways on from an order: the order's
 * record page, the hospital forms and the next clinical step for the same patient. These are links only: the laboratory service and each
 * receiving page still decide who may do what.
 */
import {createContext,useContext,type ReactNode} from "react";
import type {LabViewer} from "../lab-drawn-route";

const LAB_ONLY:LabViewer={office:false,next:[]};
const ViewerContext=createContext<LabViewer>(LAB_ONLY);
export function useLabViewer():LabViewer{return useContext(ViewerContext);}
export function LabViewerScope({viewer,children}:{viewer:LabViewer;children:ReactNode}){return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;}
