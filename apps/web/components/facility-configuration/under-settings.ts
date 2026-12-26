"use client";
/** What the pages around the settings page tell it, without an import in either direction. */
import {createContext,type MutableRefObject,type ReactNode} from "react";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
/** The sign-in and access settings drawn for the administrators: their sections, whether a registered setting already has its row there, and how one is drawn. Null for other jobs. */
export type DrawnSettings={sections:{id:string;name:readonly [string,string]}[];has:(s:Setting)=>boolean;show:(section:string)=>ReactNode};
export const UnderSettings=createContext<DrawnSettings|null>(null);
/** The settings being changed and not saved yet, by key: the page asks before it moves on. */
export const Unsaved=createContext<MutableRefObject<Set<string>>|null>(null);
