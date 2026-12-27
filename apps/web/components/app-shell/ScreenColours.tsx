"use client";
/** The colours the hospital picked, on every signed-in screen: the one stored value that also colours the papers. `printing` is what the server read for this
 * page (lib/app-shell/hospital-profile.ts), so the first picture has the right colours; a save in the control panel shows at once, and a page that stays
 * open reads them again every few minutes. Only colours change here: no word, sign or warning. */
import {useLayoutEffect,useMemo,useRef,useSyncExternalStore} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {readPrintBranding} from "../print/print-branding";
import {printSettings,printSettingsKnown,printSettingsOf,subscribePrintSettings,takePrintSettings} from "../print/print-settings";
import {screenCss} from "../print/screen-colours";

// Software timing, not a hospital choice: as the hospital's name and formats (FacilitySeedProvider.tsx).
const FOLLOW_MS=5*60_000;
export function ScreenColours({printing}:{printing:Record<string,unknown>|null}){
 const sent=useMemo(()=>printSettingsOf(printing),[printing]);
 const read=useSyncExternalStore(subscribePrintSettings,()=>printSettingsKnown()?printSettings():null,()=>null);
 // Not read with the page (late or refused): the browser asks itself, once.
 useLayoutEffect(()=>{if(printing)takePrintSettings(printing);else void readPrintBranding(true);},[printing]);
 const readAt=useRef(Date.now());
 useAutoRefresh(()=>{if(Date.now()-readAt.current<FOLLOW_MS)return;readAt.current=Date.now();return readPrintBranding(true);});
 const css=screenCss(read??sent);
 return css?<style data-screen-colours dangerouslySetInnerHTML={{__html:css}}/>:null;
}
