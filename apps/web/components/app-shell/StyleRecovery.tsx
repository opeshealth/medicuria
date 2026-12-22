"use client";
import {useEffect} from "react";
import {watchStyles} from "../../lib/style-recovery.mjs";
/** Shows nothing: asks again for a style file whose download was cut. */
export function StyleRecovery(){useEffect(()=>watchStyles(document,window),[]);return null;}
